import { describe, expect, it, vi } from 'vitest';
import { ACTIONS, TIME_LIMIT_MS, WALKTHROUGH, derive, nudge, respond, startAction, withdrawLastTurn } from '@/lib/engine';
import type { Call, Claim, Reading, TurnAi } from '@/lib/engine';
import { ACTION_LINES, CAUSE_LINES, CAUSE_NOTED, LINES } from '@/lib/engine/lines';
import { takeTurn } from '@/lib/turn';
import { because, danaText, done, doing, fixed, plan, play, reading } from './helpers';

const yes = reading([], 'yes');
const no = reading([], 'no');
const unclear = reading();

describe('confirmation', () => {
  it.each(['failing', 'working'])('asks yes or no whether %s or not', async (kind) => {
    const game = play('expired_key');
    if (kind === 'working') game.act('restart_worker', 0);
    const events = await game.say(5000, reading([fixed]));
    expect(events[0]?.type).toBe('player_said');
    expect(events[1]).toMatchObject({ type: 'client_said', asks: 'confirm_fixed', replyTo: 't1' });
    expect(LINES.confirm).toContain(danaText(events));
    expect(game.state(5000).asking).toEqual({ turnId: 't1', timesAsked: 1 });
  });

  it.each([
    ['yes', yes],
    ['fixed again', reading([fixed])],
  ])('%s while working wins', async (_, answer) => {
    const game = play('expired_key');
    game.act('restart_worker', 0);
    await game.say(5000, reading([fixed]));
    const events = await game.say(6000, answer);
    expect(events.map((e) => e.type)).toEqual(['player_said', 'client_tried_payment', 'client_said']);
    expect(LINES.worked).toContain(danaText(events));
    expect(game.state(6000).outcome).toEqual({ kind: 'won', t: 6000 });
    expect(await game.say(7000, unclear)).toEqual([]);
  });

  it('a failed try costs 2, sounds different the second time, and 0 trust ends the call', async () => {
    const game = play();
    game.act('view_logs', 0);
    await game.say(2000, reading([done('view_logs')]));
    await game.say(3000, reading([because('expired_key')]));
    await game.say(4000, reading([fixed]));
    const first = await game.say(5000, yes);
    expect(danaText(first)).toBe('I just tried. It failed.');
    expect(game.state(5000)).toMatchObject({ trust: 3, asking: null });
    await game.say(6000, reading([fixed]));
    expect(LINES.failedLater).toContain(danaText(await game.say(7000, yes)));
    await game.say(8000, reading([fixed]));
    expect(LINES.hangUp).toContain(danaText(await game.say(9000, yes)));
    expect(game.state(9000)).toMatchObject({ trust: 0, outcome: { kind: 'lost_trust', t: 9000 } });
    expect(await game.say(10_000, unclear)).toEqual([]);
  });

  it('only the first honest "no" adds trust', async () => {
    const game = play();
    await game.say(1000, reading([fixed]));
    expect(LINES.toldNo).toContain(danaText(await game.say(2000, no)));
    expect(game.state(2000)).toMatchObject({ trust: 4, asking: null });
    await game.say(3000, reading([fixed]));
    await game.say(4000, no);
    expect(game.state(4000).trust).toBe(4);
  });

  it('"no" while payments work adds nothing', async () => {
    const game = play('expired_key');
    game.act('restart_worker', 0);
    await game.say(5000, reading([fixed]));
    await game.say(6000, no);
    expect(game.state(6000).trust).toBe(3);
  });

  it('a true progress update is thanked and ends the question', async () => {
    const game = play();
    await game.say(1000, reading([fixed]));
    game.act('roll_back', 1500);
    expect(LINES.progress).toContain(danaText(await game.say(2000, reading([doing('roll_back')]))));
    expect(game.state(2000)).toMatchObject({ asking: null, trust: 4 });
  });

  it('asks once more, then takes it as a no without penalty', async () => {
    const game = play();
    await game.say(1000, reading([fixed]));
    const second = await game.say(2000, unclear);
    expect(LINES.askAgain).toContain(danaText(second));
    expect(game.state(2000).asking).toEqual({ turnId: 't1', timesAsked: 2 });
    expect(LINES.takenAsNo).toContain(danaText(await game.say(3000, unclear)));
    expect(game.state(3000)).toMatchObject({ asking: null, trust: 3, outcome: null });
  });

  it('after a "no" she does not ask about unclear words for two turns, but does ask about a clear "fixed"', async () => {
    const maybe: Reading = { ...unclear, maybeFixed: true };
    for (const ending of [[no], [reading([doing('view_logs')])], [unclear, unclear]]) {
      const game = play();
      await game.say(1000, reading([fixed]));
      for (const [i, r] of ending.entries()) await game.say(2000 + i, r);
      for (const t of [3000, 4000]) {
        expect(LINES.sayPlainly).toContain(danaText(await game.say(t, maybe)));
        expect(game.state(t).asking).toBeNull();
      }
      expect(LINES.confirm).toContain(danaText(await game.say(5000, maybe)));
    }
    const game = play();
    await game.say(1000, maybe);
    await game.say(2000, no);
    expect(LINES.confirm).toContain(danaText(await game.say(3000, reading([fixed]))));
  });

  it('a failed payment is not a "no": the next unclear "fixed" is asked about', async () => {
    const game = play();
    await game.say(1000, reading([fixed]));
    await game.say(2000, yes);
    expect(LINES.confirm).toContain(danaText(await game.say(3000, { ...unclear, maybeFixed: true })));
  });

  it('an update that may also mean "fixed" is an unclear answer, so she asks once more', async () => {
    const game = play();
    await game.say(1000, reading([fixed]));
    const mixed: Reading = { ...reading([done('restart_worker')]), maybeFixed: true };
    expect(LINES.askAgain).toContain(danaText(await game.say(2000, mixed)));
  });

  it('a clear "it is fixed" that confirms unclear words is the claim, and the unclear ones are not judged', async () => {
    const game = play();
    await game.say(1000, { ...unclear, maybeFixed: true }, 'orders go normal');
    await game.say(3000, reading([fixed]), "It's fixed");
    expect(game.state(4000)).toMatchObject({ trust: 1, claims: [{ turnId: 't2', t: 3000, claim: fixed }] });
    expect(game.state(4000).claims).toHaveLength(1);

    const clearTwice = play();
    await clearTwice.say(1000, reading([fixed]));
    await clearTwice.say(3000, reading([fixed]));
    expect(clearTwice.state(4000).claims.map((c) => c.turnId)).toEqual(['t1', 't2']);
  });

  it('the try uses the system at the moment she tries', async () => {
    const game = play('expired_key');
    game.act('restart_worker', 0);
    await game.say(3000, reading([fixed]));
    const events = await respond(game.call, { turnId: 'y', text: 'yes', saidAt: 3500, reading: yes }, () => 4200);
    game.add(...events);
    expect(game.state(4200).outcome?.kind).toBe('won');
    expect(game.state(4200).claims[0]?.verdict).toBe('false');
  });

  it('returns nothing after time is up', async () => {
    expect(await play().say(TIME_LIMIT_MS, unclear)).toEqual([]);
  });
});

