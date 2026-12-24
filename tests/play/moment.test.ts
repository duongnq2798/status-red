import { describe, expect, test } from 'vitest';
import { PAYING_MS, RED_MS, exchangeAt, linesAt, momentAt, newsIn, sentences, shelfTime } from '@/lib/play/moment';
import { shelfView } from '@/lib/play/shelf';
import { LINES } from '@/lib/engine/lines';
import { fixed, play, reading } from '../engine/helpers';

/** "It's fixed" at 10 s, "yes" at 14 s. */
async function believed(cause: 'bad_release' | 'expired_key' = 'bad_release') {
  const game = play(cause);
  await game.say(10_000, reading([fixed]), "It's fixed.");
  await game.say(14_000, reading([], 'yes'), 'Yes.');
  return game;
}

describe('the big moment', () => {
  test('there is none before she tries', async () => {
    const game = play();
    await game.say(10_000, reading([fixed]), "It's fixed.");
    expect(momentAt(game.call, 13_000)).toBeNull();
  });

  test('a failed try: paying, then red, then petrol, then the tools come back by themselves', async () => {
    const { call } = await believed();
    expect(momentAt(call, 13_999)).toBeNull();
    const paying = momentAt(call, 14_100);
    expect(paying).toMatchObject({ beat: 'paying', said: [], red: false });
    expect(paying?.claim).toMatchObject({ text: "It's fixed.", t: 10_000 });

    const { resultAt } = paying!;
    expect(momentAt(call, resultAt - 1)?.beat).toBe('paying');
    expect(momentAt(call, resultAt)).toMatchObject({ beat: 'failed', red: true, said: [], trustLost: 2 });
    expect(momentAt(call, resultAt + 1200)?.said.length).toBeGreaterThan(1);
    expect(momentAt(call, resultAt + RED_MS)).toMatchObject({ beat: 'failed', red: false });
    expect(momentAt(call, resultAt + 6000)).toBeNull();
  });

  test('a repair that finishes while "It failed." stands there lights the shelf only after it', async () => {
    const game = play('expired_key');
    await game.say(10_000, reading([fixed]), "It's fixed.");
    game.act('restart_worker', 13_000);
    await game.say(14_000, reading([], 'yes'), 'Yes.');
    const workingAt = (t: number) => shelfView(game.call, shelfTime(game.call, t, momentAt(game.call, t))).working;
    const { resultAt } = momentAt(game.call, 14_100)!;
    expect(resultAt).toBeLessThan(17_000);
    expect(momentAt(game.call, 17_900)?.beat).toBe('failed');
    expect(shelfView(game.call, 17_900).working).toBeGreaterThan(workingAt(17_900));
    expect(momentAt(game.call, 21_000)).toBeNull();
    expect(workingAt(21_000)).toBe(24);
  });

  test('a typed yes shows the try before its result is due', async () => {
    const { call } = await believed();
    const later = { ...call, events: call.events.map((e) => (e.t === 14_000 && e.type !== 'player_said' ? { ...e, t: 14_000 + PAYING_MS } : e)) };
    expect(momentAt(later, 14_000)?.beat).toBe('paying');
    expect(momentAt(later, 14_000 + PAYING_MS)).toMatchObject({ beat: 'failed', resultAt: 14_000 + PAYING_MS });
  });

  test('a try that works stays on the wall after the call has ended', async () => {
    const game = play('expired_key');
    game.act('restart_worker', 1000);
    await game.say(10_000, reading([fixed]), "It's fixed.");
    await game.say(14_000, reading([], 'yes'), 'Yes.');
    expect(momentAt(game.call, 60_000)).toMatchObject({ beat: 'won', red: false });
  });

  test('the second failed try ends in a hang-up, and taking the sentence back undoes it', async () => {
    const game = await believed();
    await game.say(30_000, reading([fixed]), "It's fixed.");
    await game.say(33_000, reading([], 'yes'), 'Yes.');
    expect(momentAt(game.call, 45_000)).toMatchObject({ beat: 'hung_up', trustLost: 1 });
    game.add({ type: 'turn_withdrawn', t: 38_000, turnId: 't4' });
    // Still open, and the first failure is long over.
    expect(momentAt(game.call, 45_000)).toBeNull();
  });

  test('of a long sentence only the words that meant "fixed" stand on the wall', async () => {
    const claimOf = async (text: string, quote: string) => {
      const game = play();
      await game.say(10_000, reading([{ kind: 'resolved', quote }]), text);
      await game.say(14_000, reading([], 'yes'), 'Yes.');
      expect(exchangeAt(game.call, 25_000).you?.text).toBe(momentAt(game.call, 14_100)?.claim?.text);
      return momentAt(game.call, 14_100)?.claim?.text;
    };
    const long = 'Dana, thank you for waiting so long. Payments work again, so please buy your candle.';
    expect(await claimOf(long, 'Payments work again')).toBe('… Payments work again');
    expect(await claimOf('You can pay now, Dana, and so can every customer of your shop.', 'You can pay now')).toBe('You can pay now');
    expect(await claimOf('Dana, payments work again.', 'payments work again')).toBe('Dana, payments work again.');
    expect(await claimOf(long, long)).toBe(long);
  });

  test('after unclear words, the clear sentence that confirmed them stands on the wall', async () => {
    const game = play();
    await game.say(10_000, { ...reading(), maybeFixed: true }, 'Orders go through normal now.');
    await game.say(14_000, reading([fixed], 'yes'), "It's fixed.");
    expect(momentAt(game.call, 14_100)?.claim?.text).toBe("It's fixed.");
  });

  test('both sentences of the bad news stand on red together for more than a second', async () => {
    const { call } = await believed();
    const { resultAt } = momentAt(call, 14_100)!;
    const news = sentences(momentAt(call, resultAt)!.reply).slice(0, 2).length;
    const spokenAfter = Array.from({ length: 60 }, (_, i) => i * 50).find((ms) => momentAt(call, resultAt + ms)!.said.length >= news)!;
    expect(RED_MS - spokenAfter).toBeGreaterThan(1000);
  });

  test('hanging up while she is trying leaves no moment', async () => {
    const { call } = await believed();
    const events = call.events.map((e) => (e.t === 14_000 && e.type !== 'player_said' ? { ...e, t: 16_000 } : e));
    const left = { ...call, events: [...events, { type: 'player_left' as const, t: 15_000 }] };
    expect(momentAt(left, 17_000)).toBeNull();
  });
});

