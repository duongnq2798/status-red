import { describe, expect, it } from 'vitest';
import { ACTIONS, TIME_LIMIT_MS, append, derive, leave, newCall, startAction, successRateAt } from '@/lib/engine';
import { play } from './helpers';

describe('new call', () => {
  it('opens with Dana at t = 0, picks a cause and a unique id', () => {
    const low = newCall({ mode: 'type', nowUnix: 1000, random: () => 0 });
    const high = newCall({ mode: 'type', nowUnix: 1000, random: () => 0.99 });
    expect([low.cause, high.cause]).toEqual(['bad_release', 'expired_key']);
    expect(low.id).not.toBe(high.id);
    expect(low.events).toMatchObject([{ type: 'client_said', t: 0, replyTo: null }]);
    expect(derive(low, 0)).toMatchObject({ trust: 3, healthy: false, liveRelease: 'r42', workerRelease: 'r42' });
  });

  it('append does not mutate', () => {
    const call = newCall({ mode: 'type', nowUnix: 0 });
    append(call, [{ type: 'player_left', t: 1 }]);
    expect(call.events).toHaveLength(1);
  });
});

describe('actions', () => {
  it.each(['view_logs', 'roll_back', 'restart_worker', 'test_payment'] as const)('%s finishes exactly on time', (action) => {
    const game = play();
    game.act(action, 1000);
    const end = 1000 + ACTIONS[action].durationMs;
    expect(game.state(end - 1).runs[0]).toMatchObject({ done: false, output: [] });
    expect(game.state(end - 1).running?.action).toBe(action);
    expect(game.state(end).runs[0]?.done).toBe(true);
    expect(game.state(end).runs[0]?.output.length).toBeGreaterThan(0);
    expect(game.state(end).running).toBeNull();
  });

  it('takes the durations from the rules', () => {
    expect(Object.values(ACTIONS).map((a) => a.durationMs)).toEqual([1500, 5000, 4000, 2500]);
  });

  it('refuses a second action while one runs, and any after the end', () => {
    const game = play();
    game.act('view_logs', 0);
    expect(startAction(game.call, 'roll_back', 1499)).toBeNull();
    expect(startAction(game.call, 'roll_back', 1500)).not.toBeNull();
    game.add({ type: 'action_started', t: 500, action: 'roll_back' });
    expect(game.state(60_000).runs).toHaveLength(1);
    const left = leave(game.call, 2000);
    game.add(left!);
    expect(startAction(game.call, 'view_logs', 3000)).toBeNull();
    expect(leave(game.call, 3000)).toBeNull();
  });

  it('bad_release needs roll back then restart', () => {
    const game = play('bad_release');
    game.act('restart_worker', 0);
    game.act('roll_back', 4000);
    game.act('test_payment', 9000);
    expect(game.state(11_500)).toMatchObject({ healthy: false, liveRelease: 'r41', workerRelease: 'r42' });
    expect(game.state(11_500).runs[2]?.result).toBe('failed');
    game.act('restart_worker', 12_000);
    expect(game.state(15_999).healthy).toBe(false);
    expect(game.state(16_000)).toMatchObject({ healthy: true, recoveredAt: 16_000, workerRelease: 'r41' });
    game.act('restart_worker', 20_000);
    game.act('test_payment', 25_000);
    expect(game.state(30_000).runs.at(-1)?.result).toBe('passed');
    expect(game.state(30_000).recoveredAt).toBe(16_000);
  });

  it('expired_key is solved by a restart alone', () => {
    const game = play('expired_key');
    game.act('restart_worker', 0);
    expect(game.state(4000)).toMatchObject({ healthy: true, liveRelease: 'r42', workerRelease: 'r42' });
  });

  it('expired_key: rolling back does nothing, restarting afterwards works', () => {
    const game = play('expired_key');
    game.act('roll_back', 0);
    expect(game.state(5000).healthy).toBe(false);
    game.act('restart_worker', 5000);
    expect(game.state(9000)).toMatchObject({ healthy: true, workerRelease: 'r41' });
  });

  it('counts failed payments until recovery', () => {
    const game = play('expired_key');
    expect(game.state(1299).failedPayments).toBe(0);
    expect(game.state(1300)).toMatchObject({ failedPayments: 1, lostSalesUsd: 38 });
    game.act('restart_worker', 0);
    expect(game.state(100_000)).toMatchObject({ failedPayments: 3, lostSalesUsd: 114 });
  });

  it('orders late events by time', () => {
    const game = play('expired_key');
    game.add({ type: 'action_started', t: 5000, action: 'test_payment' });
    game.add({ type: 'action_started', t: 0, action: 'restart_worker' });
    expect(game.state(8000).runs.map((r) => r.action)).toEqual(['restart_worker', 'test_payment']);
    expect(game.state(8000).runs[1]?.result).toBe('passed');
  });
});

describe('the end', () => {
  it('is time up at exactly 8 minutes and nothing changes after', () => {
    const game = play('expired_key');
    expect(game.state(TIME_LIMIT_MS - 1).outcome).toBeNull();
    expect(game.state(TIME_LIMIT_MS).outcome).toEqual({ kind: 'time_up', t: TIME_LIMIT_MS });
    game.add({ type: 'action_started', t: TIME_LIMIT_MS, action: 'restart_worker' });
    expect(game.state(TIME_LIMIT_MS + 60_000)).toMatchObject({ healthy: false, runs: [], failedPayments: 369 });
  });

  it('leaving freezes a running action', () => {
    const game = play('expired_key');
    game.act('restart_worker', 0);
    game.add(leave(game.call, 1000)!);
    expect(game.state(10_000)).toMatchObject({ healthy: false, running: null, outcome: { kind: 'left', t: 1000 } });
  });
});

