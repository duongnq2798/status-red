/** Going back as the player sees it: the pause, and then the same call from that second on. */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { WALKTHROUGH, buildDebrief, derive, goBack } from '@/lib/engine';
import { BOSS_LINES, LINES } from '@/lib/engine/lines';
import type { Call } from '@/lib/engine/types';
import { linesAt, momentAt } from '@/lib/play/moment';
import { shelfView } from '@/lib/play/shelf';
import { RING_MS, createLocalCall, type GoneBack, type LocalState } from '@/lib/play/use-local-call';

beforeEach(() => void vi.useFakeTimers({ now: Date.UTC(2026, 11, 23, 10) }));
afterEach(() => void vi.useRealTimers());

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

function start(mode: 'type' | 'watch', from?: GoneBack) {
  let state = {} as LocalState;
  const local = createLocalCall(mode, (next) => (state = next), { cause: 'bad_release', from });
  local.start();
  const call = () => state.call as Call;
  return {
    local,
    get: () => state,
    call,
    state: () => derive(call(), state.now),
    texts: () => linesAt(call(), state.now).map((line) => line.text),
    flags: () => shelfView(call(), state.now).markers.map((marker) => marker.label),
  };
}

type Game = ReturnType<typeof start>;

async function sayAndWait({ local }: Game, words: string) {
  local.say(words);
  await wait(2000);
}

/** A rollback, "It's fixed." and "Yes.", Dana's payment fails, and the player hangs up. */
async function careless(from?: GoneBack) {
  const game = start('type', from);
  await wait(RING_MS + 100);
  if (!from) {
    await sayAndWait(game, 'I am rolling back the release.');
    game.local.act('roll_back');
    await wait(6000);
  }
  await sayAndWait(game, "It's fixed.");
  await sayAndWait(game, 'Yes.');
  await wait(5000);
  game.local.leave();
  return game;
}

/** From a finished rollback to the end. */
async function repairAndTell(game: Game) {
  game.local.act('test_payment');
  await wait(3500);
  await sayAndWait(game, 'I ran a test payment and it failed.');
  game.local.act('restart_worker');
  await wait(4500);
  game.local.act('test_payment');
  await wait(3500);
  await sayAndWait(game, 'You can pay now. I tested it.');
  await sayAndWait(game, 'Yes.');
  await wait(3000);
}

