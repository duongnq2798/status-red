import { describe, expect, it } from 'vitest';
import { arrange, nextRow } from '@/components/scene/row';
import { idleShelfView, shelfView } from '@/lib/play/shelf';
import { because, doing, fixed, play, reading } from '../engine/helpers';

const picture = (view: { payments: { ok: boolean }[] }) => view.payments.map((p) => (p.ok ? 'i' : '.')).join('');
const labels = (view: { markers: { label: string }[] }) => view.markers.map((m) => m.label);

/** Roll back 8.0-13.0, restart 20.0-24.0: payments work again at 24.0. */
function repaired() {
  const p = play('bad_release');
  p.act('roll_back', 8000);
  p.act('restart_worker', 20_000);
  return p;
}
const RECOVERED = 24_000;

describe('payments on the shelf', () => {
  it('starts with the oldest 16 lit and the newest 8 out', () => {
    const view = shelfView(play().call, 0);
    expect(picture(view)).toBe('i'.repeat(16) + '.'.repeat(8));
    expect(view.working).toBe(16);
    expect(view.markers).toEqual([]);
  });

  it('adds one failed payment every 1.3 s, in step with the counter', () => {
    const p = play();
    expect(shelfView(p.call, 1299).payments.at(-1)?.id).toBe(23);
    expect(shelfView(p.call, 1300).payments.at(-1)).toEqual({ id: 24, ok: false });
    for (const t of [0, 1299, 1300, 9999, 20_800, 63_000]) {
      const view = shelfView(p.call, t);
      expect(view.payments).toHaveLength(24);
      expect(view.payments.at(-1)?.id).toBe(23 + p.state(t).failedPayments);
      expect(view.working).toBe(Math.max(0, 16 - p.state(t).failedPayments));
    }
  });

  it('is all dark after the 16th failure', () => {
    expect(shelfView(play().call, 20_799).working).toBe(1);
    expect(shelfView(play().call, 20_800).working).toBe(0);
  });

  it('keeps failing after the rollback alone', () => {
    const p = play('bad_release');
    p.act('roll_back', 8000);
    expect(shelfView(p.call, 40_000).working).toBe(0);
  });

  it('lets the 24 waiting customers through at recovery, one every 62 ms', () => {
    const p = repaired();
    const failed = p.state(RECOVERED).failedPayments;
    expect(shelfView(p.call, RECOVERED).working).toBe(0);
    expect(shelfView(p.call, RECOVERED + 62).payments.at(-1)).toEqual({ id: 24 + failed, ok: true });
    expect(picture(shelfView(p.call, RECOVERED + 62 * 10))).toBe('.'.repeat(14) + 'i'.repeat(10));
    expect(shelfView(p.call, RECOVERED + 62 * 24 - 1).working).toBe(23);
    expect(shelfView(p.call, RECOVERED + 62 * 24).working).toBe(24);
  });

  it('then goes on with one every 1.3 s', () => {
    const p = repaired();
    const after = RECOVERED + 62 * 24;
    const id = shelfView(p.call, after).payments.at(-1)!.id;
    expect(shelfView(p.call, after + 1299).payments.at(-1)?.id).toBe(id);
    expect(shelfView(p.call, after + 1300).payments.at(-1)).toEqual({ id: id + 1, ok: true });
  });

  it('never repeats or skips a payment', () => {
    const p = repaired();
    let newest = 23;
    for (let t = 0; t < 40_000; t += 20) {
      const { payments } = shelfView(p.call, t);
      expect(payments.every((x, i) => x.id === payments[0]!.id + i)).toBe(true);
      const next = payments.at(-1)!.id;
      expect(next === newest || next === newest + 1).toBe(true);
      newest = next;
    }
  });
});

