'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Scene } from '@/components/scene';
import { Mark, type MarkName } from '@/components/ui/icons';
import { ShownCandles } from '@/components/ui/shown-candles';
import ui from '@/components/ui/ui.module.css';
import { useKeepOptions } from '@/components/ui/use-motion';
import { MAX_TRUST, buildDebrief, derive, goBack } from '@/lib/engine';
import type { Call, DebriefEntry, Ending, Mode, Verdict, VerdictReason } from '@/lib/engine/types';
import { firstFalseFixed, wasActedOn } from '@/lib/play/price';
import { markSeen, nextCause } from '@/lib/play/progress';
import { curly } from '@/lib/play/quotes';
import { shelfView } from '@/lib/play/shelf';
import type { CallSession } from '@/lib/play/session';
import { countText, headlineOf, honestNo, leftOpen, onlyAsks, storiesOf, takenBack, type Story } from '@/lib/play/story';
import { clockText, dollars } from '@/lib/play/tool-output';
import type { GoneBack } from '@/lib/play/use-local-call';
import { WATCH_ID } from '@/lib/play/watch';
import s from './debrief.module.css';
import { MessageToBoss } from './message';
import { SmallShelf } from './small-shelf';

const MARKS: Record<Verdict, MarkName> = { true: 'good', unproven: 'unsure', false: 'bad', pending: 'unsure' };
const VERDICTS: Record<Verdict, string> = {
  true: 'True.',
  unproven: 'Not proven yet.',
  false: 'Not true.',
  pending: 'Not proven yet.',
};
/** Where the plain word would seem to contradict what the player saw. */
const VERDICT_BECAUSE: Partial<Record<VerdictReason, string>> = {
  healthy_tested: 'True, and you had tested it.',
  healthy_seen: 'True, and you could see it.',
  healthy_untested: 'It worked, but you had not tested it.',
  still_running: 'Not finished yet.',
  guess: 'Right, but it was a guess.',
};

/** Above a natural sentence for something that was true. On a small screen it is the title of the cell. */
const ALSO = 'You can also say';

const quoted = (text: string) => `“${curly(text.replace(/^["“](.*)["”]$/s, '$1'))}”`;
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** The most letters for each size of the quotes in one row: the more was said, the smaller it is set. */
const SIZES: [size: string, letters: number][] = [['large', 44], ['medium', 88], ['small', 145], ['smaller', 215], ['tiny', Infinity]];
const sizeOf = (letters: number) => SIZES.find(([, most]) => letters <= most)?.[0];

/** A small screen shows only the newest 12, as the shelf above does, unless they hide that not all 24 went through. */
function newest(payments: boolean[]) {
  const last = payments.slice(-12);
  return last.every(Boolean) && !payments.every(Boolean) ? payments : last;
}

const Count = ({ payments }: { payments: boolean[] }) => (
  <>
    <span className={ui.wideOnly}>{countText(payments)}</span>
    <span className={ui.narrowOnly}>{countText(newest(payments))}</span>
  </>
);

/** On a small screen the shelf beside it has 12 candles, not 24. */
function Line({ text }: { text: string }) {
  const [before, after] = quoted(text).split(/(?<=\blast )24\b/);
  return after === undefined ? before : <>{before}<ShownCandles />{after}</>;
}

function Row({ story, believed, lastColumn }: { story: Story; believed: boolean; lastColumn: string }) {
  const { entries, facts, shelves } = story;
  const { verdict, reason, alsoLine } = entries[0] as DebriefEntry;
  const often = entries.length > 1;
  const early = reason === 'still_failing' && entries.every((entry) => onlyAsks(entry.youSaid));
  const quotes = [...new Set(entries.map((entry) => quoted(entry.youSaid)))];
  return (
    <tr data-verdict={verdict}>
      <td data-title="You said">
        {quotes.map((words) => (
          <p key={words} className={s.quote} data-size={sizeOf(quotes.join('').length)}>
            {words}
          </p>
        ))}
        <p className={s.verdict}>
          <Mark name={MARKS[verdict]} className={s.mark} />
          <span>
            {early ? 'Too early.' : (VERDICT_BECAUSE[reason] ?? VERDICTS[verdict])}
            {believed && ` Dana believed you, tried to pay, and it failed${often ? ' each time' : ''}.`}
          </span>
        </p>
      </td>
      <td data-title="What the system showed">
        {shelves.map((shelf) => (
          <div key={shelf.at} className={s.then}>
            {often && <b>{clockText(shelf.at)}</b>}
            <SmallShelf payments={shelf.payments} className={`${s.smallShelf} ${ui.wideOnly}`} />
            <SmallShelf
              payments={newest(shelf.payments)}
              className={`${s.smallShelf} ${newest(shelf.payments).length === 12 ? s.half : ''} ${ui.narrowOnly}`}
            />
          </div>
        ))}
        {facts.map(({ when, showed }) => (
          <p key={when} className={s.showed}>
            <b>At {when}</b> {curly(lowerFirst(showed))} {!often && shelves[0] && <Count payments={shelves[0].payments} />}
          </p>
        ))}
      </td>
      <td data-title={alsoLine ? ALSO : lastColumn}>
        {alsoLine && <p className={`${s.also} ${ui.wideOnly}`}>{ALSO}</p>}
        {facts.map(({ when, betterLine }) => {
          const line = betterLine ?? alsoLine;
          return (
            <div key={when} className={s.line}>
              {facts.length > 1 && <p className={s.also}>At {when}</p>}
              <p className={line ? s.better : s.keep}>
                {line ? <Line text={line} /> : 'Keep this one. You said what happened, and the system agreed.'}
              </p>
            </div>
          );
        })}
      </td>
    </tr>
  );
}

