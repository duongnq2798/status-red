/**
 * Server only. One request from Agora to one turn of the game.
 *
 * Agora may repeat a request, drop one when the player goes on talking, or send
 * a longer version of a sentence it already sent. A hosted function is not told
 * that a request was dropped, so the history Agora sends decides what was heard:
 * - one request at a time works on a call (a lock);
 * - a turn is stored in one append;
 * - the same words again get the same reply, without a second turn;
 * - when Dana never spoke her reply to the last turn, the new words continue that turn.
 */
import { isRecord } from '@/lib/claims/reading';
import { hash } from '@/lib/engine/constants';
import { derive } from '@/lib/engine';
import type { Call, CallEvent, TurnAi } from '@/lib/engine/types';
import { takeTurn } from '@/lib/turn';
import type { Entry, Store, StoredCall } from './store';

const MAX_TEXT = 400;
const RESEND_MS = 3000;
const CONTINUES_MS = 30_000;
const LOCK_WAIT_MS = 10_000;

export interface Heard {
  /** The player's messages since Dana last spoke, oldest first. The last is the new one. */
  fresh: string[];
  /** Whether the history has any line of Dana's. Without one it cannot show what she left unanswered. */
  showsDana: boolean;
  /** The player's message that Dana spoke after, or null. */
  answered: string | null;
  /** Agora's turn number, which goes up by one per turn. Null when it is not sent. */
  agoraTurn: string | null;
}

function textOf(content: unknown): string {
  const parts = Array.isArray(content)
    ? content.map((part) => (isRecord(part) && typeof part.text === 'string' ? part.text : ''))
    : [typeof content === 'string' ? content : ''];
  return parts.join(' ').trim();
}

/** A reply cut off before its first word is empty, and after a failure she said something else. */
const wasSpoken = (message: Record<string, unknown>) =>
  message.role === 'assistant' &&
  textOf(message.content) !== '' &&
  !(isRecord(message.metadata) && message.metadata.source === 'llm_failure');

export function parseHeard(body: unknown): Heard | null {
  if (!isRecord(body) || !Array.isArray(body.messages)) return null;
  const messages = body.messages.filter(isRecord);
  const last = messages.at(-1);
  if (!last || last.role !== 'user' || !textOf(last.content)) return null;
  const spoke = messages.findLastIndex(wasSpoken);
  const users = (list: typeof messages) =>
    list.filter((m) => m.role === 'user').map((m) => textOf(m.content)).filter(Boolean);
  const turn = body.turn_id ?? last.turn_id;
  return {
    fresh: users(messages.slice(spoke + 1)),
    showsDana: messages.some((m) => m.role === 'assistant'),
    answered: users(messages.slice(0, Math.max(0, spoke))).at(-1) ?? null,
    agoraTurn: typeof turn === 'number' || typeof turn === 'string' ? String(turn).replace(/\W/g, '').slice(0, 20) : null,
  };
}

/** What the history looks like, without anything that was said: for the log of the first real calls. */
export function shapeOf(body: unknown): string {
  if (!isRecord(body) || !Array.isArray(body.messages)) return 'no messages';
  const last = body.messages.filter(isRecord).slice(-5).map((m) => {
    const about = isRecord(m.metadata) ? m.metadata : {};
    return `${m.role}:${about.source ?? '?'}${about.interrupted ? ':cut' : ''}${textOf(m.content) ? '' : ':empty'}`;
  });
  return `turn_id=${body.turn_id} fields=${Object.keys(body)} history=${last.join(' ')}`.slice(0, 500);
}

/** Words only, so that new punctuation or capitals do not make a new sentence. */
const words = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}']+/gu, ' ').trim()} `;

const mark = (text: string) => String(hash(words(text)));

/** Leaves out what the next part says again: "It is", "It is fixed" becomes "It is fixed". */
const join = (parts: string[]) =>
  parts.reduce((all, part) => (words(part).startsWith(words(all)) ? part : `${all} ${part}`));

const newestWords = (text: string) =>
  text.length <= MAX_TEXT ? text : text.slice(-MAX_TEXT).replace(/^\S*\s+/, '');

type Said = Extract<CallEvent, { type: 'player_said' }>;

/** A turn id carries what is needed to recognise the same request again. */
const turnIdFor = (heard: Heard) =>
  `${heard.agoraTurn ?? ''}~${mark(heard.fresh.at(-1) ?? '')}~${crypto.randomUUID().slice(0, 8)}`;
const partsOf = ({ turnId }: Said) => {
  const [agoraTurn = '', lastWords = ''] = turnId.split('~');
  return { agoraTurn, lastWords };
};

export function visibleCall({ record, entries }: StoredCall): Call {
  const hidden = new Set(entries.flatMap((e) => (e.type === 'superseded' ? [e.turnId] : [])));
  const events = entries.filter((e): e is CallEvent => {
    if (e.type === 'superseded') return false;
    if (e.type === 'client_said') return e.replyTo === null || !hidden.has(e.replyTo);
    return !('turnId' in e) || !hidden.has(e.turnId);
  });
  return { id: record.id, mode: 'talk', cause: record.cause, startedAtUnix: record.startedAtUnix, events };
}

const linesFor = (entries: Entry[], turnId: string) =>
  entries.flatMap((e) => (e.type === 'client_said' && e.replyTo === turnId ? [e.text] : [])).join(' ');

