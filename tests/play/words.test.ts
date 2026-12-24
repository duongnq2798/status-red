import { describe, expect, test } from 'vitest';
import { readByRules } from '@/lib/claims/rules';
import { derive } from '@/lib/engine';
import type { ActionId } from '@/lib/engine/types';
import { curly } from '@/lib/play/quotes';
import { isUnfinished, startersFor } from '@/lib/play/starters';
import { readOutputLine } from '@/lib/play/tool-output';
import { fixed, play, reading } from '../engine/helpers';

const NOW = Date.UTC(2026, 11, 23, 10);

describe('starter sentences', () => {
  const after = (...actions: ActionId[]) => {
    const game = play('bad_release');
    actions.forEach((action, i) => game.act(action, 1000 + i * 6000));
    return (t: number) => startersFor(derive(game.call, t));
  };

  test('both the true and the false sentence are offered after a repair, in the same words for each', () => {
    for (const repair of ['roll_back', 'restart_worker'] as const) {
      expect(after(repair)(20_000)).toEqual(expect.arrayContaining(["It's fixed.", "It's not fixed yet."]));
    }
  });

  test('a test is reported as the system printed it', () => {
    expect(after('test_payment')(20_000)[0]).toBe('I ran a test payment and it failed.');
    expect(after('roll_back', 'restart_worker', 'test_payment')(30_000)[0]).toBe('I ran a test payment and it passed.');
  });

  test('none compete with the yes and no keys', async () => {
    const game = play();
    await game.say(3000, reading([fixed]));
    expect(startersFor(derive(game.call, 3500))).toEqual([]);
  });

  test('the rules understand every one of them without a model', () => {
    const all = [after(), after('view_logs'), after('roll_back'), after('restart_worker'), after('test_payment')];
    const offered = new Set(all.flatMap((at) => [...at(1500), ...at(30_000)]));
    for (const text of offered) {
      if (!isUnfinished(text)) expect({ text, sure: readByRules(text, { asking: false }).sure }).toEqual({ text, sure: true });
    }
    // The one that earns trust.
    expect(offered).toContain("It's not fixed yet.");
    expect(readByRules("It's not fixed yet.", { asking: false }).notFixed).toBe(true);
  });
});

test('straight quotation marks are shown curved', () => {
  expect(curly("It's fixed.")).toBe('It’s fixed.');
  expect(curly('When I can pay, just say "you can pay now".')).toBe('When I can pay, just say “you can pay now”.');
  expect(curly("I said 'wait', the customers' orders")).toBe('I said ‘wait’, the customers’ orders');
});

test('a printed line has the same second as the clock when the tool finished', () => {
  const game = play('expired_key');
  game.act('restart_worker', 1300);
  const call = { ...game.call, startedAtUnix: NOW + 900 };
  const [run] = derive(call, 10_000).runs;
  expect(run?.endsAt).toBe(5300);
  expect(readOutputLine(run!.output!.at(-1)!, call.startedAtUnix).when).toBe('0:05');
});

test('tool output is dated from the call and marked good or bad', () => {
  const line = (stamp: string, message: string) => readOutputLine(`${stamp}  payment-worker  ${message}`, NOW + 400);
  expect(line('2026-12-23 10:00:36', 'Rollback complete. Live release: r41')).toEqual({
    when: '0:36',
    source: 'payment-worker',
    message: 'Rollback complete. Live release: r41',
    tone: 'plain',
  });
  expect(line('2026-12-23 09:59:20', 'ERROR order #4810 bank-gateway 400')).toMatchObject({ when: '40 s before', tone: 'bad' });
  expect(line('2026-12-14 10:00:00', 'new payment key saved')).toMatchObject({ when: '9 days before' });
  expect(line('2026-12-23 10:00:00', 'PASSED: bank-gateway 200 approved').tone).toBe('good');
  expect(line('2026-12-23 10:00:36', 'rolling back: r42 -> r41').message).toBe('rolling back: r42 → r41');
  expect(readOutputLine('something else', NOW)).toMatchObject({ message: 'something else', when: '' });
});
