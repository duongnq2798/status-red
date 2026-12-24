/** The last 24 payments, as candles. */
import type { ShelfView } from '@/components/scene/types';
import { derive } from '@/lib/engine';
import { PAID_BEFORE_OUTAGE, SHELF_SIZE, WAVE_MS, arrivedBy, lastPayments } from '@/lib/engine/shelf';
import type { Call } from '@/lib/engine/types';
import { curly } from './quotes';

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** What fits on a flag. */
const FLAG_LETTERS = 22;

/** The player's own words for "fixed", as many as fit. */
function flagOf(quote: string): string {
  const all = curly(quote.replace(/[\s.,!?]+$/, ''));
  const words = all.length <= FLAG_LETTERS ? all : `${all.slice(0, FLAG_LETTERS).replace(/[\s,.!?]+\S*$/, '')}…`;
  return `You: ${/^I\b/.test(words) ? words : words.charAt(0).toLowerCase() + words.slice(1)}`;
}

/** `known`: the debrief shows an earlier second, but knows which sentences counted as "fixed" in the end. */
export function shelfView(call: Call, t: number, known = t): ShelfView {
  const { recoveredAt, outcome, runs } = derive(call, t);
  // After the end nothing changes, except that customers already waiting at recovery still get through.
  const waveEnds = recoveredAt === null ? 0 : recoveredAt + WAVE_MS;
  const until = outcome ? Math.min(t, Math.max(outcome.t, waveEnds)) : t;

  const payments = lastPayments(until, recoveredAt);
  const oldest = payments[0]?.id ?? 0;

  const events: { t: number; label: string; kind: 'tool' | 'you' }[] = [];
  for (const run of runs) {
    if (!run.done) continue;
    if (run.action === 'roll_back') events.push({ t: run.endsAt, label: `Rollback complete ${clock(run.endsAt)}`, kind: 'tool' });
    if (run.action === 'restart_worker') events.push({ t: run.endsAt, label: `Worker restarted ${clock(run.endsAt)}`, kind: 'tool' });
  }
  // A "fixed" that was taken back in time is no longer among the claims, so it leaves the shelf too.
  const saidFixed = derive(call, known).claims.filter((c) => c.claim.kind === 'resolved' && c.t <= t);
  for (const [i, claim] of saidFixed.entries()) {
    if (saidFixed.findIndex((c) => c.turnId === claim.turnId) !== i) continue;
    // "Yes, you can pay now" only confirms the sentence before it, if that one is a "fixed" with its own flag.
    const about = derive(call, claim.t - 1).asking?.turnId;
    if (saidFixed.some((c) => c.turnId === about)) continue;
    events.push({ t: claim.t, label: flagOf(claim.claim.quote), kind: 'you' });
  }

  const markers: ShelfView['markers'] = [];
  for (const { t: at, label, kind } of events.sort((a, b) => a.t - b.t)) {
    // The next payment may still be on its way; the flag then waits for it at the end of the row.
    let paymentId = SHELF_SIZE + arrivedBy(at, recoveredAt);
    if (kind === 'tool' && at === recoveredAt) {
      if (paymentId > oldest + SHELF_SIZE - 1) continue;
      // The repair keeps its flag: once its first payment has gone, all the others still came after it.
      paymentId = Math.max(paymentId, oldest);
    }
    if (paymentId < oldest || markers.some((m) => m.paymentId === paymentId && m.label === label)) continue;
    markers.push({ paymentId, label, kind });
  }
  return { payments, markers, working: payments.filter((p) => p.ok).length };
}

/**
 * The landing page: the same shop, `ms` after the page opened, with nobody
 * repairing it. `out` is how many candles were out by then; a phone, which shows
 * only the newest 12, starts with fewer.
 */
export function idleShelfView(ms: number, out = SHELF_SIZE - PAID_BEFORE_OUTAGE): ShelfView {
  const payments = lastPayments(ms, null).map((p) => ({ ...p, ok: p.id < SHELF_SIZE - out }));
  return { payments, markers: [], working: payments.filter((p) => p.ok).length };
}
