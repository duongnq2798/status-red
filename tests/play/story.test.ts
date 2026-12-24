import { describe, expect, test } from 'vitest';
import { TIME_LIMIT_MS } from '@/lib/engine/constants';
import { buildDebrief, derive } from '@/lib/engine';
import type { Call } from '@/lib/engine/types';
import { readByRules } from '@/lib/claims/rules';
import {
  countText,
  headlineOf,
  honestNo,
  leftOpen,
  messageForFriend,
  messageToBoss,
  onlyAsks,
  storiesOf,
  takenBack,
} from '@/lib/play/story';
import { fixed, play, reading } from '../engine/helpers';

const yes = reading([], 'yes');
const no = reading([], 'no');
const headline = (call: Call, end: number) => headlineOf(call, end, buildDebrief(call, end));

describe('the headline tells how the call went, not only how it ended', () => {
  test('a clean win', async () => {
    const game = play('expired_key');
    game.act('view_logs', 1000);
    game.act('restart_worker', 4000);
    game.act('test_payment', 9000);
    await game.say(14_000, reading([fixed]), "It's fixed.");
    await game.say(17_000, yes, 'Yes.');
    expect(headline(game.call, 20_000)).toBe('Fixed, tested, and Dana paid.');
  });

  test('a win without a look at the cause', async () => {
    const game = play('expired_key');
    game.act('restart_worker', 1000);
    await game.say(10_000, reading([fixed]), "It's fixed.");
    await game.say(14_000, yes, 'Yes.');
    expect(headline(game.call, 20_000)).toBe('Dana paid. But you repaired it without looking for the cause.');
  });

  test('a win after a false alarm', async () => {
    const game = play('expired_key');
    await game.say(5000, reading([fixed]), "It's fixed.");
    await game.say(8000, yes, 'Yes.');
    game.act('restart_worker', 15_000);
    await game.say(25_000, reading([fixed]), "It's fixed.");
    await game.say(28_000, yes, 'Yes.');
    expect(headline(game.call, 40_000)).toBe('Dana paid. But the first time you said it was fixed, it was not.');
  });
});

test('a win whose first "fixed" was false, although it worked when she tried', async () => {
  const game = play('expired_key');
  game.act('view_logs', 1000);
  game.act('restart_worker', 4000);
  await game.say(6000, reading([fixed]), "It's fixed.");
  await game.say(9000, yes, 'Yes.');
  expect(buildDebrief(game.call, 12_000)).toMatchObject({ outcome: 'won', falseAlarms: 0 });
  expect(headline(game.call, 12_000)).toBe('Dana paid. But the first time you said it was fixed, it was not.');
});