describe('going back in a typed call', () => {
  test('nothing counts in the pause, then the call is live from exactly that second', async () => {
    const old = await careless();
    const back = goBack(old.call())!;
    const then = derive(old.call(), back.t - 1);
    const game = start('type', back);

    expect(game.get()).toMatchObject({ status: 'connecting', now: back.t });
    game.local.act('restart_worker');
    await wait(RING_MS - 100);
    expect(game.get()).toMatchObject({ status: 'connecting', now: back.t });
    expect(game.call().events).toEqual(back.call.events);

    await wait(100);
    expect(game.get()).toMatchObject({ status: 'live', now: back.t, replying: false });
    expect(game.state()).toMatchObject({ trust: then.trust, asking: null, outcome: null, liveRelease: 'r41' });
    expect(game.state().failedPayments - then.failedPayments).toBeLessThanOrEqual(1);
    await wait(1300);
    expect(game.get().now).toBe(back.t + 1300);
    expect(game.state().failedPayments).toBe(derive(old.call(), back.t + 1300).failedPayments);
    game.local.dispose();
  });

  test('words said in the pause are said once, the moment the call is live', async () => {
    const back = goBack((await careless()).call())!;
    const game = start('type', back);
    await wait(500);
    game.local.say(' Payments are still failing. ');
    game.local.say('Payments are still failing.');
    await wait(RING_MS - 600);
    expect(game.get()).toMatchObject({ status: 'connecting', now: back.t });
    expect(game.call().events).toEqual(back.call.events);

    const said = () => game.call().events.filter((e) => e.type === 'player_said' && e.text === 'Payments are still failing.').map((e) => e.t);
    await wait(100);
    expect(game.get()).toMatchObject({ status: 'live', now: back.t, replying: true });
    expect(said()).toEqual([back.t]);
    await wait(5000);
    expect(said()).toEqual([back.t]);
    expect(LINES.toldNo).toContain(game.texts().at(-1));
    // The next sentence is taken as always.
    await sayAndWait(game, 'I am restarting the worker now.');
    expect(game.texts()).toHaveLength(7);
    game.local.dispose();
  });

  test('an opening that nobody finished is not said, in the pause or later', async () => {
    const back = goBack((await careless()).call())!;
    const game = start('type', back);
    game.local.say('Payments are ');
    expect(game.get().replying).toBe(false);
    await wait(RING_MS);
    game.local.say('I rolled back the release, ');
    await wait(1000);
    expect(game.call().events).toEqual(back.call.events);
    game.local.dispose();
  });

  test('words said in the pause are gone when the player hangs up in it', async () => {
    const back = goBack((await careless()).call())!;
    const game = start('type', back);
    game.local.say('Payments are still failing.');
    game.local.leave();
    await wait(RING_MS + 1000);
    expect(game.get()).toMatchObject({ status: 'ended', now: back.t, replying: false });
    expect(game.texts()).not.toContain('Payments are still failing.');
  });

  test('no flag, no line and no big moment is left of the sentence', async () => {
    const old = await careless();
    expect(old.flags().at(-1)).toMatch(/fixed/);
    const back = goBack(old.call())!;
    const game = start('type', back);
    expect(game.flags()).toEqual([expect.stringMatching(/^Rollback complete/)]);
    expect(game.texts()).toEqual(old.texts().slice(0, 3));
    for (let t = 0; t < 12_000; t += 500) {
      await wait(500);
      expect(momentAt(game.call(), game.get().now)).toBeNull();
    }
    expect(game.flags()).toEqual([expect.stringMatching(/^Rollback complete/)]);
    expect(game.texts()).toHaveLength(3);
    game.local.dispose();
  });

  test('the truth wins this time, and the debrief remembers the first', async () => {
    const old = await careless();
    const { trust } = old.state();
    const game = start('type', goBack(old.call())!);
    await wait(RING_MS);
    await repairAndTell(game);
    expect(game.get().status).toBe('ended');
    const debrief = buildDebrief(game.call(), game.get().now);
    expect(debrief).toMatchObject({ outcome: 'won', falseAlarms: 0, firstTime: { outcome: 'left', trust } });
    expect(goBack(game.call())).toBeNull();
  });

  test('the same mistake again can be taken back again', async () => {
    const back = goBack((await careless()).call())!;
    const again = goBack((await careless(back)).call())!;
    expect(again.t).toBeGreaterThanOrEqual(back.t);
    expect(again.t - back.t).toBeLessThan(200);
    expect(again.call.firstTime).toEqual(back.call.firstTime);
    const game = start('type', again);
    await wait(RING_MS);
    expect(game.flags()).toEqual([expect.stringMatching(/^Rollback complete/)]);
    game.local.dispose();
  });

  test('hanging up in the pause ends the call at that second', async () => {
    const back = goBack((await careless()).call())!;
    const game = start('type', back);
    await wait(500);
    game.local.leave();
    expect(game.get()).toMatchObject({ status: 'ended', now: back.t });
  });

  test("Dana's silence begins again with the call, not with what was said before", async () => {
    const back = goBack((await careless()).call())!;
    const game = start('type', back);
    await wait(RING_MS);
    // Repaired, so that her boss has nothing to say.
    game.local.act('restart_worker');
    await wait(4000 + 24_000);
    expect(game.texts()).toHaveLength(3);
    await wait(1100);
    expect(game.texts()).toHaveLength(4);
    expect(LINES.stillHere).toContain(game.texts()[3]);
    game.local.dispose();
  });
});

test('after the watched call the player takes over where the computer said "It\'s fixed."', async () => {
  const watched = start('watch');
  await wait(RING_MS + 60_000);
  const back = goBack(watched.call())!;
  const said = WALKTHROUGH.steps.find((step) => 'say' in step && step.say === "It's fixed.");
  expect(back.t).toBe(said?.at);

  const game = start('type', back);
  await wait(RING_MS + 10_000);
  // The computer has let go: nothing more is said or pressed.
  expect(game.call().events).toEqual(back.call.events);
  await repairAndTell(game);
  expect(buildDebrief(game.call(), game.get().now)).toMatchObject({ outcome: 'won', falseAlarms: 0, firstTime: { outcome: 'won' } });
});

test('whoever is typing is not silent', async () => {
  const game = start('type');
  await wait(RING_MS + 20_000);
  game.local.typing();
  await wait(2300);
  expect(game.texts()).toHaveLength(1);
  await wait(300);
  expect(game.texts()).toEqual([expect.any(String), BOSS_LINES.notBlinking]);
  game.local.dispose();
});