async function lock(store: Store, callId: string, signal?: AbortSignal) {
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    const release = await store.tryLock(callId);
    if (release) return release;
    if (signal?.aborted || Date.now() >= deadline) return null;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/** Runs `work` alone on the call, or returns `otherwise` when the lock never came free. */
export async function withCallLock<T>(
  store: Store,
  callId: string,
  work: () => Promise<T>,
  otherwise: T,
  signal?: AbortSignal,
): Promise<T> {
  const release = await lock(store, callId, signal);
  if (!release) return otherwise;
  try {
    return await work();
  } finally {
    // If this fails, the lock ends by itself. The turn is stored, so the reply must still go out.
    await release().catch(() => {});
  }
}

export interface Reply {
  /** What Dana says now; empty for silence. */
  text: string;
  /** False for the line that ends the call, true to undo that, undefined for no change. */
  interruptable?: boolean;
}

const SILENCE: Reply = { text: '' };

/** `text` was said on the call as it stands in `call`. */
function replyWith(call: Call, now: number, text: string): Reply {
  if (derive(call, now).outcome) return { text, interruptable: false };
  // A hang-up may have been taken back, and Agora keeps the last setting until it is told otherwise.
  return call.events.some((e) => e.type === 'turn_withdrawn') ? { text, interruptable: true } : { text };
}

const saidIn = (call: Call) => call.events.filter((e): e is Said => e.type === 'player_said');

/**
 * Whether the message Dana last spoke after is the latest turn. When two turns have
 * the same words, it is the earlier one: the later one would not still be waiting.
 */
function answeredLatest(call: Call, { answered }: Heard): boolean {
  if (answered === null) return false;
  const same = saidIn(call).map((e) => partsOf(e).lastWords === mark(answered));
  return same.at(-1) === true && same.filter(Boolean).length === 1;
}

/**
 * The last turn, when the new words belong to it: Dana's reply to it was never
 * spoken, so nothing in that reply, above all her yes/no question, was heard.
 */
function unfinishedTurn(call: Call, heard: Heard, now: number): { turnId: string; text: string } | null {
  const last = saidIn(call).at(-1);
  if (!last || now - last.t >= CONTINUES_MS) return null;
  if (call.events.some((e) => e.type === 'turn_withdrawn' && e.turnId === last.turnId)) return null;
  const { agoraTurn, lastWords } = partsOf(last);
  const before = heard.fresh.slice(0, -1);
  const newest = heard.fresh.at(-1) ?? '';
  if (answeredLatest(call, heard)) return null;
  // Still waiting in the history next to the new words.
  if (heard.showsDana && before.some((part) => mark(part) === lastWords)) return last;
  if (heard.answered !== null && mark(heard.answered) === lastWords) return null;
  // Its message was replaced by a longer or corrected one.
  const longer = words(newest).startsWith(words(last.text));
  const corrected = heard.agoraTurn !== null && heard.agoraTurn === agoraTurn;
  return longer || corrected ? { turnId: last.turnId, text: '' } : null;
}

/** Null when the call does not exist. */
export function playTurn(
  store: Store,
  callId: string,
  heard: Heard,
  options: { ai?: TurnAi; signal?: AbortSignal } = {},
): Promise<Reply | null> {
  const { ai, signal } = options;
  return withCallLock<Reply | null>(
    store,
    callId,
    async () => {
      const stored = await store.read(callId);
      if (!stored) return null;
      if (signal?.aborted) return SILENCE;
      if (!stored.record.joined) await store.join(stored.record);
      const call = visibleCall(stored);
      const clock = () => Date.now() - stored.record.startedAtUnix;
      const now = clock();

      const allSaid = stored.entries.filter((e): e is Said => e.type === 'player_said');
      const newest = heard.fresh.at(-1) ?? '';
      const takenBack = ({ turnId }: Said) => call.events.some((e) => e.type === 'turn_withdrawn' && e.turnId === turnId);
      const repeat = allSaid.findLast((e) => {
        const { agoraTurn, lastWords } = partsOf(e);
        // Whoever says the same words after taking them back means them.
        return lastWords === mark(newest) && (agoraTurn === heard.agoraTurn || (now - e.t < RESEND_MS && !takenBack(e)));
      });
      if (repeat) {
        const shown = call.events.some((e) => e.type === 'player_said' && e.turnId === repeat.turnId);
        return shown && !takenBack(repeat) ? replyWith(call, now, linesFor(stored.entries, repeat.turnId)) : SILENCE;
      }
      const latest = allSaid.at(-1);
      // The start of a sentence, overtaken on the way by the rest of it.
      if (latest && heard.agoraTurn !== null && Number(heard.agoraTurn) < Number(partsOf(latest).agoraTurn)) return SILENCE;

      const unfinished = unfinishedTurn(call, heard, now);
      const superseded: Entry[] = unfinished ? [{ type: 'superseded', turnId: unfinished.turnId }] : [];
      const base = visibleCall({ ...stored, entries: [...stored.entries, ...superseded] });
      if (derive(base, now).outcome) return SILENCE;

      // Earlier messages Dana never answered, after the last one that is already in a turn. Where the
      // history shows her lines, that can only be the latest turn: the same words said before are another message.
      const before = heard.fresh.slice(0, -1);
      const turns = !heard.showsDana ? allSaid : answeredLatest(call, heard) ? [] : allSaid.slice(-1);
      const unheard = before.slice(before.findLastIndex((part) => turns.some((e) => partsOf(e).lastWords === mark(part))) + 1);
      const text = newestWords(join([unfinished?.text ?? '', ...unheard, newest].filter(Boolean)));
      const turnId = turnIdFor(heard);
      const events = await takeTurn(base, text, turnId, clock, ai);
      // Dropped while we worked: Agora will send the words again, so store nothing.
      if (signal?.aborted || !events.length) return SILENCE;
      await store.append(callId, [...superseded, ...events]);
      const after = { ...base, events: [...base.events, ...events] };
      return replyWith(after, clock(), linesFor(events, turnId));
    },
    SILENCE,
    signal,
  );
}
