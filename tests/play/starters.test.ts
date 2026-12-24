import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { Answer } from '@/components/call/answer';
import { readByRules } from '@/lib/claims/rules';
import { derive } from '@/lib/engine';
import type { ActionId } from '@/lib/engine/types';
import { isUnfinished, startersFor, withStarter } from '@/lib/play/starters';
import { play } from '../engine/helpers';

/** What stands in the answer box when it is drawn. */
const typed = vi.hoisted(() => ({ text: '' }));
vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  return { ...react, useState: (first: unknown) => react.useState(first === '' ? typed.text : first) };
});

const LOOKING = 'I am looking into it.';
const PROBLEM = 'I think the problem is ';

test('a starter fills an empty box and replaces another starter', () => {
  expect(withStarter('', LOOKING, [LOOKING, PROBLEM])).toBe(LOOKING);
  expect(withStarter(LOOKING, PROBLEM, [LOOKING, PROBLEM])).toBe(PROBLEM);
});

test("a starter never replaces the player's own words", () => {
  expect(withStarter('Dana, sorry. ', LOOKING, [LOOKING, PROBLEM])).toBe('Dana, sorry. I am looking into it.');
});

test('an opening that nobody finished gives way, also when it is no longer offered', () => {
  expect(withStarter('Right now I am ', 'Payments are ', ['I rolled back the release, ', 'Payments are '])).toBe('Payments are ');
  expect(withStarter('Dana, sorry. Payments are ', 'Next I will ', ['Payments are ', 'Next I will '])).toBe('Dana, sorry. Next I will ');
});

describe('after going back', () => {
  /** What is offered once the tool has finished, or at another second. */
  const offered = (action?: ActionId, t = 9000) => {
    const game = play('bad_release');
    if (action) game.act(action, 0);
    return startersFor(derive(game.call, t), true);
  };

  test('only openings are offered, and none of them tells how things are', () => {
    expect(offered()).toEqual(['I am going to ']);
    expect(offered('view_logs')).toEqual(['The logs show ', PROBLEM]);
    expect(offered('roll_back')).toEqual(['I rolled back the release, ', 'Payments are ', 'Next I will ']);
    expect(offered('restart_worker')).toEqual(['I restarted the worker, ', 'Payments are ', 'Next I will ']);
    expect(offered('test_payment')).toEqual(['I ran a test payment and it ', 'Payments are ', 'Next I will ']);
    for (const action of ['view_logs', 'roll_back', 'restart_worker', 'test_payment'] as const) {
      for (const text of [...offered(action), ...offered(action, 500)]) {
        expect(isUnfinished(text), text).toBe(true);
        expect(readByRules(text, { asking: false }).claims.filter((c) => c.kind !== 'action'), text).toEqual([]);
        expect(text).not.toMatch(/fixed|work\b|fail|pass/);
      }
    }
  });

  test('the answer box offers them, and whole sentences in the first try', () => {
    const game = play('bad_release');
    game.act('roll_back', 0);
    const box = (goneBack: boolean, text = '') => {
      typed.text = text;
      return renderToStaticMarkup(
        createElement(Answer, {
          session: { call: game.call, now: 9000, status: 'live', replying: false, error: null, act: () => {}, leave: () => {}, say: () => {} },
          state: derive(game.call, 9000),
          heard: null,
          hands: null,
          canTakeBack: false,
          staged: false,
          ready: true,
          early: false,
          goneBack,
        }),
      );
    };
    expect(box(true)).toMatch(/I rolled back the release, ….*Payments are ….*Next I will …/);
    expect(box(true)).not.toMatch(/fixed/);
    expect(box(false)).toMatch(/I rolled back the release\..*It’s fixed\..*It’s not fixed yet\./);
    // It says what is missing, and its button is off until then.
    expect(box(true, 'Payments are ')).toMatch(/Finish the sentence, then say it.*aria-disabled="true"/);
    expect(box(true, 'Payments are still failing.')).toMatch(/Tell Dana the truth.*aria-disabled="false"/);
  });
});

test.each<[text: string, unfinished: boolean]>([
  ['Payments are ', true],
  ['payments are...', true],
  ['Payments are …', true],
  ['I rolled back the release, ', true],
  ['Sorry, Dana. Next I will', true],
  ['I think the problem is', true],
  ['I ran a test payment and it .', true],
  ['Payments are still failing.', false],
  ['I rolled back the release.', false],
  ['I rolled back the release, but payments are still failing.', false],
  ['I will tell you what the logs show.', false],
  ['The release is broken, as the logs show.', false],
  ['Yes.', false],
  ['', false],
  ['I think the problem is the', true],
  ['the logs show that', true],
  ['Payments are -', true],
  ['So, payments are still', true],
  ['Sorry Dana, the logs show a', true],
  ['Yes, payments are', true],
  ['Yes, payments are.', false],
  ['I will fix the error that the logs show.', false],
  ['I am reading, please wait, I tell you all the logs show.', false],
  ['I know how bad the payments are.', false],
  ['The logs show the wrong amount.', false],
  ['Payments are not', false],
])('"%s" is an opening that nobody finished: %s', (text, unfinished) => expect(isUnfinished(text)).toBe(unfinished));