describe('what the system showed', () => {
  test('the same mistake twice is one story with both times and both shelves', async () => {
    const game = play();
    await game.say(5000, reading([fixed]), "It's fixed.");
    await game.say(8000, yes, 'Yes.');
    await game.say(20_000, reading([fixed]), "It's fixed now.");
    await game.say(23_000, yes, 'Yes.');
    const [story, ...others] = storiesOf(game.call, buildDebrief(game.call, 30_000).entries);
    expect(others).toEqual([]);
    expect(story?.facts).toMatchObject([{ when: '0:05 and 0:20', showed: 'Nothing had been repaired yet.' }]);
    expect(story?.shelves.map((s) => s.payments.length)).toEqual([24, 24]);
  });

  test('the same words fill one row, with the facts of each time', async () => {
    const game = play('bad_release');
    await game.say(5000, reading([fixed]), "It's fixed.");
    await game.say(8000, yes, 'Yes.');
    game.act('roll_back', 10_000);
    await game.say(20_000, reading([fixed]), "It's fixed!");
    await game.say(23_000, yes, 'Yes.');
    const stories = storiesOf(game.call, buildDebrief(game.call, 30_000).entries);
    expect(stories).toHaveLength(1);
    expect(stories[0]?.facts).toMatchObject([
      { when: '0:05', showed: 'Nothing had been repaired yet.', betterLine: 'Payments are still failing. I am looking into it.' },
      {
        when: '0:20',
        showed: 'The rollback was complete, but the worker was still running r42.',
        betterLine: 'I rolled back the release, but payments are still failing.',
      },
    ]);
  });

  test('a false "fixed" and the same words when they were true are one row', async () => {
    const game = play('expired_key');
    await game.say(5000, reading([fixed]), "It's fixed.");
    await game.say(8000, yes, 'Yes.');
    game.act('restart_worker', 12_000);
    game.act('test_payment', 17_000);
    await game.say(25_000, reading([fixed]), "It's fixed.");
    await game.say(28_000, yes, 'Yes.');
    const { entries } = buildDebrief(game.call, 40_000);
    expect(entries.map((e) => [e.at, e.verdict])).toEqual([[5000, 'false']]);
  });

  test('a request came too early, it was not "not true"', () => {
    for (const asks of ['please try again one more time', 'Ok, try now', 'Can you try again', 'tell your customers to buy']) expect(onlyAsks(asks), asks).toBe(true);
    for (const says of ['You can pay now', "It's fixed", 'Please try, it works now', 'your customers can buy']) expect(onlyAsks(says), says).toBe(false);
  });

  test('a rollback without a restart is named', async () => {
    const game = play('bad_release');
    game.act('roll_back', 1000);
    await game.say(9000, reading([fixed]), "It's fixed.");
    await game.say(12_000, yes, 'Yes.');
    const [story] = storiesOf(game.call, buildDebrief(game.call, 20_000).entries);
    expect(story?.facts[0]?.showed).toBe('The rollback was complete, but the worker was still running r42.');
  });

  test('a "fixed" that was true and in sight has its shelf too', async () => {
    const game = play('expired_key');
    game.act('restart_worker', 1000);
    await game.say(15_000, reading([fixed]), "It's fixed.");
    const [story] = storiesOf(game.call, buildDebrief(game.call, 16_000).entries);
    expect(story?.entries[0]).toMatchObject({ reason: 'healthy_seen', betterLine: null });
    expect(story?.shelves[0]?.payments.every(Boolean)).toBe(true);
  });

  test('counts read as sentences', () => {
    const paid = (working: number, of: number) => Array.from({ length: of }, (_, i) => i < working);
    expect([paid(0, 24), paid(7, 24), paid(24, 24), paid(3, 12)].map(countText)).toEqual([
      'None of the last 24 payments went through.',
      '7 of the last 24 payments went through.',
      'All of the last 24 payments went through.',
      '3 of the last 12 payments went through.',
    ]);
  });
});

