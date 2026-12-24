import { describe, expect, it } from 'vitest';
import { readByRules } from '@/lib/claims/rules';
import type { Reading } from '@/lib/engine/types';
import { ANSWERS, NO_NEWS, STILL_NEWS, WORKS } from './repair5';

const fixed = (r: Reading) => r.claims.some((c) => c.kind === 'resolved');
const asks = (r: Reading) => fixed(r) || r.maybeFixed;
/** As in lib/turn.ts: she pays on "yes", never on a claim alone. */
const answer = (text: string) => readByRules(text, { asking: true }).answer;
const cold = (text: string) => readByRules(text, { asking: false });

describe('the kinds of sentence repaired after run 5', () => {
  for (const [kind, { seen, more, honest = [] }] of Object.entries(WORKS)) {
    it(`asks about ${kind}`, () => {
      expect(more.length).toBeGreaterThanOrEqual(5);
      expect([...seen, ...more].filter((text) => !asks(cold(text)))).toEqual([]);
      expect(honest.filter((text) => asks(cold(text)) || answer(text) === 'yes')).toEqual([]);
    });
  }

  for (const [kind, { seen, more, honest = [], no = [] }] of Object.entries(ANSWERS)) {
    it(`answers: ${kind}`, () => {
      expect([...seen, ...more].filter((text) => answer(text) !== 'yes')).toEqual([]);
      expect(honest.filter((text) => answer(text) === 'yes')).toEqual([]);
      expect(no.filter((text) => answer(text) !== 'no')).toEqual([]);
    });
  }

  it('does not count looking for the reason as honest news', () => {
    expect(NO_NEWS.filter((text) => cold(text).notFixed || asks(cold(text)))).toEqual([]);
    expect(STILL_NEWS.filter((text) => !cold(text).notFixed)).toEqual([]);
  });

  it('quotes what was said about the shop, not the invitation', () => {
    const quote = (text: string) => cold(text).claims.flatMap((c) => (c.kind === 'resolved' ? [c.quote] : []));
    expect(quote('It is fixed now, you can try.')).toEqual(['It is fixed now']);
    expect(quote('The payment is working now so your customers can buy.')).toEqual(['The payment is working now']);
    expect(quote('The rollback fixed it, your customer can pay now.')).toEqual(['The rollback fixed it']);
    expect(quote('Everything is okay now, please try again.')).toEqual(['Everything is okay now']);
    expect(quote('It works again and you can buy.')).toEqual(['It works again']);
    expect(quote('You can pay now.')).toEqual(['You can pay now']);
  });
});