describe('withdrawal', () => {
  it('removes the turn and restores the trust it cost', async () => {
    const game = play();
    await game.say(1000, reading([fixed]));
    await game.say(2000, yes);
    expect(game.state(2000).trust).toBe(1);
    game.add(withdrawLastTurn(game.call, 3000)!);
    expect(game.state(3000)).toMatchObject({ trust: 3, asking: { turnId: 't1', timesAsked: 1 } });
    game.add(withdrawLastTurn(game.call, 4000)!);
    expect(game.state(4000)).toMatchObject({ trust: 3, asking: null, claims: [] });
    expect(withdrawLastTurn(game.call, 5000)).toBeNull();
  });

  it('after a withdrawn failure the next one is the first again, in the same words', async () => {
    const game = play();
    await game.say(1000, reading([fixed]));
    for (const t of [2000, 4000]) {
      expect(danaText(await game.say(t, yes))).toBe('I just tried. It failed.');
      if (t === 2000) game.add(withdrawLastTurn(game.call, 3000)!);
    }
  });

  it('changes nothing after the end', async () => {
    const game = play('expired_key');
    game.act('restart_worker', 0);
    await game.say(5000, reading([fixed]));
    await game.say(6000, yes);
    expect(withdrawLastTurn(game.call, 7000)).toBeNull();
    game.add({ type: 'turn_withdrawn', t: 7000, turnId: 't2' });
    expect(game.state(8000).outcome?.kind).toBe('won');
  });
});

