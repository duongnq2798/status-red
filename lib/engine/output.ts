/** What the four tools print. Logs give clues, never the diagnosis. */
import { FAILED_PAYMENT_EVERY_MS, OUTAGE_STARTED_MS, SALE_USD } from './constants';
import type { ActionId, CauseId } from './types';

type Release = 'r41' | 'r42';

export interface SystemSnapshot {
  cause: CauseId;
  startedAtUnix: number;
  liveRelease: Release;
  workerRelease: Release;
  /** When the running worker process started; negative means before the call. */
  workerStartedAt: number;
  rolledBackAt: number | null;
  healthy: boolean;
  recoveredAt: number | null;
}

const DAY = 24 * 60 * 60 * 1000;
const NEW_KEY = 'M4KD';
const OLD_KEY = '7Q2F';
const FIRST_FAILED_ORDER = 4810;
const ORDER_AMOUNT = SALE_USD.toFixed(2);
const TEST_AMOUNT = '1.00';

/** Orders arrive at the pace of the failure counter, so two looks at the logs show different orders. */
function latestOrder(ms: number): { id: number; at: number } {
  const n = Math.floor((ms - OUTAGE_STARTED_MS) / FAILED_PAYMENT_EVERY_MS);
  return { id: FIRST_FAILED_ORDER + n, at: OUTAGE_STARTED_MS + n * FAILED_PAYMENT_EVERY_MS };
}

/** The key the running worker holds. Only a restart picks up the saved one. */
function workerKey(s: SystemSnapshot): string {
  return s.cause === 'expired_key' && s.workerStartedAt < 0 ? OLD_KEY : NEW_KEY;
}

function stamp(s: SystemSnapshot, ms: number): string {
  // Whole seconds of the call, so that a line agrees with the clock on the screen.
  return new Date(Math.floor(s.startedAtUnix / 1000) * 1000 + ms).toISOString().replace('T', ' ').slice(0, 19);
}

function line(s: SystemSnapshot, ms: number, service: string, message: string): string {
  return `${stamp(s, ms)}  ${service.padEnd(14)}  ${message}`;
}

function errorText(s: SystemSnapshot, amount: string): string {
  return s.cause === 'bad_release'
    ? `bank-gateway 400 invalid_amount (received "${amount}")`
    : `bank-gateway 401 unauthorized (payment key ends ${OLD_KEY})`;
}

function startedText(s: SystemSnapshot): string {
  return `started: release ${s.workerRelease}, payment key ends ${workerKey(s)}`;
}

function logs(s: SystemSnapshot, at: number): string[] {
  const bad = s.cause === 'bad_release';
  // A bad release: last good order, r42 goes live, the worker starts it, first error.
  const deployed = bad ? OUTAGE_STARTED_MS - 5000 : -3 * DAY;
  const lastGood = OUTAGE_STARTED_MS - (bad ? 8000 : FAILED_PAYMENT_EVERY_MS);
  const entries: [number, string, string][] = [
    [deployed, 'deploy', 'release r42 went live'],
    [bad ? -9 * DAY : -DAY, 'settings', `new payment key saved (ends ${NEW_KEY})`],
    [lastGood, 'payment-worker', `order #${FIRST_FAILED_ORDER - 1} charged ${ORDER_AMOUNT} USD OK (release ${bad ? 'r41' : 'r42'})`],
    [OUTAGE_STARTED_MS, 'payment-worker', `ERROR order #${FIRST_FAILED_ORDER} ${errorText(s, ORDER_AMOUNT)}`],
  ];
  if (s.rolledBackAt !== null) {
    entries.push([s.rolledBackAt, 'deploy', 'Rollback complete. Live release: r41']);
  }
  const workerStart = s.workerStartedAt < 0 ? deployed + 4000 : s.workerStartedAt;
  entries.push([workerStart, 'payment-worker', startedText(s)]);
  if (s.healthy) {
    const recovered = s.recoveredAt ?? at;
    // The customer of the last failed order tries again.
    entries.push([recovered, 'payment-worker', `order #${latestOrder(recovered).id} charged ${ORDER_AMOUNT} USD OK`]);
  } else {
    const failed = latestOrder(at);
    entries.push([failed.at, 'payment-worker', `ERROR order #${failed.id} ${errorText(s, ORDER_AMOUNT)}`]);
  }
  return entries.sort((a, b) => a[0] - b[0]).map(([ms, service, message]) => line(s, ms, service, message));
}

/** `s` is the system after the action took effect; `before` is just before it did. */
export function toolOutput(action: ActionId, at: number, s: SystemSnapshot, before: SystemSnapshot): string[] {
  switch (action) {
    case 'view_logs':
      return logs(s, at);
    case 'roll_back':
      return before.liveRelease === 'r41'
        ? [line(s, at, 'deploy', 'Live release is already r41. Nothing changed.')]
        : [
            line(s, at - 2500, 'deploy', 'rolling back: r42 -> r41'),
            line(s, at, 'deploy', 'Rollback complete. Live release: r41'),
          ];
    case 'restart_worker':
      return [
        line(s, at - 2000, 'payment-worker', `stopping (release ${before.workerRelease})`),
        line(s, at, 'payment-worker', startedText(s)),
      ];
    case 'test_payment':
      return [
        line(s, at - 1000, 'test-payment', `charging ${TEST_AMOUNT} USD through payment-worker (release ${s.workerRelease})`),
        s.healthy
          ? line(s, at, 'test-payment', 'PASSED: bank-gateway 200 approved')
          : line(s, at, 'test-payment', `FAILED: ${errorText(s, TEST_AMOUNT)}`),
      ];
  }
}
