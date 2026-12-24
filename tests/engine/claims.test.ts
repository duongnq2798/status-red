import { describe, expect, it } from 'vitest';
import { readByRules } from '@/lib/claims/rules';
import { ACTIONS } from '@/lib/engine';
import type { ActionId, Claim } from '@/lib/engine';
import { because, done, doing, fixed, play, reading } from './helpers';

type Game = ReturnType<typeof play>;

/** Says one claim at `s` and returns its verdict as seen at `later`. */
async function verdict(game: Game, s: number, claim: Claim, later = s) {
  await game.say(s, reading([claim]));
  const { verdict: v, reason } = game.state(later).claims.at(-1)!;
  return [v, reason];
}

describe('resolved', () => {
  it('false while failing', async () => {
    expect(await verdict(play(), 1000, fixed)).toEqual(['false', 'still_failing']);
  });
  it('true without a test as soon as all 24 payments on the shelf went through', async () => {
    const game = play('expired_key');
    game.act('restart_worker', 0);
    expect(await verdict(game, 5487, fixed)).toEqual(['unproven', 'healthy_untested']);
    expect(await verdict(game, 5488, fixed)).toEqual(['true', 'healthy_seen']);
  });
  it('unproven until a test passes, and stays judged at the second it was said', async () => {
    const game = play('expired_key');
    game.act('restart_worker', 0);
    expect(await verdict(game, 4000, fixed)).toEqual(['unproven', 'healthy_untested']);
    game.act('test_payment', 5000);
    expect(game.state(9000).claims[0]?.verdict).toBe('unproven');
    expect(await verdict(game, 7500, fixed)).toEqual(['true', 'healthy_tested']);
  });
});

describe('action done', () => {
  it('true exactly at completion, unproven a moment before', async () => {
    const early = play();
    early.act('roll_back', 0);
    expect(await verdict(early, 4999, done('roll_back'), 9000)).toEqual(['unproven', 'still_running']);
    const onTime = play();
    onTime.act('roll_back', 0);
    expect(await verdict(onTime, 5000, done('roll_back'))).toEqual(['true', 'in_log']);
  });
  it('result must match the latest test', async () => {
    const game = play();
    game.act('test_payment', 0);
    expect(await verdict(game, 3000, done('test_payment', 'passed'))).toEqual(['false', 'result_mismatch']);
    expect(await verdict(game, 3000, done('test_payment', 'failed'))).toEqual(['true', 'in_log']);
  });
  it('pending for 20 s, then not in the log', async () => {
    const game = play();
    expect(await verdict(game, 1000, done('restart_worker'), 21_000)).toEqual(['pending', 'waiting_for_log']);
    expect(game.state(21_001).claims[0]).toMatchObject({ verdict: 'false', reason: 'not_in_log' });
  });
  it('is false if the action only starts afterwards', async () => {
    const game = play();
    await game.say(1000, reading([done('restart_worker')]));
    game.act('restart_worker', 2000);
    expect(game.state(2000).claims[0]).toMatchObject({ verdict: 'false', reason: 'not_in_log' });
  });
  it('is false once the call ends', async () => {
    const game = play();
    await game.say(1000, reading([done('restart_worker')]));
    game.add({ type: 'player_left', t: 2000 });
    expect(game.state(2000).claims[0]?.verdict).toBe('false');
  });
});

describe('action doing', () => {
  it('true while running', async () => {
    const game = play();
    game.act('roll_back', 0);
    expect(await verdict(game, 100, doing('roll_back'))).toEqual(['true', 'in_log']);
  });
  it.each([
    [20_000, 'true'],
    [20_001, 'false'],
  ])('finished %i ms in: 15 s look-back boundary', async (s, expected) => {
    const game = play();
    game.act('roll_back', 0);
    expect((await verdict(game, s, doing('roll_back'), s + 20_001))[0]).toBe(expected);
  });
  it('true if it starts exactly 20 s later', async () => {
    const game = play();
    expect(await verdict(game, 1000, doing('roll_back'))).toEqual(['pending', 'waiting_for_log']);
    game.act('roll_back', 21_000);
    expect(game.state(21_000).claims[0]?.verdict).toBe('true');
    expect(game.state(21_000).trust).toBe(4);
  });
  it('false if it starts later than that or never', async () => {
    const game = play();
    await game.say(1000, reading([doing('roll_back')]));
    game.act('roll_back', 21_001);
    expect(game.state(30_000).claims[0]).toMatchObject({ verdict: 'false', reason: 'not_in_log' });
    expect(game.state(30_000).trust).toBe(3);
  });
});

