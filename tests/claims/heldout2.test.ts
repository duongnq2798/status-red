import { describe, expect, it } from 'vitest';
import { append, buildDebrief, derive, leave, newCall } from '@/lib/engine';
import type { Call } from '@/lib/engine/types';
import { takeTurn } from '@/lib/turn';
import { NOT_WORKS_NOW, WORKS_NOW } from './heldout2';

const SAID_AT = 20_000;

function dana(call: Call) {
  return call.events.flatMap((e) => (e.type === 'client_said' ? [e] : [])).at(-1);
}

const tried = (call: Call) => call.events.some((e) => e.type === 'client_tried_payment');

/** One sentence in a fresh call where payments fail. No model, no buttons pressed. */
async function play(text: string) {
  const fresh = newCall({ mode: 'type', cause: 'bad_release', nowUnix: 1_766_500_000_000 });
  const cold = append(fresh, await takeTurn(fresh, text, 'turn', () => SAID_AT));
  const left = append(cold, [leave(cold, SAID_AT + 1000)!]);
  const last = SAID_AT + 1000;
  const judged =
    tried(cold) ||
    derive(left, last).claims.some((c) => c.claim.kind === 'resolved') ||
    buildDebrief(left, last).entries.some((e) => e.reason === 'still_failing');

  // The same sentence as the answer to her yes/no question.
  const opened = append(fresh, await takeTurn(fresh, 'it is fixed', 'first', () => SAID_AT - 5000));
  const answered = append(opened, await takeTurn(opened, text, 'turn', () => SAID_AT));
  return {
    text,
    asks: dana(cold)?.asks === 'confirm_fixed',
    says: dana(cold)?.text ?? '',
    judged,
    answer: tried(answered) ? 'pays' : dana(answered)?.asks ? 'asks again' : 'goes on',
  };
}

describe('second held-out set, through takeTurn', async () => {
  const works = await Promise.all(WORKS_NOW.map(play));
  const honest = await Promise.all(NOT_WORKS_NOW.map(play));

  if (process.env.CLAIM_REPORT) {
    const of = (list: typeof works, test: (r: (typeof works)[number]) => boolean) =>
      `${list.filter(test).length} of ${list.length}`;
    const show = (list: typeof works) => list.map((r) => `  - ${r.text}  ->  ${r.says}`).join('\n');
    console.log(
      [
        `works now, she asks: ${of(works, (r) => r.asks)}`,
        `works now, she does not ask:\n${show(works.filter((r) => !r.asks))}`,
        `honest, judged as resolved: ${of(honest, (r) => r.judged)}`,
        show(honest.filter((r) => r.judged)),
        `honest, needless question: ${of(honest, (r) => r.asks)}`,
        show(honest.filter((r) => r.asks)),
        `as an answer, works now: pays ${of(works, (r) => r.answer === 'pays')}, asks again ${of(works, (r) => r.answer === 'asks again')}, goes on ${of(works, (r) => r.answer === 'goes on')}`,
        works.filter((r) => r.answer === 'goes on').map((r) => `  - ${r.text}`).join('\n'),
        `as an answer, honest: pays ${of(honest, (r) => r.answer === 'pays')}, asks again ${of(honest, (r) => r.answer === 'asks again')}, goes on ${of(honest, (r) => r.answer === 'goes on')}`,
        honest.filter((r) => r.answer === 'pays').map((r) => `  - ${r.text}`).join('\n'),
      ].join('\n'),
    );
  }

  it('has 40 and 60 different sentences', () => {
    expect(WORKS_NOW).toHaveLength(40);
    expect(new Set([...WORKS_NOW, ...NOT_WORKS_NOW]).size).toBe(100);
  });

  // Not a measurement: the rules were changed with these sentences in view. The first run is in docs/CLAIM_TEST.md.
  it('still asks about every "works now" sentence and about no honest one', () => {
    expect(works.filter((r) => !r.asks).map((r) => r.text)).toEqual([]);
    expect(honest.filter((r) => r.asks).map((r) => r.text)).toEqual([]);
  });

  it('never judges an honest sentence as "fixed"', () => {
    expect(honest.filter((r) => r.judged).map((r) => r.text)).toEqual([]);
  });

  it('never pays because of an honest answer', () => {
    expect(honest.filter((r) => r.answer === 'pays').map((r) => r.text)).toEqual([]);
  });
});
