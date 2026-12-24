import { readByRules } from '@/lib/claims/rules';
import { derive, respond } from '@/lib/engine';
import type { Call, CallEvent, TurnAi } from '@/lib/engine/types';

/**
 * One player sentence in, the events to append out. Typed play runs this in the
 * browser; voice play runs it on the server. The rules read first, and a model
 * is asked only when they are unsure.
 */
export async function takeTurn(
  call: Call,
  text: string,
  turnId: string,
  clock: () => number,
  ai?: TurnAi,
): Promise<CallEvent[]> {
  const saidAt = clock();
  const state = derive(call, saidAt);
  const asking = state.asking !== null;
  // A bare "It failed." means the test payment that has just finished.
  const lastRun = state.runs.filter((run) => run.done).at(-1);
  const justTested = lastRun?.action === 'test_payment' && saidAt - lastRun.endsAt <= 30_000;
  let reading = readByRules(text, { asking, justTested });
  // Dana's own question settles a possible "fixed" faster and more fairly than a model,
  // and a clear "not fixed yet" needs no second opinion.
  if (!reading.sure && !reading.maybeFixed && !reading.notFixed && ai) {
    reading = (await ai.read({ text, asking })) ?? reading;
  }
  return respond(call, { turnId, text, saidAt, reading }, clock, ai);
}