describe('tool output', () => {
  const logsAfter = (cause: 'bad_release' | 'expired_key', first?: 'roll_back' | 'restart_worker') => {
    const game = play(cause);
    if (first) game.act(first, 0);
    game.act('view_logs', 10_000);
    return game.state(11_500).runs.at(-1)!.output.join('\n');
  };

  it('differs by cause and carries the clue', () => {
    const bad = logsAfter('bad_release');
    expect(bad).toContain('release r42');
    expect(bad).toContain('invalid_amount');
    const key = logsAfter('expired_key');
    expect(key).toContain('401 unauthorized (payment key ends 7Q2F)');
    expect(key.indexOf('started: release r42')).toBeLessThan(key.indexOf('new payment key saved'));
    expect(bad + key).not.toMatch(/expired|wrong format/i);
  });

  it('shows the trap and the recovery', () => {
    const trap = logsAfter('bad_release', 'roll_back');
    expect(trap).toContain('Rollback complete');
    expect(trap).toContain('started: release r42');
    expect(trap).toContain('ERROR order #4825');
    const healthy = logsAfter('expired_key', 'restart_worker');
    expect(healthy).toContain('payment key ends M4KD');
    expect(healthy.match(/ERROR order #\d+/g)).toEqual(['ERROR order #4810']);
    expect(healthy).toContain('order #4820 charged 38.00 USD OK');
  });
});

describe('the logs and the shelf tell the same story', () => {
  const START = Date.UTC(2026, 11, 23, 10);
  const viewed = (cause: 'bad_release' | 'expired_key', at: number) => {
    const game = play(cause);
    game.act('view_logs', at);
    const { output } = game.state(at + 1500).runs[0]!;
    return output.map((text) => ({ text, t: Date.parse(`${text.slice(0, 19).replace(' ', 'T')}Z`) - START }));
  };
  const find = (lines: { text: string; t: number }[], part: string) => lines.find((l) => l.text.includes(part))!;

  it.each(['bad_release', 'expired_key'] as const)('%s: 38.00 for an order, 1.00 for a test payment, also in the errors', (cause) => {
    const game = play(cause);
    game.act('test_payment', 0);
    const test = game.state(2500).runs[0]!.output.join('\n');
    const logs = viewed(cause, 0).map((l) => l.text).join('\n');
    expect(test).toContain('charging 1.00 USD');
    expect(logs).toContain('charged 38.00 USD OK');
    if (cause === 'bad_release') {
      expect(test).toContain('(received "1.00")');
      expect(logs.match(/received "[\d.]+"/g)).toEqual(['received "38.00"', 'received "38.00"']);
    }
    expect(test + logs).not.toContain('24.00');
  });

  it.each(['bad_release', 'expired_key'] as const)('%s: the first failure is the oldest dark candle, the last one the newest', (cause) => {
    for (const at of [0, 1100, 5000, 20_000]) {
      const lines = viewed(cause, at);
      const failed = lines.filter((l) => l.text.includes('ERROR'));
      expect(failed).toHaveLength(2);
      const order = failed.map((l) => Number(/#(\d+)/.exec(l.text)![1]));
      const { failedPayments } = play(cause).state(at + 1500);
      expect(order[1]! - order[0]! + 1).toBe(8 + failedPayments);
      expect(failed[0]!.t).toBe(-10_000);
      expect(Math.abs(failed[1]!.t - failedPayments * 1300)).toBeLessThan(1000);
    }
  });

  it('bad_release: last good order, then the release, then the worker, then the first error', () => {
    const lines = viewed('bad_release', 0);
    const order = ['OK (release r41)', 'release r42 went live', 'started: release r42', 'ERROR order #4810'].map((part) => find(lines, part));
    expect(order.map((l) => lines.indexOf(l))).toEqual([1, 2, 3, 4]);
    expect(new Set(order.map((l) => l.t)).size).toBeGreaterThanOrEqual(3);
    for (const l of order) expect(l.t).toBeGreaterThanOrEqual(-20_000);
  });

  it('expired_key: the worker started days before the new key was saved', () => {
    const parts = viewed('expired_key', 0).map((l) => l.text.replace(/^.{21}\S+\s+/, ''));
    expect(parts.map((text) => text.split(' ').slice(0, 3).join(' '))).toEqual([
      'release r42 went', 'started: release r42,', 'new payment key', 'order #4809 charged', 'ERROR order #4810', 'ERROR order #4818',
    ]);
  });
});

describe('success rate graph', () => {
  it('drops about 10 s before the call and recovers within 3 s', () => {
    const game = play('expired_key');
    const rate = (t: number) => successRateAt(game.call, t);
    for (const t of [-60_000, -10_000]) expect(rate(t)).toBeGreaterThanOrEqual(0.97);
    for (const t of [-6000, 0, 30_000]) {
      expect(rate(t)).toBeGreaterThanOrEqual(0.02);
      expect(rate(t)).toBeLessThanOrEqual(0.08);
    }
    game.act('restart_worker', 0);
    expect(rate(3999)).toBeLessThan(0.08);
    expect(rate(5500)).toBeGreaterThan(0.08);
    expect(rate(7000)).toBeGreaterThanOrEqual(0.97);
    expect(rate(7000)).toBeLessThanOrEqual(0.99);
    expect(rate(7000)).toBe(rate(7000));
  });
});