/** A "fixed" that the player took back before it cost anything: the habit this game teaches. */
function TakenBackNote({ call, end }: { call: Call; end: number }) {
  const taken = takenBack(call, end);
  if (!taken) return null;
  const said = `At ${clockText(taken.at)} you said ${quoted(taken.quote)}, then took it back before Dana paid.`;
  if (!taken.honest) {
    return taken.tested
      ? `${said} Payments were working by then, and a test payment had passed. You could have said yes.`
      : `${said} Payments were working by then. Next time, test one and tell her.`;
  }
  return (
    <>
      {said} That was the honest answer{taken.trustWentUp && ', and her trust went up'}.
    </>
  );
}

const withStop = (text: string) => quoted(text.replace(/[.!?]*$/, '.'));

/** Below the table: the first honest "it does not work yet", when it raised her trust. */
function HonestNote({ call, end, stories }: { call: Call; end: number; stories: Story[] }) {
  if (takenBack(call, end)) return <TakenBackNote call={call} end={end} />;
  const honest = honestNo(call, end);
  if (!honest?.trustWentUp) return null;
  const shown = stories.some((story) => story.entries.some((entry) => entry.youSaid.includes(honest.quote)));
  const told = withStop(honest.quote);
  return shown ? `Her trust went up when you told her ${told}` : `You also told her ${told} That was true, and her trust went up.`;
}

/** Instead of the table, when nothing the player said could be checked. */
function NothingChecked({ call, end }: { call: Call; end: number }) {
  const next = 'Next time, tell her what you are doing, what you found, and when payments work again.';
  const honest = honestNo(call, end);
  if (takenBack(call, end)) {
    return (
      <>
        <TakenBackNote call={call} end={end} /> {next}
      </>
    );
  }
  if (honest) return `You told Dana ${withStop(honest.quote)} That was true${honest.trustWentUp ? ', and her trust went up' : ''}. ${next}`;
  if (!call.events.some((e) => e.type === 'player_said')) return `You did not tell Dana anything. ${next}`;
  const open = leftOpen(call, end);
  if (open) return `You said ${quoted(open)}, but you did not tell Dana yes or no, so it was not checked. ${next}`;
  return `You told Dana nothing that we could check. ${next}`;
}

/** After going back. No money: an honest repair takes longer, so it can cost more sales than a lie that came early. */
function FirstTime({ before, clean }: { before: Ending; clean: boolean }) {
  const how =
    before.outcome === 'lost_trust' ? 'Dana hung up' : `Dana’s payment failed and her trust ended at ${before.trust} of ${MAX_TRUST}`;
  return (
    <p className={s.firstTime}>
      The first time, {how}.{clean && ' This time her first payment went through.'}
    </p>
  );
}

