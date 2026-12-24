/** The last 24 payments. Rules in words: "The shelf" in docs/GAME_RULES.md. */
import { FAILED_PAYMENT_EVERY_MS } from './constants';

export const SHELF_SIZE = 24;
/** At the start the oldest 16 went through and the newest 8 failed. */
export const PAID_BEFORE_OUTAGE = 16;
/** At recovery the waiting customers try again, one after the other. */
const WAITING = 24;
const WAITING_EVERY_MS = 62;
export const WAVE_MS = WAITING * WAITING_EVERY_MS;

/** Payments that failed since the start. */
export const failedBy = (t: number, recoveredAt: number | null) =>
  Math.floor(Math.max(0, Math.min(t, recoveredAt ?? Infinity)) / FAILED_PAYMENT_EVERY_MS);

/** All payments since the start, failed or not. */
export function arrivedBy(t: number, recoveredAt: number | null): number {
  const since = recoveredAt === null ? -1 : t - recoveredAt;
  if (since < 0) return failedBy(t, recoveredAt);
  const waiting = Math.min(WAITING, Math.floor(since / WAITING_EVERY_MS));
  const later = Math.floor(Math.max(0, since - WAVE_MS) / FAILED_PAYMENT_EVERY_MS);
  return failedBy(t, recoveredAt) + waiting + later;
}

/** Oldest first. `id` grows by one per payment. */
export function lastPayments(t: number, recoveredAt: number | null): { id: number; ok: boolean }[] {
  const arrived = arrivedBy(t, recoveredAt);
  const firstPaid = SHELF_SIZE + failedBy(t, recoveredAt);
  return Array.from({ length: SHELF_SIZE }, (_, i) => {
    const id = arrived + i;
    return { id, ok: id < PAID_BEFORE_OUTAGE || id >= firstPaid };
  });
}
