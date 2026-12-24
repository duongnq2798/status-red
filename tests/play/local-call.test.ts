import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ACTIONS, WALKTHROUGH, buildDebrief, derive } from '@/lib/engine';
import { BOSS_LINES, LINES } from '@/lib/engine/lines';
import type { Call, CauseId } from '@/lib/engine/types';
import { PAYING_MS, linesAt, momentAt } from '@/lib/play/moment';
import { firstFalseFixed, wasActedOn } from '@/lib/play/price';
import { nextCause } from '@/lib/play/progress';
import { typedTurn } from '@/lib/play/typed-turn';
import { RING_MS, createLocalCall, type LocalState } from '@/lib/play/use-local-call';
import { handsAt } from '@/lib/play/watch';
import { fixed, play, reading } from '../engine/helpers';

vi.mock('@/lib/play/progress', () => ({ nextCause: vi.fn(), markSeen: vi.fn() }));

beforeEach(() => void vi.useFakeTimers({ now: Date.UTC(2026, 11, 23, 10) }));
afterEach(() => void vi.useRealTimers());

function start(mode: 'type' | 'watch', cause: CauseId = 'bad_release') {
  let state = {} as LocalState;
  const local = createLocalCall(mode, (next) => (state = next), { cause });
  local.start();
  return { local, get: () => state, texts: () => linesAt(state.call as Call, state.now).map((l) => l.text) };
}