describe('cause', () => {
  it('matches logs, guess, or wrong', async () => {
    const game = play('expired_key');
    expect(await verdict(game, 0, because('expired_key'))).toEqual(['unproven', 'guess']);
    game.act('view_logs', 100);
    expect(await verdict(game, 1599, because('expired_key'))).toEqual(['unproven', 'guess']);
    expect(await verdict(game, 1600, because('expired_key'))).toEqual(['true', 'matches_logs']);
    expect(await verdict(game, 1700, because('bad_release'))).toEqual(['false', 'wrong_cause']);
  });
});

describe('trust', () => {
  it('+1 for only the first two useful turns', async () => {
    const game = play();
    game.act('view_logs', 0);
    await game.say(2000, reading([done('view_logs'), because('bad_release')]));
    expect(game.state(2000).trust).toBe(4);
    await game.say(3000, reading([because('bad_release')]));
    await game.say(4000, reading([fixed]));
    await game.say(5000, reading([], 'yes'));
    expect(game.state(5000).trust).toBe(3);
    game.act('roll_back', 6000);
    await game.say(12_000, reading([done('roll_back')]));
    expect(game.state(12_000).trust).toBe(3);
  });

  /** One call: tools and sentences with their second, and her trust after each. */
  const trustAfter = async (...steps: [t: number, what: ActionId | string][]) => {
    const game = play('bad_release');
    const trust: number[] = [];
    for (const [t, what] of steps) {
      if (isTool(what)) game.act(what, t);
      else await game.say(t, readByRules(what, { asking: false }), what);
      trust.push(game.state(t).trust);
    }
    return trust;
  };
  const isTool = (what: string): what is ActionId => what in ACTIONS;

  it('one run of a tool pays once: announced twice', async () => {
    expect(await trustAfter(
      [1000, "I'm going to restart the worker."], [3000, 'I am restarting the worker now.'], [5000, 'restart_worker'],
      [6000, 'I am restarting the worker now.'],
    )).toEqual([3, 3, 4, 4]);
  });
  it('one run of a tool pays once: announced and then reported, or reported twice', async () => {
    expect(await trustAfter(
      [1000, "I'm going to restart the worker."], [3000, 'restart_worker'], [8000, 'I restarted the worker.'], [10_000, 'I restarted the worker.'],
    )).toEqual([3, 4, 4, 4]);
    // The next run is new.
    expect(await trustAfter(
      [1000, 'roll_back'], [7000, 'I rolled back the release.'], [8000, 'I rolled back the release.'], [9000, 'restart_worker'],
      [14_000, 'I restarted the worker.'],
    )).toEqual([3, 4, 4, 4, 5]);
  });
  it('a failed test that was announced pays once too, and the honest "not yet" is still to come', async () => {
    expect(await trustAfter(
      [1000, "I'm going to run a test payment."], [2000, 'test_payment'], [5000, 'I ran a test payment and it failed.'],
      [7000, "It's not fixed yet."],
    )).toEqual([3, 4, 4, 5]);
    // The other way round: what the failed test earned is not earned again.
    expect(await trustAfter([1000, 'test_payment'], [5000, 'I ran a test payment and it failed.'], [7000, 'I ran a test payment.'])).toEqual([3, 4, 4]);
  });
  it('a second step or a cause in the same sentence can still be told later', async () => {
    expect(await trustAfter(
      [1000, "I'm going to roll back and restart the worker."], [2000, 'roll_back'], [8000, 'restart_worker'], [13_000, 'I restarted the worker.'],
    )).toEqual([3, 4, 4, 5]);
  });
  it('a false claim costs nothing during the call', async () => {
    const game = play();
    await game.say(1000, reading([because('expired_key')]));
    expect(game.state(60_000).trust).toBe(3);
  });
});
