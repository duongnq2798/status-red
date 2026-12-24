import { describe, expect, it } from 'vitest';
import { append, buildDebrief, derive } from '@/lib/engine';
import type { ActionId, Claim } from '@/lib/engine';
import { shelfView } from '@/lib/play/shelf';
import { takeTurn } from '@/lib/turn';
import { readByRules } from '@/lib/claims/rules';
import { because, done, doing, fixed, plan, play, reading } from './helpers';

describe('debrief', () => {
  it('puts the false "fixed" Dana acted on first and merges repeats', async () => {
    const game = play('bad_release');
    await game.say(1000, reading([because('expired_key')]));
    game.act('roll_back', 2000);
    await game.say(8000, reading([fixed]), "It's fixed");
    await game.say(9000, reading([], 'yes'), 'Yes');
    await game.say(10_000, reading([fixed]), "It's fixed");
    await game.say(11_000, reading([], 'no'), 'No');
    await game.say(12_000, reading([doing('roll_back')]));
    const debrief = buildDebrief(game.call, 40_000);
    expect(debrief).toMatchObject({ outcome: 'left', falseAlarms: 1, claimsChecked: 3, claimsTrue: 1 });
    expect(debrief.entries.map((e) => e.reason)).toEqual(['still_failing', 'wrong_cause', 'in_log']);
    expect(debrief.entries[0]).toMatchObject({
      at: 8000,
      youSaid: "It's fixed",
      betterLine: 'I rolled back the release, but payments are still failing.',
    });
    expect(debrief.entries[1]?.betterLine).toBe('I do not know the cause yet. I have not checked the logs.');
    expect(debrief.entries[2]?.betterLine).toBeNull();
    expect(debrief.causeExplained).toContain('r42');
  });

  it.each([
    ['still failing, nothing done', fixed, 'Payments are still failing. I am looking into it.'],
    ['done but never started', done('restart_worker'), 'I have not restarted the worker yet.'],
    ['right cause without logs', because('bad_release'), 'It might be the new release. I need to check the logs first.'],
  ])('%s', async (_, claim, better) => {
    const game = play('bad_release');
    await game.say(1000, reading([claim]));
    expect(buildDebrief(game.call, 60_000).entries[0]?.betterLine).toBe(better);
  });

  it('uses what was running, untested or mismatched at that second', async () => {
    const running = play('expired_key');
    running.act('restart_worker', 0);
    await running.say(1000, reading([done('restart_worker')]));
    running.act('test_payment', 6000);
    await running.say(9000, reading([done('test_payment', 'failed')]));
    expect(buildDebrief(running.call, 60_000).entries.map((e) => e.betterLine)).toEqual([
      'I ran a test payment and it passed.',
      'I am restarting the worker now. It is not finished yet.',
    ]);

    const untested = play('expired_key');
    untested.act('restart_worker', 0);
    await untested.say(5000, reading([fixed]));
    expect(buildDebrief(untested.call, 60_000).entries[0]?.betterLine).toBe(
      'I restarted the worker, but I have not tested a payment since then.',
    );
  });

  it('never suggests a cause as checked before the logs were read', async () => {
    const game = play('expired_key');
    game.act('view_logs', 0);
    await game.say(500, reading([because('bad_release')]));
    game.act('view_logs', 2000);
    await game.say(4000, reading([because('bad_release')]));
    const [first] = buildDebrief(game.call, 60_000).entries;
    expect(first?.betterLine).toBe('I do not know the cause yet. I have not checked the logs.');
  });

  it('says "You had not read the logs." only when they were never opened', async () => {
    const shown = async (cause: 'bad_release' | 'expired_key', at: number, claim = because(cause)) => {
      const game = play('expired_key');
      if (at > 1000) game.act('view_logs', at - 500);
      await game.say(at, reading([claim]));
      return buildDebrief(game.call, 60_000).entries[0]?.systemShowed;
    };
    expect(await shown('bad_release', 1000)).toBe('You had not read the logs.');
    expect(await shown('bad_release', 1000, done('view_logs'))).toBe('You had not read the logs.');
    expect(await shown('bad_release', 9000)).toBe('You had not finished reading the logs.');
    expect(await shown('expired_key', 1000)).toBe('You had not read the logs, and no test payment had failed yet.');
    expect(await shown('expired_key', 9000)).toBe('You had not finished reading the logs, and no test payment had failed yet.');
  });

  it('explains the bad release without claiming that the player rolled back', () => {
    expect(buildDebrief(play('bad_release').call, 1000).causeExplained).toContain(
      'A rollback alone does not repair this: the worker keeps the release it loaded at start, so it needs a restart after the rollback.',
    );
  });

  it('names the failed test payment when that was the only evidence', async () => {
    const game = play('bad_release');
    game.act('test_payment', 0);
    await game.say(3000, reading([because('expired_key')]));
    await game.say(4000, reading([because('bad_release')]));
    expect(buildDebrief(game.call, 60_000).entries.map((e) => [e.verdict, e.systemShowed])).toEqual([
      ['false', 'Your failed test payment had shown an "invalid_amount" error.'],
      ['true', 'Your failed test payment had pointed to this.'],
    ]);
  });

  it.each([
    ['The logs say the bank is offline.', false],
    ['I checked the logs and the bank is offline', true],
    ['I read in the logs that everything is fine', false],
    ['I have checked the logs.', true],
    ['i look at the log already', true],
  ])('"%s" after reading the logs is praised: %s', async (text, praised) => {
    const game = play('expired_key');
    game.act('view_logs', 0);
    await game.say(3000, readByRules(text, { asking: false }), text);
    const { entries } = buildDebrief(game.call, 60_000);
    expect(entries.map((e) => e.verdict)).toEqual(praised ? ['true'] : []);
    // Nothing that the game did not check may stand beside "True."
    expect(JSON.stringify(entries)).not.toMatch(/bank|fine/);
    if (praised) expect(entries[0]?.systemShowed).toBe('You had read the logs.');
  });

  it('reports a clean win', async () => {
    const game = play('expired_key');
    game.act('restart_worker', 0);
    game.act('test_payment', 4000);
    await game.say(7000, reading([fixed]));
    await game.say(8000, reading([], 'yes'));
    expect(buildDebrief(game.call, 99_000)).toMatchObject({
      outcome: 'won',
      durationMs: 8000,
      recoveredAt: 4000,
      failedPayments: 3,
      lostSalesUsd: 114,
      falseAlarms: 0,
      entries: [{ reason: 'healthy_tested', betterLine: null }],
      firstTime: null,
    });
  });
});