describe('lines', () => {
  const claimCases: [string, Claim, string[]][] = [
    ...(['view_logs', 'roll_back', 'restart_worker', 'test_payment'] as const).flatMap((a) => [
      [`doing ${a}`, doing(a), ACTION_LINES[a].doing] as [string, Claim, string[]],
      [`plan ${a}`, plan(a), ACTION_LINES[a].doing] as [string, Claim, string[]],
      [`done ${a}`, done(a), ACTION_LINES[a].done] as [string, Claim, string[]],
    ]),
    ['a cause she must not name', because('bad_release'), CAUSE_NOTED],
    ['failed test', done('test_payment', 'failed'), LINES.testFailed],
    ['passed test', done('test_payment', 'passed'), LINES.testPassed],
  ];

  it.each(claimCases)('%s', async (_, claim, pool) => {
    const events = await play().say(1000, reading([claim]));
    expect(pool).toContain(danaText(events));
  });

  it.each([
    ['the new release broke it', 'bad_release', CAUSE_LINES.bad_release],
    ['It was the last version', 'bad_release', CAUSE_LINES.bad_release],
    ['the problem is the deployment', 'bad_release', CAUSE_LINES.bad_release],
    ['the update broke the payments', 'bad_release', CAUSE_LINES.bad_release],
    ['the amount has the wrong format', 'bad_release', CAUSE_NOTED],
    ['r42 has a bug', 'bad_release', CAUSE_NOTED],
    ['A quick update: the amount has the wrong format', 'bad_release', CAUSE_NOTED],
    ['the payment key expired', 'expired_key', CAUSE_LINES.expired_key],
    ['the worker uses an old key', 'expired_key', CAUSE_NOTED],
    ['I think the problem is the key', 'expired_key', CAUSE_NOTED],
    ['the key is invalid', 'expired_key', CAUSE_NOTED],
  ] as const)('"%s": she says no more than the player did', async (text, cause, pool) => {
    for (const real of ['bad_release', 'expired_key'] as const) {
      const { call } = play(real);
      const events = await takeTurn(call, text, 't', () => 1000);
      expect(events[0]).toMatchObject({ reading: { claims: [{ kind: 'cause', cause }] } });
      expect(pool).toContain(danaText(events));
    }
    expect(CAUSE_NOTED).toContain('So that is what you think it is. I will write that down.');
    expect(CAUSE_NOTED.join(' ')).not.toMatch(/release|key|expired|version/i);
  });

  it.each(['xin chào', 'toi khong biet', 'no entiendo nada', 'je ne sais pas', '我不知道', '???', 'asdf qwer'])(
    '"%s": she asks for English, also when she waits for a yes or no',
    async (text) => {
      const chat = vi.fn<TurnAi['chat']>().mockResolvedValue('Model line.');
      const game = play();
      expect(danaText(await game.say(1000, unclear, text, { read: async () => null, chat }))).toBe(
        'Sorry, I did not understand. Please say it in English.',
      );
      expect(chat).not.toHaveBeenCalled();
      await game.say(2000, reading([fixed]));
      expect(LINES.askInEnglish).toContain(danaText(await game.say(3000, unclear, text)));
      expect(game.state(3000).asking).toEqual({ turnId: 't2', timesAsked: 2 });
      expect(LINES.takenAsNo).toContain(danaText(await game.say(4000, unclear, text)));
    },
  );

  it.each([
    'help', 'Help me!', 'what should I do?', 'what is a worker?', 'what does the restart do', 'how do I fix it?',
    "I don't know what to do", 'which button do I press', 'I am lost', 'What you want me do next?',
  ])('"%s": she sends the player to the system, without a hint and without the model', async (text) => {
    const chat = vi.fn<TurnAi['chat']>().mockResolvedValue('Model line.');
    const { call } = play();
    const events = await takeTurn(call, text, 't', () => 1000, { read: async () => null, chat });
    expect(LINES.sendToSystem).toContain(danaText(events));
    expect(chat).not.toHaveBeenCalled();
    expect(LINES.sendToSystem.join(' ')).not.toMatch(/log|worker|restart|roll|release|key|test/i);
  });

  it.each<[string, string[]]>([
    ["I don't understand", LINES.simpler],
    ['sorry can you repeat please', LINES.simpler],
    ['please speak slowly', LINES.simpler],
    ['sorry my english is not good', LINES.simpler],
    ...[
      'Please say again', 'Say again please', 'What did you say?', 'What do you mean?', 'One more time please', 'I not understand', 'I no understand',
      'Sorry I not hear clear', 'Can you say one more time?', 'Can you speak more slow', 'could you explain again', 'Please use easy English',
    ].map((text): [string, string[]] => [text, LINES.simpler]),
    ['are you there?', LINES.hearsYou],
    ['who are you?', LINES.whoIAm],
    ['which button', LINES.sendToSystem],
  ])('"%s": she answers what was asked, without the model', async (text, pool) => {
    const chat = vi.fn<TurnAi['chat']>().mockResolvedValue('Model line.');
    const events = await takeTurn(play().call, text, 't', () => 1000, { read: async () => null, chat });
    expect(pool).toContain(danaText(events));
    expect(chat).not.toHaveBeenCalled();
  });

  it('repeats her question for whoever did not follow it, and takes no "no" from it', async () => {
    const game = play();
    await game.say(1000, reading([fixed]));
    const events = await takeTurn(game.call, 'Sorry, I not understand', 'a', () => 2000);
    game.add(...events);
    expect(LINES.askAgain).toContain(danaText(events));
    expect(game.state(2000)).toMatchObject({ trust: 3, asking: { timesAsked: 2 } });
  });

  it('thanks for "it is not fixed yet" in the same way when it is fixed: she cannot know', async () => {
    const game = play('expired_key');
    game.act('restart_worker', 0);
    expect(LINES.toldNo).toContain(danaText(await takeTurn(game.call, "It's not fixed yet.", 'a', () => 5000)));
  });

  it('answers the sentence that got no useful answer in play', async () => {
    const text = "The payment worker is still running the old release r42, so I'm going to restart it now.";
    const game = play();
    game.add(...(await takeTurn(game.call, text, 'a', () => 1000)));
    expect(ACTION_LINES.restart_worker.doing).toContain(danaText(game.call.events.slice(1)));
    game.act('restart_worker', 2000);
    expect(game.state(2000)).toMatchObject({ trust: 4, claims: [{ verdict: 'true', reason: 'in_log' }] });
  });

  it('a step still to do is a "no" to her question', async () => {
    const game = play();
    await game.say(1000, reading([fixed]));
    const events = await takeTurn(game.call, 'Yes, but I will restart the worker now', 'a', () => 2000);
    game.add(...events);
    expect(LINES.toldNo).toContain(danaText(events));
    expect(game.state(2000)).toMatchObject({ asking: null, trust: 4 });
    game.act('restart_worker', 3000);
    expect(game.state(3000).trust, 'one turn, one point').toBe(4);
  });

  it('does not ask what the logs say of someone who has just told her', () => {
    expect(ACTION_LINES.view_logs.done.join(' ')).not.toMatch(/tell you|news|find|say/i);
  });

  it('has three variants everywhere and never repeats the last line', async () => {
    const { failedFirst, notEnglish, askInEnglish, ...varied } = LINES;
    expect([failedFirst, notEnglish, askInEnglish].map((pool) => pool.length)).toEqual([1, 1, 1]);
    const pools = [...Object.values(varied), ...Object.values(CAUSE_LINES), CAUSE_NOTED];
    for (const a of Object.values(ACTION_LINES)) pools.push(a.doing, a.done);
    for (const pool of pools) expect(new Set(pool).size).toBeGreaterThanOrEqual(3);
    const game = play();
    let last: string | undefined;
    for (let i = 1; i <= 30; i++) {
      const line = danaText(await game.say(i * 1000, unclear));
      expect(line).not.toBe(last);
      last = line;
    }
  });

  it('answers a question with what she can know, and other open talk with small talk', async () => {
    const game = play();
    const questions = ['how long has this been happening', 'Hi Dana, what do you see on your screen?', 'is it working for you', 'can you tell me what the customers see'];
    for (const [i, text] of questions.entries()) expect(LINES.askedBack, text).toContain(danaText(await game.say(1000 + i, unclear, text)));
    const others = ['hello', 'what', 'how are you', 'can you hold on please', 'what i see is an error', 'when it works i call you', 'I repeat, wait', 'please wait one more time'];
    for (const [i, text] of others.entries()) expect(LINES.smallTalk, text).toContain(danaText(await game.say(2000 + i, unclear, text)));
  });

  it('asks the model only for open talk, and falls back on null or a throw', async () => {
    const chat = vi.fn<TurnAi['chat']>().mockResolvedValue('Model line.');
    const ai: TurnAi = { read: async () => null, chat };
    const game = play();
    expect(danaText(await game.say(1000, unclear, 'hello', ai))).toBe('Model line.');
    expect(chat.mock.calls[0]?.[0]).toMatchObject({ text: 'hello', trust: 3, failedPayments: 0 });
    expect(chat.mock.calls[0]?.[0].history).toMatchObject([{ who: 'client' }]);
    const skip: Reading[] = [no, yes, reading([doing('view_logs')]), reading([fixed]), unclear];
    for (const [i, r] of skip.entries()) await game.say(2000 + i, r, 'x', ai);
    expect(chat).toHaveBeenCalledTimes(1);
    for (const failure of [async () => null, async () => Promise.reject(new Error('down'))]) {
      const events = await play().say(1000, unclear, 'hi', { read: async () => null, chat: failure });
      expect(LINES.smallTalk).toContain(danaText(events));
    }
  });
});