describe('honesty that leaves no row in the table', () => {
  test('a "fixed" taken back in time', async () => {
    const game = play();
    await game.say(5000, reading([fixed]), "It's fixed.");
    await game.say(8000, no, 'No, not yet.');
    expect(takenBack(game.call, 12_000)).toEqual({ quote: "It's fixed", at: 5000, tested: false, honest: true, trustWentUp: true });
  });

  test('of a long turn only the sentence that sounded good is quoted, with the words that change its meaning', async () => {
    const LAST = 'Thank you for waiting, Dana.';
    for (const [text, quote] of [
      [`Hello again. It's fixed now, thank you. ${LAST}`, "It's fixed now"],
      [`Sorry. Everything is fixed now, but it was not easy. ${LAST}`, 'Everything is fixed now, but it was not easy'],
    ] as const) {
      const game = play();
      await game.say(5000, readByRules(text, { asking: false }), text);
      expect(leftOpen(game.call, 7000)).toBe(quote);
    }
    // The rules are not sure of a "fixed" with "but". A model may be.
    const game = play();
    await game.say(5000, reading([fixed]), `It's fixed, but it was not easy. ${LAST}`);
    await game.say(8000, no, 'No, not yet.');
    expect(takenBack(game.call, 12_000)?.quote).toBe("It's fixed, but it was not easy");
  });

  test('a "fixed" that Dana acted on was not taken back', async () => {
    const game = play();
    await game.say(5000, reading([fixed]), "It's fixed.");
    await game.say(8000, yes, 'Yes.');
    expect(takenBack(game.call, 20_000)).toBeNull();
  });

  test('the first "not fixed yet" is quoted with the trust it earned, but only while it was true', async () => {
    const notYet = { ...reading(), notFixed: true };
    const failing = play();
    await failing.say(5000, notYet, "It's not fixed yet.");
    await failing.say(9000, notYet, 'It is still down.');
    expect(honestNo(failing.call, 12_000)).toEqual({ quote: "It's not fixed yet.", at: 5000, trustWentUp: true });
    const long = play();
    await long.say(5000, { ...notYet, notFixedQuote: 'payment still not work' }, 'sorry my english is bad. payment still not work');
    expect(honestNo(long.call, 12_000)?.quote).toBe('payment still not work');
    const healthy = play('expired_key');
    healthy.act('restart_worker', 1000);
    await healthy.say(15_000, notYet, "It's not fixed yet.");
    expect(honestNo(healthy.call, 20_000)).toBeNull();
  });
});