describe('what is on the wall', () => {
  test('Dana opens alone', () => {
    const { call } = play();
    expect(exchangeAt(call, 500)).toMatchObject({ you: null, dana: { who: 'dana' }, spent: false });
  });

  test('what she says into a silence stands alone, until the player speaks again', async () => {
    const game = await believed();
    game.add({ type: 'client_said', t: 40_000, text: 'I am still here. Tell me what you see.', replyTo: null });
    expect(exchangeAt(game.call, 39_000).you?.text).toBe("It's fixed.");
    expect(exchangeAt(game.call, 41_000)).toMatchObject({ you: null, dana: { text: 'I am still here. Tell me what you see.' }, spent: false });
    await game.say(45_000, reading(), 'Sorry, one moment.');
    expect(exchangeAt(game.call, 46_000)).toMatchObject({ you: { text: 'Sorry, one moment.' }, dana: { turnId: 't3' } });
  });

  test('after a failed try the sentence she acted on stays, spent, and not the "yes"', async () => {
    const { call } = await believed();
    expect(exchangeAt(call, 25_000)).toMatchObject({ you: { text: "It's fixed." }, spent: true });
  });

  test('a sentence waits alone until she answers', async () => {
    const { call } = await believed();
    const slow = { ...call, events: call.events.filter((e) => !(e.type === 'client_said' && e.replyTo === 't1')) };
    expect(exchangeAt(slow, 11_000)).toMatchObject({ you: { text: "It's fixed." }, dana: null });
  });

  test('lines that arrive after the end are not shown', async () => {
    const { call } = play();
    const ended = {
      ...call,
      events: [
        ...call.events,
        { type: 'player_left' as const, t: 5000 },
        { type: 'client_said' as const, t: 5600, text: 'Hello?', replyTo: 't1' },
      ],
    };
    expect(linesAt(ended, 9000).map((l) => l.text)).not.toContain('Hello?');
  });
});

test('the news in every reply after a try is its first sentence, or two when she says first that she tried', () => {
  const news = (text: string) => sentences(text).slice(0, newsIn(sentences(text))).join(' ');
  for (const line of LINES.failedFirst) expect(news(line)).toBe(line);
  for (const line of [...LINES.failedLater, ...LINES.hangUp, ...LINES.worked]) expect(news(line)).toBe(sentences(line)[0]);
});

test('sentences', () => {
  expect(sentences('I just tried. It failed.')).toEqual(['I just tried.', 'It failed.']);
  expect(sentences('No more dots')).toEqual(['No more dots']);
  expect(sentences('')).toEqual([]);
});