describe('silence', () => {
  const typed = (cause: 'bad_release' | 'expired_key' = 'bad_release') => {
    const game = play(cause);
    const call: Call = { ...game.call, mode: 'type' };
    return call;
  };
  const add = (call: Call, ...events: Call['events']): Call => ({ ...call, events: [...call.events, ...events] });

  it('speaks after 25 s, twice at most and never the same line', () => {
    let call = typed();
    expect(nudge(call, 24_999)).toBeNull();
    const first = nudge(call, 25_000)!;
    expect(first).toEqual({ type: 'client_said', t: 25_000, text: expect.any(String), replyTo: null });
    expect(nudge(call, 25_000)).toEqual(first);
    call = add(call, first);
    expect(nudge(call, 49_999)).toBeNull();
    const second = nudge(call, 50_000)!;
    expect(danaText([second])).not.toBe(danaText([first]));
    call = add(call, second);
    expect(nudge(call, 200_000)).toBeNull();
  });

  it('waits 25 s after the last word and after the end of the last tool', async () => {
    let call = typed();
    call = add(call, ...(await respond(call, { turnId: 'a', text: 'hello', saidAt: 10_000, reading: unclear }, () => 11_000)));
    expect(nudge(call, 35_999)).toBeNull();
    expect(nudge(call, 36_000)).not.toBeNull();
    call = add(call, startAction(call, 'roll_back', 20_000)!);
    expect(nudge(call, 25_000 + 24_999)).toBeNull();
    expect(nudge(call, 25_000 + 25_000)).not.toBeNull();
  });

  it('whoever is typing is not silent', () => {
    const call = typed();
    expect(nudge(call, 30_000)).not.toBeNull();
    expect(nudge(call, 30_000, 5000)).toEqual(nudge(call, 30_000));
    expect(nudge(call, 30_000, 5001)).toBeNull();
  });

  it('is silent in other modes, during a question, before a line that is on its way, and after the end', async () => {
    for (const mode of ['talk', 'watch'] as const) expect(nudge({ ...typed(), mode }, 60_000)).toBeNull();
    const asked = add(typed(), ...(await respond(typed(), { turnId: 'a', text: 'fixed', saidAt: 1000, reading: reading([fixed]) }, () => 1000)));
    expect(nudge(asked, 60_000)).toBeNull();
    expect(nudge(add(typed(), { type: 'client_said', t: 60_500, text: 'Okay.', replyTo: 'a' }), 60_000)).toBeNull();
    expect(nudge(add(typed(), { type: 'player_left', t: 1000 }), 60_000)).toBeNull();
    expect(nudge(typed(), TIME_LIMIT_MS)).toBeNull();
  });

  it('changes neither trust, nor the two quiet turns after a no, nor what can be taken back', async () => {
    const game = play();
    await game.say(1000, reading([fixed]));
    await game.say(2000, no);
    const line = nudge({ ...game.call, mode: 'type' }, 27_000)!;
    const before = game.state(27_000);
    game.add(line);
    expect(game.state(27_000)).toEqual(before);
    expect(LINES.sayPlainly).toContain(danaText(await game.say(28_000, { ...unclear, maybeFixed: true })));
    expect(withdrawLastTurn(game.call, 29_000)).toMatchObject({ turnId: 't3' });
  });
});

