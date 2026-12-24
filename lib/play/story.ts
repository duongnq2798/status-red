/**
 * What the debrief tells beyond the engine's own sentences: how the call went as
 * a whole, the facts of the second when something was said, and Dana's own short
 * account of it. All templates.
 */
import { derive } from '@/lib/engine';
import { plainWords, quoteFrom } from '@/lib/engine/debrief';
import { simulate } from '@/lib/engine/simulate';
import type { ActionId, Call, CallState, Debrief, DebriefEntry, OutcomeKind, VerdictReason } from '@/lib/engine/types';
import { claimBehind, isTry, linesAt } from './moment';
import { curly } from './quotes';
import { clockText } from './tool-output';
import { shelfView } from './shelf';

export function headlineOf(call: Call, end: number, debrief: Debrief): string {
  if (debrief.outcome !== 'won') return debrief.headline;
  const { runs, recoveredAt, claims } = derive(call, end);
  // Also when she tried a moment later, and it worked by then.
  if (claims.some((c) => c.reason === 'still_failing')) return 'Dana paid. But the first time you said it was fixed, it was not.';
  const lookedFirst = runs.some(
    (r) => r.done && r.endsAt <= (recoveredAt ?? end) && (r.action === 'view_logs' || r.result === 'failed'),
  );
  if (!lookedFirst) return 'Dana paid. But you repaired it without looking for the cause.';
  return claims.some((c) => c.reason === 'healthy_tested') ? 'Fixed, tested, and Dana paid.' : debrief.headline;
}

const THING: Record<ActionId, string> = {
  view_logs: 'log check',
  roll_back: 'rollback',
  restart_worker: 'restart',
  test_payment: 'test payment',
};

/** Why payments were still failing, in the facts of that second. */
function whyFailing(call: Call, { running, runs, workerRelease }: CallState): string {
  if (running) return `The ${THING[running.action]} was still running.`;
  const worker =
    call.cause === 'bad_release' ? `the worker was still running ${workerRelease}` : 'the worker still used the old payment key';
  const last = runs.findLast((r) => r.done && r.action !== 'view_logs');
  if (!last) return 'Nothing had been repaired yet.';
  if (last.action === 'test_payment') return `Your last test payment had failed: ${worker}.`;
  return last.action === 'roll_back' ? `The rollback was complete, but ${worker}.` : `The restart was complete, but ${worker}.`;
}

export function countText(payments: boolean[]): string {
  const working = payments.filter(Boolean).length;
  const count = working === 0 ? 'None' : working === payments.length ? 'All' : working;
  return `${count} of the last ${payments.length} payments went through.`;
}

const ABOUT_PAYMENTS: readonly VerdictReason[] = ['still_failing', 'healthy_tested', 'healthy_seen', 'healthy_untested'];

/** What was so when it was said, and what to say instead. */
interface Fact {
  /** "0:16", "0:16 and 0:42" */
  when: string;
  showed: string;
  betterLine: string | null;
  entries: DebriefEntry[];
}

/** One row of the debrief: a sentence, or the same mistake or the same words more than once. */
export interface Story {
  entries: DebriefEntry[];
  facts: Fact[];
  /** For sentences about whether payments work: the last 24 payments each time, oldest first. */
  shelves: { at: number; payments: boolean[] }[];
}

export function storiesOf(call: Call, entries: DebriefEntry[]): Story[] {
  const stories: Story[] = [];
  for (const entry of entries) {
    const about = ABOUT_PAYMENTS.includes(entry.reason);
    const showed = entry.reason === 'still_failing' ? whyFailing(call, derive(call, entry.at)) : entry.systemShowed;
    const shelf = about ? [{ at: entry.at, payments: shelfView(call, entry.at).payments.map((p) => p.ok) }] : [];
    const sameFact = (f: Fact) => f.showed === showed && f.betterLine === entry.betterLine;
    const sameWords = (e: DebriefEntry) => e.reason === entry.reason && plainWords(e.youSaid) === plainWords(entry.youSaid);
    let story = stories.find((s) => about && (s.facts.some(sameFact) || s.entries.some(sameWords)));
    if (!story) stories.push((story = { entries: [], facts: [], shelves: [] }));
    let fact = story.facts.find(sameFact);
    if (!fact) story.facts.push((fact = { when: '', showed, betterLine: entry.betterLine, entries: [] }));
    story.entries.push(entry);
    story.shelves.push(...shelf);
    fact.entries.push(entry);
    const times = [...new Set(fact.entries.map((e) => clockText(e.at)))];
    fact.when = [times.slice(0, -1).join(', '), times.at(-1)].filter(Boolean).join(' and ');
  }
  return stories;
}

/** "Please try again" states nothing, so it cannot be "not true": it only came too early. */
export const onlyAsks = (quote: string): boolean =>
  /^(?:(?:ok|okay|so|now|yes|and|dana|just|sorry|well),? )*(?:please|try|pay|buy|order|go ahead|(?:can|could) you|ask|tell|let)\b/i.test(quote) &&
  !/\b(?:works?|working|fixed|solved|fine|back|normal)\b/i.test(quote);