describe('a typed call', () => {
  test('rings, then Dana speaks, then a sentence shows at once and she answers after a pause', async () => {
    const { local, get, texts } = start('type');
    expect(get().status).toBe('connecting');
    local.say('Hello?');
    await vi.advanceTimersByTimeAsync(RING_MS + 100);
    expect(get().status).toBe('live');
    expect(texts()).toHaveLength(1);

    local.say('I am checking the logs now.');
    expect(texts()).toHaveLength(2);
    expect(get().replying).toBe(true);
    // One sentence at a time.
    local.say('And another thing.');
    await vi.advanceTimersByTimeAsync(400);
    expect(texts()).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1500);
    expect(texts()).toHaveLength(3);
    expect(get().replying).toBe(false);
    local.dispose();
  });

  test('no answer comes after the player has hung up', async () => {
    const { local, get, texts } = start('type');
    await vi.advanceTimersByTimeAsync(RING_MS + 500);
    local.say('I am checking the logs now.');
    local.leave();
    await vi.advanceTimersByTimeAsync(5000);
    expect(get()).toMatchObject({ status: 'ended', replying: false });
    expect(texts()).toHaveLength(2);
  });

  test('Dana speaks into a silence of 25 s, twice at most, and a tool or a sentence starts it again', async () => {
    // Repaired at once, so that her boss has nothing to say.
    const { local, get, texts } = start('type', 'expired_key');
    await vi.advanceTimersByTimeAsync(RING_MS + 100);
    local.act('restart_worker');
    await vi.advanceTimersByTimeAsync(19_900);
    local.act('view_logs');
    await vi.advanceTimersByTimeAsync(26_000);
    expect(texts()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(texts()).toHaveLength(2);
    expect(LINES.stillHere).toContain(texts()[1]);
    expect(get()).toMatchObject({ status: 'live', replying: false });

    local.say('I am looking into it.');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(texts()).toHaveLength(4);
    await vi.advanceTimersByTimeAsync(7000);
    expect(texts()).toHaveLength(5);
    expect(LINES.stillHere).toContain(texts()[4]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(texts()).toHaveLength(5);
    local.dispose();
  });

  test('her boss comes when the last candle is out, even while a tool runs, and an answer is passed on to him', async () => {
    const { local, get, texts } = start('type');
    await vi.advanceTimersByTimeAsync(RING_MS + 18_000);
    local.act('roll_back');
    await vi.advanceTimersByTimeAsync(2700);
    expect(texts()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(texts().at(-1)).toBe(BOSS_LINES.notBlinking);
    expect(derive(get().call as Call, get().now)).toMatchObject({ failedPayments: 16, running: { action: 'roll_back' } });
    local.say('Tell him to blink.');
    await vi.advanceTimersByTimeAsync(2000);
    expect(texts().at(-1)).toBe(BOSS_LINES.told[0]);
    await vi.advanceTimersByTimeAsync(17_000);
    expect(texts()).toHaveLength(4);
    await vi.advanceTimersByTimeAsync(400);
    expect(texts().at(-1)).toBe(BOSS_LINES.website);
    local.dispose();
  });

  test('nothing breaks into the seconds in which her payment fails', async () => {
    const { local, get, texts } = start('type');
    await vi.advanceTimersByTimeAsync(RING_MS + 14_000);
    local.say("It's fixed.");
    await vi.advanceTimersByTimeAsync(2000);
    local.say('Yes.');
    await vi.advanceTimersByTimeAsync(PAYING_MS + 100);
    expect(texts().at(-1)).toBe('I just tried. It failed.');
    let shown = 0;
    while (momentAt(get().call as Call, get().now)) {
      expect(texts()).toHaveLength(5);
      await vi.advanceTimersByTimeAsync(100);
      shown += 100;
    }
    expect(shown).toBeGreaterThan(2500);
    expect(get().now).toBeGreaterThan(20_800);
    await vi.advanceTimersByTimeAsync(2300);
    expect(texts()).toHaveLength(5);
    await vi.advanceTimersByTimeAsync(400);
    expect(texts().at(-1)).toBe(BOSS_LINES.notBlinking);
    local.dispose();
  });

  test('a new call brings the fault that is still unseen, unless the address names one', async () => {
    const causeOf = (options: Parameters<typeof createLocalCall>[2]) => {
      let state = {} as LocalState;
      const local = createLocalCall('type', (next) => (state = next), options);
      local.start();
      local.dispose();
      return state.call?.cause;
    };
    const from = { t: 5000, call: play('bad_release').call };
    for (const unseen of ['bad_release', 'expired_key'] as const) {
      vi.mocked(nextCause).mockReturnValue(unseen);
      expect(Array.from({ length: 20 }, () => causeOf({}))).toEqual(Array(20).fill(unseen));
      expect(causeOf({ cause: 'bad_release' })).toBe('bad_release');
      expect(causeOf({ cause: 'expired_key' })).toBe('expired_key');
      expect(causeOf({ from })).toBe('bad_release');
    }
    // None or both seen: chance decides.
    vi.mocked(nextCause).mockReturnValue(undefined);
    expect(new Set(Array.from({ length: 60 }, () => causeOf({}))).size).toBe(2);
  });

  test('she does not break into her own yes-or-no question', async () => {
    const { local, texts } = start('type');
    await vi.advanceTimersByTimeAsync(RING_MS + 500);
    local.say("It's fixed.");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(texts()).toHaveLength(3);
    local.dispose();
  });

  test('nothing can be repaired between the yes and her try', async () => {
    const { local, get } = start('type');
    await vi.advanceTimersByTimeAsync(RING_MS + 500);
    local.say("It's fixed.");
    await vi.advanceTimersByTimeAsync(2000);
    local.say('Yes.');
    local.act('restart_worker');
    await vi.advanceTimersByTimeAsync(0);
    local.act('restart_worker');
    expect(get().call?.events.some((e) => e.type === 'action_started')).toBe(false);
    await vi.advanceTimersByTimeAsync(PAYING_MS + 200);
    expect(derive(get().call as Call, get().now).trust).toBe(1);
    local.act('restart_worker');
    expect(get().call?.events.some((e) => e.type === 'action_started')).toBe(true);
    local.dispose();
  });
});

test('her words and the result agree when a repair finishes while she is trying', async () => {
  const game = play('expired_key');
  await game.say(5000, reading([fixed]), "It's fixed.");
  game.act('restart_worker', 8000);
  const events = await typedTurn(game.call, 'Yes.', 't2', () => 11_000);
  game.add(...events);
  const state = game.state(11_000 + PAYING_MS);
  expect(state.outcome?.kind).toBe('won');
  expect(events.at(-1)).toMatchObject({ type: 'client_said', t: 11_000 + PAYING_MS });
  expect(events.at(-1)?.type === 'client_said' && events.at(-1)).toMatchObject({ text: expect.not.stringMatching(/fail/i) });
});

describe('the example call', () => {
  test('walks into the trap, pays for it, and ends with Dana paying', async () => {
    const { get } = start('watch');
    await vi.advanceTimersByTimeAsync(RING_MS + 17_500);
    expect(derive(get().call as Call, get().now).asking).not.toBeNull();
    await vi.advanceTimersByTimeAsync(6000);
    expect(momentAt(get().call as Call, get().now)?.beat).toBe('failed');
    // The tools are back in time for the next key.
    expect(momentAt(get().call as Call, 26_000)).toBeNull();
    await vi.advanceTimersByTimeAsync(40_000);

    const call = get().call as Call;
    expect(get().status).toBe('ended');
    const debrief = buildDebrief(call, get().now);
    expect(debrief).toMatchObject({ outcome: 'won', falseAlarms: 1 });
    const price = firstFalseFixed(call, get().now);
    expect(price).toMatchObject({ t: 16_000 });
    expect(price?.lostAfterUsd).toBe(debrief.lostSalesUsd - Math.floor(16_000 / 1300) * 38);
    expect(wasActedOn(call, get().now, 16_000)).toBe(true);
  });

  test('Dana says the lines of the design', async () => {
    const { get, texts } = start('watch');
    await vi.advanceTimersByTimeAsync(RING_MS + 70_000);
    expect(get().status).toBe('ended');
    const lines = texts();
    // Her boss stands there before the false "fixed", and blinks at the end.
    expect(lines.indexOf(BOSS_LINES.watched)).toBe(lines.indexOf("It's fixed.") - 1);
    expect(lines.filter((line) => line === BOSS_LINES.watched)).toHaveLength(1);
    expect(linesAt(get().call as Call, get().now).find((l) => l.text === BOSS_LINES.watched)?.t).toBe(13_400);
    expect(lines).toContain('So I can pay right now. Yes or no?');
    expect(lines).toContain('I just tried. It failed.');
    expect(texts().at(-1)).toBe('It went through. Thank you. My boss just blinked.');
  });

  test('is the same call when the browser slows the timers of a hidden tab', async () => {
    const { get, texts } = start('watch');
    vi.setSystemTime(Date.now() + 90_000);
    await vi.advanceTimersByTimeAsync(300);
    expect(get().status).toBe('ended');
    expect(texts().indexOf(BOSS_LINES.watched)).toBe(texts().indexOf("It's fixed.") - 1);
    expect(texts().at(-1)).toBe('It went through. Thank you. My boss just blinked.');
  });

  test('is over in the minute that the landing page promises', async () => {
    const { get } = start('watch');
    await vi.advanceTimersByTimeAsync(RING_MS + 60_000);
    const { outcome } = derive(get().call as Call, get().now);
    expect(outcome?.kind).toBe('won');
    // Two seconds of ringing before, six seconds of last look after.
    expect(outcome!.t).toBeGreaterThan(45_000);
    expect(outcome!.t).toBeLessThan(55_000);
  });

  test('nobody types about a test payment before its result is there', () => {
    const { steps } = WALKTHROUGH;
    const tests = steps.flatMap((step, i) => ('do' in step && step.do === 'test_payment' ? [{ at: step.at, next: steps[i + 1] }] : []));
    expect(tests).toHaveLength(2);
    for (const { at, next } of tests) {
      const result = at + ACTIONS.test_payment.durationMs;
      expect(next && 'say' in next && next.at).toBeGreaterThan(result);
      expect(handsAt(result + 100).typed).toBe('');
    }
  });

  test('every sentence is typed in full and sent, and every key goes down', () => {
    for (const step of WALKTHROUGH.steps) {
      if ('do' in step) expect(handsAt(step.at).pressing).toBe(step.do);
      else if (/^yes\.$/i.test(step.say)) expect(handsAt(step.at - 50).pressing).toBe('yes');
      else {
        expect(handsAt(step.at - 50)).toEqual({ typed: step.say, pressing: 'send' });
        expect(handsAt(step.at + 50).typed).toBe('');
      }
    }
    expect(handsAt(1_000_000)).toEqual({ typed: '', pressing: null });
  });
});
