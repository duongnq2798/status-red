/** Going back on hand-written calls. Random calls: `playRandomCall` in attack.test.ts. */
import { describe, expect, it } from 'vitest';
import { WALKTHROUGH, append, buildDebrief, derive, goBack, leave, startAction } from '@/lib/engine';
import type { Call } from '@/lib/engine';
import { takeTurn } from '@/lib/turn';
import { play } from './helpers';

const typed = (): Call => ({ ...play('bad_release').call, mode: 'type' });
const act = (call: Call, action: 'view_logs' | 'roll_back' | 'restart_worker' | 'test_payment', t: number) =>
  append(call, [startAction(call, action, t)!]);
const say = async (call: Call, t: number, text: string, turnId: string) =>
  append(call, await takeTurn(call, text, turnId, () => t));

/** Logs, rollback, "It's fixed." at 9 s, "Yes.", and the player gives up at 20 s. */
async function careless() {
  let call = act(typed(), 'view_logs', 1000);
  call = await say(call, 1500, 'I am checking the logs now.', 'turn-1');
  call = act(call, 'roll_back', 3000);
  call = await say(call, 9000, "It's fixed.", 'turn-2');
  call = await say(call, 11_000, 'Yes.', 'turn-3');
  return append(call, [leave(call, 20_000)!]);
}

describe('going back', () => {
  it('to the second before the first false "fixed", with everything before it as it was', async () => {
    const old = await careless();
    const back = goBack(old)!;
    expect(back.t).toBe(9000);
    expect(back.call.events.every((e) => e.t < 9000)).toBe(true);
    const [then, now] = [derive(old, 8999), derive(back.call, 9000)];
    expect(now).toMatchObject({ trust: 4, asking: null, outcome: null, liveRelease: 'r41', failedPayments: then.failedPayments });
    expect(now.runs).toEqual(then.runs);
    expect(now.claims.map((c) => [c.t, c.claim, c.verdict])).toEqual(then.claims.map((c) => [c.t, c.claim, c.verdict]));
    expect(derive(old, 60_000).outcome?.kind, 'the old call is left alone').toBe('left');
  });

  it('the new call goes on with the same turn names, to a win, and says how it ended the first time', async () => {
    const back = goBack(await careless())!;
    let call = await say(back.call, 9500, 'I will run a test payment.', 'turn-1');
    call = act(call, 'test_payment', 10_000);
    call = await say(call, 13_000, 'I ran a test payment and it failed.', 'turn-2');
    call = act(call, 'restart_worker', 14_000);
    call = act(call, 'test_payment', 18_000);
    call = await say(call, 21_000, 'You can pay now.', 'turn-3');
    call = await say(call, 23_000, 'Yes.', 'turn-4');
    const ids = call.events.flatMap((e) => (e.type === 'player_said' ? [e.turnId] : []));
    expect(new Set(ids).size).toBe(5);
    expect(buildDebrief(call, 23_000)).toMatchObject({
      outcome: 'won',
      falseAlarms: 0,
      firstTime: { outcome: 'left', trust: 2 },
    });
    // What was said before going back is praised last, if at all.
    expect(buildDebrief(call, 23_000).entries.map((e) => e.youSaid)).toEqual(['You can pay now', 'I will run a test payment']);
  });

  it('a tool that was running then is still running, and ends on time', async () => {
    let call = act(typed(), 'roll_back', 1000);
    call = await say(call, 3000, "It's fixed.", 'turn-1');
    call = await say(call, 4000, 'Yes.', 'turn-2');
    const back = goBack(append(call, [leave(call, 9000)!]))!;
    expect(derive(back.call, back.t).running).toMatchObject({ action: 'roll_back', endsAt: 6000 });
    expect(derive(back.call, 6000)).toMatchObject({ running: null, liveRelease: 'r41' });
  });

  it('works again and again, and always tells of the very first ending', async () => {
    let call = await careless();
    const names = new Set<string>();
    for (let i = 0; i < 4; i++) {
      const back = goBack(call)!;
      expect(back.t).toBe(9000);
      expect(back.call.firstTime).toEqual({ outcome: 'left', trust: 2 });
      expect(back.call.events).toHaveLength(5);
      names.add(back.call.events.flatMap((e) => (e.type === 'player_said' ? [e.turnId] : []))[0]!);
      call = await say(back.call, 9000, "It's fixed.", 'turn-1');
      call = await say(call, 10_000, 'Yes.', 'turn-2');
      call = append(call, [leave(call, 12_000 + i)!]);
      expect(buildDebrief(call, 12_000 + i).falseAlarms).toBe(1);
    }
    expect(names.size).toBe(4);
  });

  it('after the watched call the player takes over at "It\'s fixed."', async () => {
    let call: Call = { ...play(WALKTHROUGH.cause).call, id: 'watch-127', mode: 'watch' };
    for (const [i, step] of WALKTHROUGH.steps.entries()) {
      call = 'do' in step ? act(call, step.do, step.at) : await say(call, step.at, step.say, `step-${i}`);
    }
    const back = goBack(call)!;
    expect(back).toMatchObject({ t: 16_000, call: { mode: 'type', cause: WALKTHROUGH.cause, firstTime: { outcome: 'won' } } });
    expect(derive(back.call, back.t)).toMatchObject({ trust: 5, running: null, liveRelease: 'r41', healthy: false });
  });

  it('is not offered after a voice call, or when no false "fixed" cost anything', async () => {
    const call = await careless();
    expect(goBack({ ...call, mode: 'talk' })).toBeNull();
    let honest = await say(typed(), 1000, "It's fixed.", 'turn-1');
    honest = await say(honest, 2000, 'No, sorry.', 'turn-2');
    expect(goBack(append(honest, [leave(honest, 3000)!]))).toBeNull();
  });
});