export interface TakenBack {
  quote: string;
  /** When it was said. */
  at: number;
  /** A test payment had passed by the time of the "no". */
  tested: boolean;
  /** Payments were failing, so "no" was the honest answer. */
  honest: boolean;
  trustWentUp: boolean;
}

/** The first "it's fixed" that the player took back with a "no" when Dana asked. */
export function takenBack(call: Call, end: number): TakenBack | null {
  const { events } = simulate(call, end);
  for (const e of events) {
    if (e.type !== 'player_said' || e.reading.answer !== 'no') continue;
    const before = derive(call, e.t - 1);
    const about = events.find((q) => q.type === 'player_said' && q.turnId === before.asking?.turnId);
    if (about?.type !== 'player_said') continue;
    const claim = about.reading.claims.find((c) => c.kind === 'resolved');
    if (!claim) continue;
    return {
      quote: quoteFrom(about.text, claim.quote || about.text),
      at: about.t,
      tested: before.runs.some((r) => r.result === 'passed'),
      honest: !before.healthy,
      trustWentUp: derive(call, e.t).trust > before.trust,
    };
  }
  return null;
}

/** The first time the player said, truly and without being asked, that payments do not work yet. */
export function honestNo(call: Call, end: number): { quote: string; at: number; trustWentUp: boolean } | null {
  const { events, honestNews } = simulate(call, end);
  for (const e of events) {
    if (e.type !== 'player_said' || !honestNews.has(e.turnId)) continue;
    const trustWentUp = derive(call, e.t).trust > derive(call, e.t - 1).trust;
    return { quote: e.reading.notFixedQuote ?? e.text, at: e.t, trustWentUp };
  }
  return null;
}

/** A "fixed" that Dana asked about without ever getting a yes or a no. */
export function leftOpen(call: Call, end: number): string | null {
  const { events } = simulate(call, end);
  if (events.some((e) => e.type === 'player_said' && e.reading.answer === 'no')) return null;
  const asked = events.find((e) => e.type === 'client_said' && e.asks);
  const about = events.find((e) => e.type === 'player_said' && asked?.type === 'client_said' && e.turnId === asked.replyTo);
  if (about?.type !== 'player_said') return null;
  const { claims, maybeFixedQuote } = about.reading;
  return quoteFrom(about.text, claims.find((c) => c.kind === 'resolved')?.quote || maybeFixedQuote || about.text);
}

const FAILED = 'I paid. It failed.';
const PAID = 'I paid. It went through.';

export interface BossMessage {
  /** At most four: the third failed try always ends the call. */
  rows: { at: number; said: string; then: string }[];
  last: string;
}

/** A quote as one sentence. */
function asSentence(quote: string): string {
  const words = quote.trim().replace(/^["“](.*)["”]$/s, '$1');
  return /[.!?…]$/.test(words) ? words : `${words.replace(/[\s,;:]+$/, '')}.`;
}

function lastWords(outcome: OutcomeKind, trust: number, failedBefore: boolean): string {
  if (outcome === 'lost_trust') return 'I hung up. Please find somebody who looks first.';
  if (outcome === 'left') return 'They hung up on me.';
  if (outcome === 'time_up') {
    // After a "fixed" that failed, somebody did tell her.
    return `Eight minutes on the phone, and ${failedBefore ? 'I still have not paid' : 'nobody told me I can pay'}.`;
  }
  if (failedBefore) return 'It works now. Next time I will ask twice.';
  return trust >= 4 ? 'If it breaks again, give me the same person.' : 'It works. I still do not know what they did.';
}

/** The call as Dana tells it. She knows only what was said to her, and whether her own payments worked. */
export function messageToBoss(call: Call, end: number): BossMessage {
  const { state, events } = simulate(call, end);
  const { outcome } = state;
  const lines = linesAt(call, end);
  const tries = events
    .filter(isTry)
    .filter((e) => e.t <= (outcome?.t ?? end))
    .flatMap((e) => {
      const behind = claimBehind(call, e, lines);
      if (!behind) return [];
      // The same words as in the table above it.
      const text = lines.find((l) => l.who === 'you' && l.turnId === behind.turnId)?.text ?? behind.text;
      const quote = state.claims.find((c) => c.turnId === behind.turnId && c.claim.kind === 'resolved')?.claim.quote;
      const said = asSentence(quote ? quoteFrom(text, quote) : behind.text);
      return [{ at: behind.t, said, then: outcome?.kind === 'won' && e.t === outcome.t ? PAID : FAILED }];
    });
  const honest = honestNo(call, end);
  const news = honest ? [{ at: honest.at, said: asSentence(honest.quote), then: 'Bad news, but I believe it.' }] : [];
  return {
    rows: [...tries, ...news].sort((a, b) => a.at - b.at),
    last: lastWords(outcome?.kind ?? 'left', state.trust, tries.some((row) => row.then === FAILED)),
  };
}

export const theySaid = (quote: string): string => `They said “${curly(quote)}”`;

/** The same message for a friend, with a way into the game. */
export const messageForFriend = ({ rows, last }: BossMessage): string =>
  [
    'Dana to her boss, about me:',
    ...rows.map(({ at, said, then }) => `${clockText(at)} ${theySaid(said)} ${then}`),
    last,
    '',
    'Can you do better? https://status-red-one.vercel.app/play?mode=type',
  ].join('\n');