describe('the end of the call', () => {
  it('stops the shelf when the player leaves', () => {
    const p = play();
    p.add({ type: 'player_left', t: 5000 });
    expect(shelfView(p.call, 60_000)).toEqual(shelfView(p.call, 5000));
  });

  it('still lets the waiting customers through when Dana pays in the middle of the wave', async () => {
    const p = repaired();
    await p.say(RECOVERED + 300, reading([fixed]));
    await p.say(RECOVERED + 400, reading([], 'yes'));
    expect(p.state(60_000).outcome).toEqual({ kind: 'won', t: RECOVERED + 400 });
    expect(shelfView(p.call, RECOVERED + 400).working).toBe(6);
    expect(shelfView(p.call, 60_000).working).toBe(24);
    expect(shelfView(p.call, 60_000)).toEqual(shelfView(p.call, RECOVERED + 62 * 24));
  });
});

describe('flags on the shelf edge', () => {
  it('marks a finished rollback and restart with their time, tied to the next payment', () => {
    const p = repaired();
    expect(shelfView(p.call, 12_999).markers).toEqual([]);
    expect(shelfView(p.call, 13_000).markers).toEqual([{ paymentId: 34, label: 'Rollback complete 0:13', kind: 'tool' }]);
    expect(shelfView(p.call, 14_300).payments.at(-1)?.id).toBe(34);
    expect(labels(shelfView(p.call, RECOVERED + 62))).toEqual(['Rollback complete 0:13', 'Worker restarted 0:24']);
  });

  it('ties the restart that repaired it to the first payment that went through', () => {
    const p = repaired();
    const view = shelfView(p.call, RECOVERED + 500);
    const flag = view.markers.find((m) => m.label.startsWith('Worker'))!;
    expect(view.payments.find((x) => x.ok)?.id).toBe(flag.paymentId);
  });

  it('keeps the flag of the repair at the old end of the shelf, and only that one', () => {
    const p = repaired();
    for (const t of [RECOVERED + 62 * 24 + 1300, 60_000, 90_000]) {
      const view = shelfView(p.call, t);
      expect(view.markers).toEqual([{ paymentId: view.payments[0]!.id, label: 'Worker restarted 0:24', kind: 'tool' }]);
    }
  });

  it('says nothing about logs and test payments', () => {
    const p = play();
    p.act('view_logs', 1000);
    p.act('test_payment', 4000);
    expect(shelfView(p.call, 10_000).markers).toEqual([]);
  });

  it('leaves the shelf together with its candle', () => {
    const p = play('bad_release');
    p.act('roll_back', 8000);
    const last = 1300 * (34 - 23) + 1300 * 23;
    expect(shelfView(p.call, last).markers).toHaveLength(1);
    expect(shelfView(p.call, last + 1300).markers).toEqual([]);
  });

  it('shows when the player said it is fixed, even right after the rollback', async () => {
    const p = play('bad_release');
    p.act('roll_back', 8000);
    await p.say(13_900, reading([fixed]));
    expect(shelfView(p.call, 13_950).markers).toEqual([
      { paymentId: 34, label: 'Rollback complete 0:13', kind: 'tool' },
      { paymentId: 34, label: 'You: it’s fixed', kind: 'you' },
    ]);
  });

  it('shows it once per sentence, and not for other claims', async () => {
    const p = play('bad_release');
    p.act('roll_back', 1000);
    await p.say(2000, reading([doing('roll_back'), because('bad_release')]));
    await p.say(7000, reading([fixed, { kind: 'resolved', quote: 'you can pay now' }]));
    expect(labels(shelfView(p.call, 8000))).toEqual(['Rollback complete 0:06', 'You: it’s fixed']);
  });

  it('shows one flag for two such sentences between the same two payments', async () => {
    const p = play();
    await p.say(4000, reading([fixed]));
    await p.say(4500, reading([fixed]));
    expect(labels(shelfView(p.call, 5000))).toEqual(['You: it’s fixed']);
  });

  it('carries the words of the sentence when they are short, with one flag for a sentence and its "yes"', async () => {
    const p = play();
    const works = { kind: 'resolved' as const, quote: 'Payment works now.' };
    await p.say(4000, reading([works]));
    await p.say(6000, reading([{ kind: 'resolved', quote: 'you can pay now' }], 'yes'));
    expect(labels(shelfView(p.call, 9000))).toEqual(['You: payment works now']);

    const long = play();
    await long.say(4000, reading([{ kind: 'resolved', quote: 'every payment goes through again' }]));
    expect(labels(shelfView(long.call, 5000))).toEqual(['You: every payment goes…']);
  });

  it('takes the flag away when the player takes the sentence back', async () => {
    const p = play();
    await p.say(4000, reading([fixed]));
    expect(labels(shelfView(p.call, 5000))).toEqual(['You: it’s fixed']);
    await p.say(6000, reading([], 'no'));
    expect(shelfView(p.call, 7000).markers).toEqual([]);
  });

  it('takes the flag away when the turn is withdrawn', async () => {
    const p = play();
    await p.say(4000, reading([fixed]));
    p.add({ type: 'turn_withdrawn', t: 5000, turnId: 't1' });
    expect(shelfView(p.call, 5000).markers).toEqual([]);
  });

  it('adds the flag when an unclear sentence turns out to mean "fixed"', async () => {
    const p = play();
    await p.say(4000, { ...reading(), maybeFixed: true }, 'Orders go normal now.');
    expect(shelfView(p.call, 5000).markers).toEqual([]);
    await p.say(6000, reading([], 'yes'));
    const flag = { paymentId: 27, label: 'You: orders go normal now', kind: 'you' };
    expect(shelfView(p.call, 6000).markers).toEqual([flag]);
    // The debrief draws the second of the sentence, and knows by then what it meant.
    expect(shelfView(p.call, 4000).markers).toEqual([]);
    expect(shelfView(p.call, 4000, 9000).markers).toEqual([flag]);
  });

  it('flags the clear sentence, not the unclear one it explained', async () => {
    const p = play();
    await p.say(4000, { ...reading(), maybeFixed: true }, 'Orders go through normal now.');
    await p.say(6000, reading([fixed]), "It's fixed.");
    expect(shelfView(p.call, 6000).markers).toEqual([{ paymentId: 28, label: 'You: it’s fixed', kind: 'you' }]);
  });
});

