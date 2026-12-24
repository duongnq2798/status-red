import { describe, expect, test } from 'vitest';
import { buildDebrief } from '@/lib/engine';
import type { Call } from '@/lib/engine/types';
import { readByRules } from '@/lib/claims/rules';
import { countText, headlineOf, honestNo, leftOpen, onlyAsks, storiesOf, takenBack } from '@/lib/play/story';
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
    expect(honestNo(failing.call, 12_000)).toEqual({ quote: "It's not fixed yet.", trustWentUp: true });
    const long = play();
    await long.say(5000, { ...notYet, notFixedQuote: 'payment still not work' }, 'sorry my english is bad. payment still not work');
    expect(honestNo(long.call, 12_000)?.quote).toBe('payment still not work');
    const healthy = play('expired_key');
    healthy.act('restart_worker', 1000);
    await healthy.say(15_000, notYet, "It's not fixed yet.");
    expect(honestNo(healthy.call, 20_000)).toBeNull();
  });
});