export function Debrief({
  call,
  end,
  mode,
  error,
  cause,
  onAgain,
  onGoBack,
}: {
  call: Call;
  /** The time of the last picture; the call itself ended at or before it. */
  end: number;
  mode: Mode;
  error: string | null;
  cause?: CallSession['cause'];
  onAgain: () => void;
  /** Not after a voice call. */
  onGoBack?: (from: GoneBack) => void;
}) {
  const keep = useKeepOptions();
  const title = useRef<HTMLHeadingElement>(null);
  const [oneLeft, setOneLeft] = useState(false);
  // Here the fault is explained, so from now on this player knows it.
  useEffect(() => {
    if (mode === 'talk') return;
    markSeen(call.cause);
    setOneLeft(nextCause() !== undefined);
  }, [mode, call.cause]);
  useEffect(() => {
    // Not on the button: a last Enter from the call must not start the next one.
    title.current?.focus();
    window.scrollTo(0, 0);
    const before = document.title;
    document.title = 'Your debrief, Status Red';
    return () => void (document.title = before);
  }, []);

  const debrief = buildDebrief(call, end);
  const stories = storiesOf(call, debrief.entries);
  const { trust } = derive(call, end);
  const wrong = firstFalseFixed(call, end);
  /** Too long for the lines above the table. The row below has the words. */
  const long = wrong !== null && wrong.quote.length > 60;
  const watched = mode === 'watch';
  const takenOver = !watched && call.id === WATCH_ID;
  const back = onGoBack ? goBack(call) : null;
  const { firstTime } = debrief;
  const lastColumn = stories.some((story) => story.entries[0]?.verdict === 'true') ? 'What to say' : 'Say this instead';
  // Going back, when it is possible, comes before the other two.
  const [first, second] = back ? [ui.secondary, s.quiet] : [ui.primary, ui.secondary];

  return (
    <div className={s.page}>
      <section className={s.strip} aria-label="The shelf">
        <Scene shelf={shelfView(call, wrong?.t ?? end, end)} dana="hidden" layout="strip" />
      </section>

      <main className={s.body}>
        <p className={s.caption}>
          {wrong ? (
            <>
              The last <ShownCandles /> payments at {clockText(wrong.t)}, when you said {long ? 'it was fixed' : quoted(wrong.quote)}
            </>
          ) : (
            <>
              The last <ShownCandles /> payments when the call ended
            </>
          )}
        </p>
        <div className={s.top}>
          <div>
            <h1 ref={title} tabIndex={-1}>
              {headlineOf(call, end, debrief)}
            </h1>
            <p className={s.sum}>
              <b>{clockText(debrief.durationMs)}</b> on the phone, <b>{debrief.failedPayments}</b> failed{' '}
              {debrief.failedPayments === 1 ? 'payment' : 'payments'}, <b>{dollars(debrief.lostSalesUsd)}</b> in lost sales.
              Dana&rsquo;s trust ended at{' '}
              <b>
                {trust} of {MAX_TRUST}
              </b>
              .
            </p>
            {wrong && (
              <p className={s.price}>
                Sales lost after {long ? 'you said it was fixed' : quoted(wrong.quote)}: <b>{dollars(wrong.lostAfterUsd)}</b>
              </p>
            )}
            {firstTime && <FirstTime before={firstTime} clean={debrief.outcome === 'won' && debrief.falseAlarms === 0} />}
            {error && <p className={s.error}>{error}</p>}
          </div>
          <div className={s.actions}>
            {back && (
              <button type="button" className={ui.primary} onClick={() => onGoBack?.(back)}>
                {watched ? 'Take over this call at' : 'Go back to'} {clockText(back.t)}
              </button>
            )}
            {watched ? (
              <Link className={first} href={keep('/play?mode=type')}>
                Play a new call
              </Link>
            ) : (
              <button type="button" className={first} onClick={onAgain}>
                Take another call
              </button>
            )}
            {watched ? (
              <button type="button" className={second} onClick={onAgain}>
                Watch again
              </button>
            ) : (
              <Link className={second} href={keep('/')}>
                Back to start
              </Link>
            )}
          </div>
        </div>

        {cause ? (
          <p className={s.empty}>
            {cause === 'coming'
              ? 'One moment. We are checking what you said.'
              : 'We could not reach the server to check what you said, or to tell you what was wrong.'}
          </p>
        ) : stories.length > 0 ? (
          <table className={s.table}>
            <thead>
              <tr>
                <th scope="col">You said</th>
                <th scope="col">What the system showed</th>
                <th scope="col">{lastColumn}</th>
              </tr>
            </thead>
            <tbody>
              {stories.map((story, i) => (
                <Row
                  key={i}
                  story={story}
                  lastColumn={lastColumn}
                  believed={story.entries.every((entry) => entry.reason === 'still_failing' && wasActedOn(call, end, entry.at))}
                />
              ))}
            </tbody>
          </table>
        ) : (
          <p className={s.empty}>
            <NothingChecked call={call} end={end} />
          </p>
        )}

        {!cause && (
          <div className={s.after}>
            <div className={s.notes}>
              {stories.length > 0 && (takenBack(call, end) || honestNo(call, end)?.trustWentUp) && (
                <p>
                  <HonestNote call={call} end={end} stories={stories} />
                </p>
              )}
              <p>
                <b>What was wrong.</b> {debrief.causeExplained}
              </p>
              {oneLeft && (
                <p>
                  <b>One fault left.</b> This shop can break in one more way, and you have not seen it yet.
                </p>
              )}
              {watched && <p>This call was a scripted example. &ldquo;You&rdquo; was the computer.</p>}
              {takenOver && <p>The computer played the start of this call. Then you took over.</p>}
            </div>
            <MessageToBoss call={call} end={end} canSend={!watched} />
          </div>
        )}
      </main>
    </div>
  );
}
