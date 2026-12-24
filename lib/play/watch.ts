/** The scripted example: whose call it is, and what the hands do at every moment. */
import { WALKTHROUGH, newCall } from '@/lib/engine';
import { LINES, pick } from '@/lib/engine/lines';
import type { ActionId, Call } from '@/lib/engine/types';

/** Dana's lines are chosen by the call's id. With this one she says the lines we show people. */
export const WATCH_ID = 'watch-127';

export function watchCall(nowUnix: number): Call {
  const call = newCall({ mode: 'watch', cause: WALKTHROUGH.cause, nowUnix });
  return {
    ...call,
    id: WATCH_ID,
    events: [{ type: 'client_said', t: 0, text: pick(LINES.opening, WATCH_ID, []), replyTo: null }],
  };
}

export const watchTurnId = (step: number) => `step-${step}`;

const PRESS_MS = 240;
const PER_LETTER_MS = 45;

export interface Hands {
  /** What stands in the text box. */
  typed: string;
  pressing: ActionId | 'send' | 'yes' | null;
}

const justYes = (text: string) => /^yes\W*$/i.test(text);

export function handsAt(now: number): Hands {
  const next = WALKTHROUGH.steps.findIndex((step) => step.at > now);
  const step = WALKTHROUGH.steps[next];
  const before = WALKTHROUGH.steps[next < 0 ? WALKTHROUGH.steps.length - 1 : next - 1];
  // A tool stays down a moment after it was pressed, so that the eye can find it.
  if (before && 'do' in before && now - before.at < PRESS_MS) return { typed: '', pressing: before.do };
  if (!step || !('say' in step)) return { typed: '', pressing: null };
  const pressFrom = step.at - PRESS_MS;
  if (justYes(step.say)) return { typed: '', pressing: now >= pressFrom ? 'yes' : null };
  if (now >= pressFrom) return { typed: step.say, pressing: 'send' };
  const earliest = (before?.at ?? 0) + PRESS_MS;
  const from = Math.max(earliest, pressFrom - 150 - step.say.length * PER_LETTER_MS);
  const part = (now - from) / (pressFrom - 150 - from);
  return { typed: step.say.slice(0, Math.max(0, Math.ceil(Math.min(1, part) * step.say.length))), pressing: null };
}
