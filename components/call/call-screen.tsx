'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Debrief } from '@/components/debrief/debrief';
import { Scene, type DanaCandle, type SceneProps, type ShelfView } from '@/components/scene';
import ui from '@/components/ui/ui.module.css';
import { CLIENT, derive, withdrawLastTurn } from '@/lib/engine';
import type { Mode, OutcomeKind } from '@/lib/engine/types';
import { exchangeAt, linesAt, momentAt, shelfTime, type Beat } from '@/lib/play/moment';
import type { CallSession } from '@/lib/play/session';
import type { GoneBack } from '@/lib/play/use-local-call';
import { shelfView } from '@/lib/play/shelf';
import { clockText } from '@/lib/play/tool-output';
import { useCallClock } from '@/lib/play/use-call-clock';
import { handsAt } from '@/lib/play/watch';
import { Answer } from './answer';
import s from './call.module.css';
import { CallBar, Who } from './call-bar';
import { Output } from './output';
import { Stats } from './stats';
import { Tools } from './tools';
import { TrustNews } from './trust-news';
import { useCallSound } from './use-call-sound';
import { Wall } from './wall';

/** Time to hear Dana's last line before the debrief. After a spoken hang-up the sentence can still be taken back. */
const LAST_LOOK_MS: Record<OutcomeKind, number> = { won: 6000, lost_trust: 6500, time_up: 4000, left: 0 };
const TAKE_BACK_MS = 10_500;

const CANDLE: Record<Beat, DanaCandle> = { paying: 'trying', failed: 'failed', hung_up: 'failed', won: 'paid' };

const Shop = memo(Scene);

/** The same object as long as the picture is the same, so the scene redraws only when a candle changes. */
function useSteady(shelf: ShelfView): ShelfView {
  const key = JSON.stringify(shelf);
  return useMemo(() => shelf, [key]);
}

/** What is written on the wall changes its colour with the light behind it: see `.layer` in the style sheet. */
function useWordsInTheLight() {
  const written = useRef<HTMLDivElement>(null);
  const onLight = useCallback<NonNullable<SceneProps['onLight']>>(({ x, y, r }) => {
    const el = written.current;
    const room = el?.parentElement;
    if (!room) return;
    el.style.setProperty('--ink-at', `${x}px ${y}px`);
    el.style.setProperty('--ink-to', `${r}px`);
    // The buttons change all at once, when the light is behind all of them. Until then they stand on their own dark ground.
    const wall = room.getBoundingClientRect();
    const { left, right, top, bottom } = el.querySelector('nav')!.getBoundingClientRect();
    const [cx, cy] = [wall.left + x, wall.top + y];
    const farthest = Math.hypot(Math.max(cx - left, right - cx), Math.max(cy - top, bottom - cy));
    el.dataset.bright = String(r > farthest);
  }, []);
  return { written, onLight };
}

interface Props {
  session: CallSession;
  mode: Mode;
  onAgain: () => void;
  onGoBack?: (from: GoneBack) => void;
}

export function CallScreen(props: Props) {
  return props.session.call ? <LiveCall {...props} call={props.session.call} /> : <div className={s.call} />;
}

function LiveCall({ session, call, mode, onAgain, onGoBack }: Props & { call: NonNullable<CallSession['call']> }) {
  const [skipped, setSkipped] = useState(false);
  const [finished, setFinished] = useState(false);
  const clock = useCallClock(session, !finished);
  const ringing = session.status === 'connecting';
  const now = ringing ? session.now : clock;
  const goneBack = call.firstTime !== undefined;
  /** What the wall says in the pause after going back. */
  const again = ringing && goneBack ? `It is ${clockText(now)} again. Now you answer Dana.` : null;

  const moment = momentAt(call, now);
  // While she is trying nobody knows the result yet, so nothing on screen may show it.
  const state = derive(call, moment?.beat === 'paying' ? Math.min(now, moment.triedAt - 1) : now);
  const { outcome } = state;
  const wait = outcome?.kind === 'lost_trust' && mode === 'talk' ? TAKE_BACK_MS : outcome ? LAST_LOOK_MS[outcome.kind] : 0;
  const over = outcome !== null && (skipped || now >= outcome.t + wait);
  // The clock stops with the last picture. Set during render, as React allows for state that follows other state.
  if (over !== finished) setFinished(over);

  const exchange = exchangeAt(call, now);
  const shelf = useSteady(shelfView(call, shelfTime(call, now, moment)));
  const hands = mode === 'watch' ? handsAt(now) : null;
  const staged = moment !== null;
  const live = !ringing && outcome === null;
  const candle = moment ? CANDLE[moment.beat] : ringing && !goneBack ? 'hidden' : 'waiting';
  const red = moment?.red ?? false;
  const canTakeBack = session.withdraw !== undefined && withdrawLastTurn(call, now) !== null;
  const { written, onLight } = useWordsInTheLight();

  // In a low window the page scrolls; a new call and the big moment are at the top of it.
  // oid: some browsers return a promise here, and React would call it as the clean-up.
  useEffect(() => void window.scrollTo(0, 0), []);
  useEffect(() => {
    if (staged) window.scrollTo(0, 0);
  }, [staged]);
  useCallSound({ call, now, ringing, over, moment, mode });

  if (over) {
    return <Debrief call={call} end={now} mode={mode} error={session.error} cause={session.cause} onAgain={onAgain} onGoBack={onGoBack} />;
  }

  return (
    <main className={s.call} data-stage={staged} data-beat={moment?.beat ?? 'talk'}>
      <h1 className="srOnly">On the phone with {CLIENT.name}</h1>
      <TrustNews trust={state.trust} />
      <section className={s.room} aria-label="The shop and what is said">
        <div className={s.scene}>
          <Shop shelf={shelf} dana={candle} layout={staged ? 'stage' : 'call'} red={red} onLight={onLight} />
        </div>
        <div ref={written}>
          <CallBar
            mode={mode}
            lines={linesAt(call, now)}
            again={again}
            onLeave={session.leave}
            hidden={staged || outcome !== null}
          />
          {(['white', 'ink'] as const).map((color) => (
            <div key={color} className={s.layer} data-color={color} aria-hidden={color === 'ink'}>
              <Who now={outcome?.t ?? now} mode={mode} />
              <Wall
                ringing={ringing}
                again={again}
                exchange={exchange}
                moment={moment}
                answering={session.replying}
                timeUp={outcome?.kind === 'time_up'}
              />
            </div>
          ))}
        </div>
      </section>

      <section className={s.counter} aria-label="Your tools">
        <Stats state={state} shelf={shelf} moment={moment} />
        <div className={s.panel}>
          <Tools
            state={state}
            // She is working out an answer to her own question: what she tries next was settled by it.
            disabled={!live || (session.replying && state.asking !== null)}
            pressing={hands?.pressing ?? null}
            away={staged}
            onAct={mode === 'watch' ? null : session.act}
          />
          <Output state={state} startedAtUnix={call.startedAtUnix} />
          <Answer
            session={session}
            state={state}
            heard={exchange.dana?.text ?? null}
            hands={hands}
            canTakeBack={canTakeBack}
            staged={staged}
            ready={live}
            early={again !== null}
            goneBack={goneBack}
          />
        </div>
      </section>

      {outcome && (
        <nav className={s.ending} aria-label="After the call">
          {canTakeBack && (
            <button type="button" className={ui.secondary} onClick={session.withdraw}>
              That&rsquo;s not what I said
            </button>
          )}
          <button type="button" className={ui.primary} onClick={() => setSkipped(true)}>
            See your debrief
          </button>
        </nav>
      )}
    </main>
  );
}