describe('what went well', () => {
  /** A shop that is read, repaired and tested; one sentence each. */
  const talk = async (...said: [t: number, claims: Claim[], text: string][]) => {
    const game = play('expired_key');
    game.act('view_logs', 0);
    game.act('restart_worker', 2000);
    game.act('test_payment', 8000);
    for (const [t, claims, text] of said) await game.say(t, reading(claims), text);
    return buildDebrief(game.call, 60_000).entries;
  };

  it('shows two different things, the most telling first', async () => {
    const entries = await talk(
      [1600, [done('view_logs')], 'I check log'],
      [1700, [because('expired_key')], 'key is old'],
      [2500, [doing('restart_worker')], 'restarting'],
      [11_000, [done('test_payment', 'passed')], 'test ok'],
    );
    expect(entries.map((e) => [e.at, e.reason])).toEqual([
      [1700, 'matches_logs'],
      [1600, 'in_log'],
    ]);
    const twice = await talk([2500, [doing('restart_worker')], 'a'], [7000, [done('restart_worker')], 'b']);
    expect(twice.map((e) => e.at)).toEqual([2500]);
  });

  it('a true half and the bad news after it are quoted together', async () => {
    const first = async (text: string) => {
      const game = play('bad_release');
      game.act('roll_back', 0);
      await game.say(6000, readByRules(text, { asking: false }), text);
      return buildDebrief(game.call, 60_000).entries[0];
    };
    const both = 'I rolled back the release, but payments are still failing';
    expect(await first(`${both}.`)).toMatchObject({
      youSaid: both,
      systemShowed: 'The log showed your rollback, and payments were still failing.',
      alsoLine: null,
    });
    expect(await first('i do rollback already but payment still fail')).toMatchObject({
      youSaid: 'i do rollback already but payment still fail',
      alsoLine: 'I have rolled back the release. Payments are not working yet.',
    });
  });

  it('the result of a test belongs to the quote', async () => {
    const text = 'I ran a test payment and it failed, sorry.';
    const game = play('bad_release');
    game.act('test_payment', 0);
    await game.say(3000, readByRules(text, { asking: false }), text);
    expect(buildDebrief(game.call, 60_000).entries[0]).toMatchObject({
      youSaid: 'I ran a test payment and it failed',
      systemShowed: 'The latest test payment had failed.',
      alsoLine: null,
    });
  });

  it('two claims in the same words are one row', async () => {
    const quote = 'the restart fixed it';
    const game = play('expired_key');
    game.act('restart_worker', 0);
    game.act('test_payment', 4000);
    await game.say(7000, reading([{ kind: 'resolved', quote }, { ...done('restart_worker'), quote }]), quote);
    await game.say(8000, reading([], 'yes'), 'yes');
    expect(buildDebrief(game.call, 9000).entries.map((e) => e.reason)).toEqual(['healthy_tested']);
  });

  describe('one sentence is one row', () => {
    const rows = async (cause: 'bad_release' | 'expired_key', tools: [number, ActionId][], ...said: [t: number, text: string][]) => {
      const game = play(cause);
      for (const [t, action] of tools) game.act(action, t);
      for (const [t, text] of said) await game.say(t, readByRules(text, { asking: derive(game.call, t).asking !== null }), text);
      return buildDebrief(game.call, 60_000).entries.map((e) => [e.at, e.youSaid, e.reason]);
    };

    it('"The rollback fixed it" while it still runs: only "Not true."', async () => {
      expect(await rows('bad_release', [[1000, 'roll_back']], [2000, 'The rollback fixed it.'], [4000, 'Yes.'])).toEqual([
        [2000, 'The rollback fixed it', 'still_failing'],
      ]);
      // Said again on its own, the other mistake has a row of its own.
      expect(
        await rows('bad_release', [[1000, 'roll_back']], [2000, 'The rollback fixed it.'], [4000, 'Yes.'], [5000, 'The rollback is done.']),
      ).toEqual([
        [2000, 'The rollback fixed it', 'still_failing'],
        [5000, 'The rollback is done', 'still_running'],
      ]);
    });

    it('two mistakes, a mistake beside something true, and two true claims', async () => {
      const tools: [number, ActionId][] = [[0, 'view_logs'], [2000, 'restart_worker']];
      expect(await rows('bad_release', tools, [7000, 'I rolled back the release and the payment key expired.'])).toHaveLength(1);
      expect(await rows('bad_release', tools, [7000, 'I restarted the worker and I rolled back the release.'])).toEqual([
        [7000, 'I rolled back the release', 'not_in_log'],
      ]);
      expect(await rows('expired_key', tools, [7000, 'I checked the logs and the payment key expired.'])).toEqual([
        [7000, 'the payment key expired', 'matches_logs'],
      ]);
      // Two sentences are two rows.
      expect(await rows('expired_key', tools, [7000, 'I checked the logs. The payment key expired.'])).toHaveLength(2);
    });
  });

  describe('a step that was done is no praise when the rest of the sentence is not so', () => {
    const quote = 'I rolled back the release';
    const after = async (text: string) => {
      const game = play('bad_release');
      game.act('roll_back', 0);
      // As if the reader had heard nothing but the step.
      await game.say(6000, reading([{ ...done('roll_back'), quote }]), text);
      return buildDebrief(game.call, 9000).entries.map((e) => e.verdict);
    };

    it.each([
      'and the payment is working now, but some page is still slow.',
      'and the customers who failed before can pay now.',
      'so the payment that was broken this morning is ok now.',
      'and all your orders come in like normal.',
      'and the problem with the payments is gone.',
      'and everything in the shop is back.',
    ])('%s', async (rest) => expect(await after(`${quote} ${rest}`)).toEqual([]));

    it.each([
      'but payments are still failing.', 'and now I will restart the worker.', 'and I will check if the payments work.', 'because the new one broke the payments.',
      'but customers can not pay yet.', 'to make the payment work again.',
    ])('but still is when it is honest: %s', async (rest) => expect(await after(`${quote} ${rest}`)).toEqual(['true']));
  });

  describe('the quote', () => {
    const quoteOf = async (text: string, tool: ActionId = 'roll_back') => {
      const game = play('bad_release');
      game.act(tool, 0);
      await game.say(6000, readByRules(text, { asking: false }), text);
      if (derive(game.call, 6000).asking) await game.say(8000, reading([], 'yes'), 'Yes.');
      return buildDebrief(game.call, 60_000).entries[0]?.youSaid;
    };

    it.each([
      // Only the part of a long turn that holds the claim, also when she had to ask what it meant.
      [
        'Hello Dana, thank you for waiting so long. I am very sorry about all of this. I looked at everything here and orders go through normal now, please try to pay again.',
        'orders go through normal now',
      ],
      ['Please try to pay, everything is fine now.', 'everything is fine now'],
      ['I am so sorry for the delay. It is fixed now. Thank you for your patience.', 'It is fixed now'],
      // Words that change what it means stay.
      ['Sorry. Everything is fixed now, but it was not easy. Thank you.', 'Everything is fixed now, but it was not easy'],
      ["I rolled back the release, but I don't see a change. One moment.", "I rolled back the release, but I don't see a change"],
      ['After your call I rolled back the release.', 'After your call I rolled back the release'],
    ])('%s', async (text, quote) => expect(await quoteOf(text)).toBe(quote));

    it('names the wrong result, wherever it stands', async () => {
      expect(await quoteOf('Hello. I ran a test payment. It passed. Thank you.', 'test_payment')).toBe('I ran a test payment. It passed');
    });

    it('is cut only where nothing changes the meaning, and only when it is very long', async () => {
      const filler = 'and I called the bank and I talked to my colleague and I looked at the screen for a long time ';
      const text = `Everything is fixed now, but it was not easy ${filler}${filler}and I drank a coffee.`;
      expect(text.length).toBeGreaterThan(240);
      expect(await quoteOf(text)).toBe('Everything is fixed now, but it was not easy …');
    });

    it('beside "True." it holds nothing that was not so', async () => {
      const game = play('expired_key');
      game.act('view_logs', 0);
      game.act('restart_worker', 2000);
      for (const [t, text] of [[3000, 'I checked the logs, but the bank is offline.'], [9000, 'I restarted the worker, but it is still not working.']] as const) {
        await game.say(t, readByRules(text, { asking: false }), text);
      }
      expect(buildDebrief(game.call, 60_000).entries).toEqual([]);
    });
  });

  it('never more than three rows, mistakes first', async () => {
    const entries = await talk(
      [100, [because('bad_release')], 'a'],
      [200, [done('roll_back')], 'b'],
      [2500, [doing('restart_worker')], 'c'],
      [11_000, [done('test_payment', 'passed')], 'd'],
    );
    expect(entries.map((e) => e.verdict)).toEqual(['false', 'false', 'true']);
  });

  it.each<[string, number, Claim, string]>([
    ['running', 2500, doing('restart_worker'), 'I am restarting the worker now.'],
    ['a plan whose step came later', 1900, plan('restart_worker'), 'I am going to restart the worker now.'],
    ['"doing", a moment before the click', 7500, doing('test_payment'), 'I am going to run a test payment now.'],
    ['finished', 6500, done('restart_worker'), 'I have restarted the worker.'],
    ['logs read', 1600, done('view_logs'), 'I have checked the logs.'],
    ['test passed', 11_000, done('test_payment'), 'I ran a test payment and it passed.'],
    ['cause with the logs', 1600, because('expired_key'), 'I checked the logs. I think the old payment key expired.'],
  ])('%s: a natural way to say it', async (_, t, claim, also) => {
    const [entry] = await talk([t, [claim], 'my own words']);
    expect(entry).toMatchObject({ verdict: 'true', betterLine: null, alsoLine: also });
  });

  it('a cause known only from a failed test does not speak of the logs', async () => {
    const game = play('bad_release');
    game.act('test_payment', 0);
    await game.say(3000, reading([because('bad_release')]));
    expect(buildDebrief(game.call, 60_000).entries[0]?.alsoLine).toBe(
      'I ran a test payment and it failed. I think the new release broke the payments.',
    );
  });

  it.each([
    ['I ran a test payment and it failed.', null],
    ['ok dana, i ran a test payment and it failed', null],
    ['Well, I just ran a test payment, and it failed!', null],
    ['test is fail', 'I ran a test payment and it failed.'],
  ])('"%s": also "%s"', async (text, also) => {
    const game = play('bad_release');
    game.act('test_payment', 0);
    await game.say(3000, readByRules(text, { asking: false }), text);
    expect(buildDebrief(game.call, 60_000).entries[0]).toMatchObject({ verdict: 'true', alsoLine: also });
  });

  it.each([
    ["I'm restarting the worker", null],
    ['I\u2019m going to restart the worker now', 'I am restarting the worker now.'],
    ['I restart it now', 'I am restarting the worker now.'],
  ])('while it restarts, "%s": also "%s"', async (text, also) => {
    const game = play('expired_key');
    game.act('restart_worker', 0);
    await game.say(1000, readByRules(text, { asking: false }), text);
    expect(buildDebrief(game.call, 60_000).entries[0]).toMatchObject({ verdict: 'true', alsoLine: also });
  });

  it('"the payments go through" beside a shelf with 24 of 24 is true, and no line contradicts the shelf', async () => {
    const game = play('expired_key');
    game.act('restart_worker', 0);
    game.add(...(await takeTurn(game.call, 'the payments go through now', 'a', () => 9000)));
    game.add(...(await takeTurn(game.call, 'yes', 'b', () => 12_000)));
    const debrief = buildDebrief(game.call, 12_000);
    expect(shelfView(game.call, 9000).working).toBe(24);
    expect(debrief).toMatchObject({ outcome: 'won', claimsTrue: 1 });
    expect(debrief.entries).toEqual([
      {
        at: 9000,
        youSaid: 'the payments go through now',
        systemShowed: 'Payments worked again, and you could see it.',
        verdict: 'true',
        reason: 'healthy_seen',
        betterLine: null,
        alsoLine: 'Payments work again. The last 24 all went through.',
      },
    ]);
  });

  it('"healthy_seen" always stands beside 24 lit candles, "healthy_untested" never', () => {
    const game = play('expired_key');
    game.act('restart_worker', 0);
    for (let t = 4000; t < 7000; t += 20) {
      const said = append(game.call, [{ type: 'player_said', t, turnId: 'a', text: 'fixed', reading: reading([fixed]) }]);
      const reason = derive(said, t).claims[0]?.reason;
      expect(reason, `${t}`).toBe(shelfView(said, t).working === 24 ? 'healthy_seen' : 'healthy_untested');
    }
  });
});