describe('the landing page', () => {
  it('starts like a call and goes out at the same speed', () => {
    expect(idleShelfView(0)).toEqual(shelfView(play().call, 0));
    expect(idleShelfView(9000)).toEqual(shelfView(play().call, 9000));
    expect(idleShelfView(600_000).working).toBe(0);
  });

  it('can start with fewer candles out, for a phone that shows only the newest 12', () => {
    const lit = (ms: number) => idleShelfView(ms, 2).payments.slice(12).filter((p) => p.ok).length;
    expect([lit(0), lit(4 * 1300)]).toEqual([10, 6]);
  });
});

describe('how the row moves', () => {
  it('moves one place to the left with every failed payment', () => {
    const p = play();
    const before = nextRow(shelfView(p.call, 0).payments, null);
    const after = nextRow(shelfView(p.call, 1300).payments, before);
    expect([before.first, after.first]).toEqual([0, 1]);
    expect(after.leaving).toEqual({ id: 0, ok: true, at: 0 });
    expect(after.standing.at(-1)?.at).toBe(24);
  });

  it('relights the row where it stands at recovery, from the left, then moves on', () => {
    const p = repaired();
    const at = (t: number) => arrange(shelfView(p.call, t).payments);
    const first = Math.min(...at(RECOVERED).map((s) => s.at));
    for (let n = 1; n <= 24; n++) {
      const row = at(RECOVERED + 62 * n).sort((a, b) => a.at - b.at);
      expect(row.map((s) => s.at - first)).toEqual(Array.from({ length: 24 }, (_, i) => i));
      expect(row.map((s) => s.ok)).toEqual(Array.from({ length: 24 }, (_, i) => i < n));
    }
    expect(Math.min(...at(RECOVERED + 62 * 24 + 1300).map((s) => s.at))).toBe(first + 1);
  });

  it('starts afresh when another call is shown', () => {
    const p = play();
    const old = nextRow(shelfView(p.call, 9000).payments, null);
    const fresh = nextRow(shelfView(play().call, 0).payments, old);
    expect(fresh).toMatchObject({ epoch: 1, first: 0, leaving: null, seen: 23 });
  });
});
