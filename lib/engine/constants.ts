import type { ActionId } from './types';

export const ACTIONS: Record<ActionId, { label: string; description: string; durationMs: number }> = {
  view_logs: { label: 'View logs', description: 'Read what the payment system wrote down.', durationMs: 1500 },
  roll_back: { label: 'Roll back', description: 'Make the previous release the live one.', durationMs: 5000 },
  restart_worker: { label: 'Restart worker', description: 'Stop the payment worker and start it again.', durationMs: 4000 },
  test_payment: { label: 'Test payment', description: 'Send one small payment and see if it works.', durationMs: 2500 },
};

export const MAX_TRUST = 5;
export const START_TRUST = 3;
export const TIME_LIMIT_MS = 8 * 60 * 1000;
export const CLIENT = { name: 'Dana Reyes', role: 'Head of online sales', company: 'Harbor Lane Candles' };

/** A `doing` claim also covers an action that finished this long before it... */
export const DOING_LOOKBACK_MS = 15_000;
/** ...and any claim waits this long for the action to appear in the log. */
export const CLAIM_WAIT_MS = 20_000;

/** "That's not what I said": how often, and how long after a hang-up it still works. */
export const MAX_WITHDRAWALS = 2;
export const HANGUP_UNDO_MS = 10_000;

/** After a question ended without a yes, unclear words do not bring it back for this many player turns. */
export const QUIET_TURNS_AFTER_NO = 2;

/** In typed calls Dana speaks into a silence of this length, this often. */
export const SILENCE_MS = 25_000;
export const MAX_NUDGES = 2;

export const FAILED_PAYMENT_EVERY_MS = 1300;
export const SALE_USD = 38;
/** When payments began to fail, relative to the start of the call: the eighth failure on the shelf comes at 0. */
export const OUTAGE_STARTED_MS = -7 * FAILED_PAYMENT_EVERY_MS;

/** FNV-1a: repeatable "randomness" for line choice and graph jitter. */
export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