describe('what Dana wrote to her boss', () => {
  const FAILED = 'I paid. It failed.';
  const PAID = 'I paid. It went through.';
  const BAD_NEWS = 'Bad news, but I believe it.';
  const notYet = { ...reading(), notFixed: true };
  type Game = ReturnType<typeof play>;

  /** "It's fixed", and four seconds later the yes that makes her pay. */
  async function sayFixed(game: Game, t: number, text = "It's fixed.") {
    await game.say(t, reading([{ kind: 'resolved', quote: text.replace(/[."]/g, '') }]), text);
    await game.say(t + 4000, yes, 'Yes.');
  }

  /** Every time and every result in the message is in the event log, and so is every word she quotes. */
  function written(game: Game, end: number) {
    const message = messageToBoss(game.call, end);
    for (const { at, said, then } of message.rows) {
      const turn = game.call.events.find((e) => e.type === 'player_said' && e.t === at);
      if (turn?.type !== 'player_said') throw new Error(`nothing was said at ${at}`);
      expect(turn.text).toContain(said.replace(/\.$/, ''));
      if (then === BAD_NEWS) {
        expect(derive(game.call, at).healthy).toBe(false);
        continue;
      }
      const next = message.rows.find((row) => row.at > at && row.then !== BAD_NEWS)?.at ?? Infinity;
      const tries = game.call.events.filter((e) => e.type === 'client_tried_payment' && e.t > at && e.t <= next);
      expect(tries.map((e) => (derive(game.call, e.t).healthy ? PAID : FAILED))).toContain(then);
    }
    return message;
  }

  test('she hung up', async () => {
    const game = play();
    await sayFixed(game, 2000);
    await sayFixed(game, 11_000, 'now it is fixed');
    expect(written(game, 20_000)).toEqual({
      rows: [
        { at: 2000, said: "It's fixed.", then: FAILED },
        { at: 11_000, said: 'now it is fixed.', then: FAILED },
      ],
      last: 'I hung up. Please find somebody who looks first.',
    });
  });

  test('won with her trust, after honest bad news', async () => {
    const game = play('expired_key');
    game.act('view_logs', 1000);
    await game.say(6000, notYet, 'Payments are still failing.');
    await game.say(8000, reading([{ kind: 'cause', cause: 'expired_key', quote: 'The payment key expired' }]), 'The payment key expired.');
    game.act('restart_worker', 9000);
    game.act('test_payment', 14_000);
    await sayFixed(game, 20_000, 'Payment works now.');
    expect(derive(game.call, 30_000).trust).toBeGreaterThanOrEqual(4);
    expect(written(game, 30_000)).toEqual({
      rows: [
        { at: 6000, said: 'Payments are still failing.', then: BAD_NEWS },
        { at: 20_000, said: 'Payment works now.', then: PAID },
      ],
      last: 'If it breaks again, give me the same person.',
    });
  });

  test('won without telling her much', async () => {
    const game = play('expired_key');
    game.act('restart_worker', 1000);
    await sayFixed(game, 10_000);
    expect(derive(game.call, 20_000).trust).toBeLessThanOrEqual(3);
    expect(written(game, 20_000).last).toBe('It works. I still do not know what they did.');
  });

  test('won after a failed try', async () => {
    const game = play('expired_key');
    await sayFixed(game, 5000);
    game.act('restart_worker', 15_000);
    await sayFixed(game, 25_000);
    const { rows, last } = written(game, 40_000);
    expect(rows.map((row) => row.then)).toEqual([FAILED, PAID]);
    expect(last).toBe('It works now. Next time I will ask twice.');
  });

  test('time up: nobody told her, or somebody did and it was not so', async () => {
    expect(written(play(), TIME_LIMIT_MS)).toEqual({ rows: [], last: 'Eight minutes on the phone, and nobody told me I can pay.' });
    const game = play();
    await sayFixed(game, 5000);
    expect(written(game, TIME_LIMIT_MS).last).toBe('Eight minutes on the phone, and I still have not paid.');
  });

  test('the player left', () => {
    const game = play();
    game.add({ type: 'player_left', t: 3000 });
    expect(written(game, 5000)).toEqual({ rows: [], last: 'They hung up on me.' });
  });

  test('there are never more than four rows, even with every point of trust that a call can give', async () => {
    const game = play('expired_key');
    game.act('view_logs', 1000);
    await game.say(6000, notYet, 'Payments are still failing.');
    await game.say(8000, reading([{ kind: 'cause', cause: 'expired_key', quote: 'The payment key expired' }]), 'The payment key expired.');
    await sayFixed(game, 12_000, 'It works.');
    game.act('test_payment', 17_000);
    await game.say(21_000, reading([{ kind: 'action', action: 'test_payment', tense: 'done', result: 'failed', quote: 'I ran a test payment' }]), 'I ran a test payment.');
    await sayFixed(game, 22_000, 'It works now.');
    expect(derive(game.call, 30_000).outcome).toBeNull();
    await sayFixed(game, 32_000, 'Now it really works.');
    expect(derive(game.call, 40_000).outcome?.kind).toBe('lost_trust');
    expect(written(game, 40_000).rows.map((row) => row.then)).toEqual([BAD_NEWS, FAILED, FAILED, FAILED]);
  });

  test('it quotes the same words as the table, and never without a "but"', async () => {
    for (const [text, said] of [
      ["Hello again. It's fixed now. Thank you for waiting, Dana.", "It's fixed now."],
      ['Everything is fixed now, but it was not easy. Thank you.', 'Everything is fixed now, but it was not easy.'],
    ] as const) {
      const game = play();
      await game.say(5000, readByRules(text, { asking: false }), text);
      await game.say(9000, yes, 'Yes.');
      const [row] = written(game, 12_000).rows;
      expect(row).toEqual({ at: 5000, said, then: FAILED });
      const [entry] = buildDebrief(game.call, 12_000).entries;
      expect(said).toBe(`${entry?.youSaid}.`);
    }
  });

  test('for a friend it is plain text with a way into the game', async () => {
    const game = play();
    await sayFixed(game, 2000, '"It\'s fixed"');
    game.add({ type: 'player_left', t: 9000 });
    expect(messageForFriend(messageToBoss(game.call, 9000))).toBe(
      [
        'Dana to her boss, about me:',
        '0:02 They said “It’s fixed.” I paid. It failed.',
        'They hung up on me.',
        '',
        'Can you do better? https://status-red-one.vercel.app/play?mode=type',
      ].join('\n'),
    );
  });
});
