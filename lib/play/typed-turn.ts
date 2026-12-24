import { respond } from '@/lib/engine';
import type { Call, CallEvent, TurnAi } from '@/lib/engine/types';
import { takeTurn } from '@/lib/turn';
import { PAYING_MS } from './moment';

/** About as long as a person needs to hear a sentence and start to answer. */
const pauseAfter = (text: string) => Math.min(1500, 700 + text.length * 10);

/**
 * One typed sentence in, the events out. Dana's reply lies a little in the
 * future, because everything on screen counts only events that have happened.
 */
export async function typedTurn(
  call: Call,
  text: string,
  turnId: string,
  now: () => number,
  ai?: TurnAi,
): Promise<CallEvent[]> {
  const saidAt = now();
  let started = false;
  const clock = () => {
    // takeTurn first asks when the sentence was said, then when Dana answers.
    if (started) return Math.max(now(), saidAt + pauseAfter(text));
    started = true;
    return saidAt;
  };
  const events = await takeTurn(call, text, turnId, clock, ai);
  const said = events.find((e) => e.type === 'player_said');
  if (said?.type !== 'player_said' || !events.some((e) => e.type === 'client_tried_payment')) return events;
  // Paying takes longer than answering. Asked again for that later second, so that
  // her words and the result agree even if a repair finishes in between.
  const triedAt = Math.max(now(), saidAt) + PAYING_MS;
  return respond(call, { turnId, text, saidAt, reading: said.reading }, () => triedAt);
}