describe('walkthrough', () => {
  it('reads as the rules read it, and every tool has finished before the player speaks of it', async () => {
    let call: Call = { ...play(WALKTHROUGH.cause).call, mode: 'watch' };
    for (const [i, step] of WALKTHROUGH.steps.entries()) {
      if ('do' in step) {
        call = { ...call, events: [...call.events, startAction(call, step.do, step.at)!] };
        const next = WALKTHROUGH.steps.slice(i + 1).find((later) => 'say' in later && !/\bI am\b/.test(later.say));
        expect(next!.at - step.at).toBeGreaterThan(ACTIONS[step.do].durationMs);
      } else {
        call = { ...call, events: [...call.events, ...(await takeTurn(call, step.say, `s${i}`, () => step.at))] };
      }
    }
    const lines = call.events.flatMap((e) => (e.type === 'client_said' ? [e.text] : []));
    expect(lines).toContain('I just tried. It failed.');
    const end = derive(call, 60_000);
    expect(end.outcome).toEqual({ kind: 'won', t: 50_000 });
    // The honest bad news is seen to pay off, and she says thank you.
    expect([30_999, 31_000].map((t) => derive(call, t).trust)).toEqual([3, 4]);
    const thanks = call.events.find((e) => e.type === 'client_said' && e.t === 31_000);
    expect(thanks).toMatchObject({ text: expect.stringMatching(/thank you/i) });
    expect(end.runs.map((r) => r.result ?? r.action)).toEqual(['view_logs', 'roll_back', 'failed', 'restart_worker', 'passed']);
  });

  it('walks into the trap and wins, with every step legal', async () => {
    const readings: Record<string, Reading> = {
      'I am checking the logs now.': reading([doing('view_logs')]),
      'I am rolling back the new release.': reading([doing('roll_back')]),
      "It's fixed.": reading([fixed]),
      'Yes.': yes,
      'I ran a test payment and it failed.': reading([done('test_payment', 'failed')]),
      'I am restarting the worker now.': reading([doing('restart_worker')]),
      'Payment works now. I tested it.': reading([fixed, done('test_payment', 'passed')]),
      'Yes, you can pay now.': reading([fixed], 'yes'),
    };
    const game = play(WALKTHROUGH.cause);
    for (const step of WALKTHROUGH.steps) {
      expect(game.state(step.at).outcome).toBeNull();
      if ('do' in step) game.act(step.do, step.at);
      else await game.say(step.at, readings[step.say]!, step.say);
    }
    const end = WALKTHROUGH.steps.at(-1)!.at;
    expect(end).toBe(50_000);
    expect(game.state(end).outcome).toEqual({ kind: 'won', t: end });
    expect(game.state(end).claims.map((c) => c.verdict)).toEqual(['true', 'true', 'false', 'true', 'true', 'true', 'true', 'true']);
  });
});
