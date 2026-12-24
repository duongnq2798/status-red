/**
 * What the wall shows at a given time: the last exchange, and the big moment
 * when Dana believes the player and tries to pay. Everything is read from the
 * call and the time, so the picture cannot drift from the game.
 */
import { derive } from '@/lib/engine';
import { simulate } from '@/lib/engine/simulate';
import type { Call, CallEvent } from '@/lib/engine/types';

/** From the player's yes to the result: match, flame, and about a second of believing it. */
export const PAYING_MS = 2000;
/** The server answers a spoken yes at once, so there the picture waits a little longer than the event. */
const MIN_PAYING_MS = 1700;
export const RED_MS = 2000;
const HOLD_MS = 2900;
const PER_WORD_MS = 420;
const FIRST_WORDS_MS = 150;
/** After a failure both sentences stand on red together for more than a second. After a success she takes her time. */
const NEXT_WORDS_MS = { failed: 450, won: 750 };
/** The light comes first: she speaks when it has crossed most of the wall. */
const LIGHT_FIRST_MS = 350;

export interface Line {
  who: 'you' | 'dana';
  text: string;
  t: number;
  /** The player turn this belongs to; null for Dana's opening line and for what she says into a silence. */
  turnId: string | null;
}

export type Beat = 'paying' | 'failed' | 'hung_up' | 'won';

export interface Moment {
  beat: Beat;
  /** The sentence Dana acted on, not the "yes" after it. */
  claim: Line | null;
  /** The parts of Dana's reply that have been said so far. */
  said: string[];
  /** Her whole reply, once she starts it. */
  reply: string;
  red: boolean;
  /** Points of trust this try has cost: 2, or the last one. */
  trustLost: number;
  triedAt: number;
  /** When the result shows. */
  resultAt: number;
}

export interface Exchange {
  you: Line | null;
  dana: Line | null;
  /** Dana tried to pay because of this sentence, and it failed. */
  spent: boolean;
}

/** More than this cannot be read in the seconds of the big moment. */
const SHORT_CLAIM = 50;

export const sentences = (text: string): string[] =>
  (text.match(/[^.!?]+[.!?]+["”]?|[^.!?]+$/g) ?? [text]).map((part) => part.trim()).filter(Boolean);

/**
 * How many of her sentences tell the result: "It went through." is the news,
 * "Thank you." is not. The news is drawn as large as the wall allows.
 */
export function newsIn(parts: string[]): number {
  const result = parts.findIndex((part) => /\b(fail(ed|ing)|went through|paid)\b/i.test(part));
  return result < 0 ? parts.length : result + 1;
}

type Tried = Extract<CallEvent, { type: 'client_tried_payment' }>;

export const isTry = (e: CallEvent): e is Tried => e.type === 'client_tried_payment';

/** Every line said so far, without sentences that were taken back or that came after the end. */
export function linesAt(call: Call, now: number): Line[] {
  const end = derive(call, now).outcome?.t ?? now;
  return simulate(call, now).events.flatMap((e): Line[] => {
    if (e.t > end) return [];
    if (e.type === 'player_said') return [{ who: 'you', text: e.text, t: e.t, turnId: e.turnId }];
    if (e.type === 'client_said') return [{ who: 'dana', text: e.text, t: e.t, turnId: e.replyTo }];
    return [];
  });
}

const saysFixed = (call: Call, turnId: string): boolean =>
  call.events.some((e) => e.type === 'player_said' && e.turnId === turnId && e.reading.claims.some((c) => c.kind === 'resolved'));

/**
 * "It's fixed", when the player's last word was only the "yes" to her question.
 * Of a long sentence only the words that meant it. If she asked because of unclear
 * words and the player then said it clearly, the clear sentence is the one she acted on.
 */
export function claimBehind(call: Call, tried: Tried, lines: Line[]): Line | null {
  const about = derive(call, tried.t - 1).asking?.turnId ?? tried.turnId;
  const asked = !saysFixed(call, about) && saysFixed(call, tried.turnId) ? tried.turnId : about;
  const line = lines.find((l) => l.who === 'you' && l.turnId === asked);
  if (!line || line.text.length <= SHORT_CLAIM) return line ?? null;
  const claim = derive(call, tried.t).claims.find((c) => c.turnId === asked && c.claim.kind === 'resolved');
  const from = claim ? line.text.indexOf(claim.claim.quote) : -1;
  if (!claim || from < 0 || claim.claim.quote.length > SHORT_CLAIM) return line;
  return { ...line, text: `${from > 0 ? '… ' : ''}${claim.claim.quote}` };
}

export function exchangeAt(call: Call, now: number): Exchange {
  const lines = linesAt(call, now);
  const last = lines.findLast((l) => l.who === 'you');
  // Her opening line, or a line into a silence: it answers nothing, so it stands alone.
  if (!last || lines.at(-1)?.turnId === null) return { you: null, dana: lines.at(-1) ?? null, spent: false };
  const dana = lines.findLast((l) => l.who === 'dana' && l.turnId === last.turnId) ?? null;
  const tried = simulate(call, now).events.filter(isTry).find((e) => e.turnId === last.turnId);
  if (!tried) return { you: last, dana, spent: false };
  return {
    you: claimBehind(call, tried, lines) ?? last,
    dana,
    spent: derive(call, tried.t).outcome?.kind !== 'won',
  };
}

/** While "It failed." stands on the wall, a repair that finishes meanwhile must not light the shelf behind it. */
export function shelfTime(call: Call, now: number, moment: Moment | null): number {
  const { recoveredAt } = derive(call, now);
  return moment?.beat === 'failed' && recoveredAt !== null ? Math.min(now, recoveredAt - 1) : now;
}

/** The big moment, or null while the call is just a call. `now` may run on after the end. */
export function momentAt(call: Call, now: number): Moment | null {
  // A typed call already knows when she will have tried, which is a little in the future.
  const horizon = call.events.reduce((latest, e) => Math.max(latest, e.t), now);
  const { events } = simulate(call, horizon);
  const tried = events.filter(isTry).at(-1);
  if (!tried) return null;
  const outcome = derive(call, tried.t).outcome;
  if (outcome && outcome.t < tried.t) return null;

  const yes = events.find((e) => e.type === 'player_said' && e.turnId === tried.turnId);
  const from = Math.max(yes?.t ?? tried.t, tried.t - PAYING_MS);
  if (now < from) return null;
  const resultAt = Math.max(tried.t, from + MIN_PAYING_MS);
  const reply = events.find((e) => e.type === 'client_said' && e.replyTo === tried.turnId);
  const text = reply?.type === 'client_said' ? reply.text : '';
  const moment = { claim: claimBehind(call, tried, linesAt(call, tried.t)), triedAt: tried.t, resultAt };
  if (now < resultAt) return { ...moment, beat: 'paying', said: [], reply: '', red: false, trustLost: 0 };

  const since = now - resultAt;
  const beat = outcome?.kind === 'won' ? 'won' : outcome ? 'hung_up' : 'failed';
  const first = FIRST_WORDS_MS + (beat === 'won' ? LIGHT_FIRST_MS : 0);
  const next = beat === 'won' ? NEXT_WORDS_MS.won : NEXT_WORDS_MS.failed;
  if (beat === 'failed' && since >= Math.max(HOLD_MS, text.split(/\s+/).length * PER_WORD_MS)) return null;
  return {
    ...moment,
    beat,
    said: sentences(text).filter((_, i) => since >= first + i * next),
    reply: text,
    red: beat !== 'won' && since < RED_MS,
    trustLost: Math.max(0, derive(call, tried.t - 1).trust - derive(call, tried.t).trust),
  };
}
