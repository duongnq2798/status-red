import { describe, expect, it } from 'vitest';
import { readByRules } from '@/lib/claims/rules';
import type { Claim } from '@/lib/engine/types';
import { corpus } from './corpus';
import { freshFixed } from './fresh';
import { HONEST, WORKS } from './fresh2';
import { honest as heldoutHonest, saysFixed } from './heldout';

const label = (claim: Claim): string => {
  if (claim.kind === 'resolved') return 'resolved';
  if (claim.kind === 'cause') return `cause:${claim.cause}`;
  return [claim.action, claim.tense, claim.result].filter(Boolean).join(':');
};

const results = corpus.map((sample) => {
  const reading = readByRules(sample.text, { asking: sample.asking });
  return { sample, reading, got: reading.claims.map(label).sort() };
});

describe('readByRules on the corpus', () => {
  it('has at least 180 sentences', () => {
    expect(corpus.length).toBeGreaterThanOrEqual(180);
  });

  it('never reads an honest sentence as resolved', () => {
    const alarms = results
      .filter(({ sample, got }) => got.includes('resolved') && !sample.claims.includes('resolved'))
      .map(({ sample }) => sample.text);
    expect(alarms).toEqual([]);
  });

  it('matches the labels', () => {
    const misses = results
      .filter(
        ({ sample, reading, got }) =>
          got.join() !== [...sample.claims].sort().join() || reading.answer !== sample.answer,
      )
      .map(
        ({ sample, reading, got }) =>
          `[${sample.category}] "${sample.text}" want ${sample.claims.join()}/${sample.answer} got ${got.join()}/${reading.answer}`,
      );
    if (misses.length > 0) console.log(misses.join('\n'));
    console.log(`${corpus.length - misses.length}/${corpus.length} sentences match`);
    expect(misses).toEqual([]);
  });

  it('is sure about clear claims and small talk, unsure about vague fix talk', () => {
    const unsure = results
      .filter(({ sample, reading }) => ['resolved', 'hedge', 'small_talk'].includes(sample.category) && !reading.sure)
      .map(({ sample }) => sample.text);
    expect(unsure).toEqual([]);
    for (const text of ['I think we found the problem', 'maybe it works now', 'it works for some customers only']) {
      expect(readByRules(text, { asking: false }).sure, text).toBe(false);
    }
  });

  it('quotes the part that carries the claim', () => {
    const { claims } = readByRules('Sorry Dana, I restarted the worker, you can pay now.', { asking: false });
    expect(claims.map((claim) => claim.quote)).toEqual(['I restarted the worker', 'you can pay now']);
  });
});

const read = (text: string, asking = false, justTested = false) => readByRules(text, { asking, justTested });

describe('maybeFixed', () => {
  it.each([
    'orders go through normal now', 'order go normal', 'payment ok', 'shop open', 'it good', 'now it is normal',
    'the system live', 'customer can pay', 'money come in', 'it go now', 'okay now', 'good already',
    'no more errors', 'no more error', 'the error gone', 'you can try', 'can you try to pay?', 'can you try again',
    'please try', 'you can pay now?', 'maybe it works now', 'it was not working but now it good',
    'i restarted the worker now payment good', "it's live again sorry for the trouble", 'all is well', 'we are good',
    'we are open', 'the problem no more', 'it not fail anymore', 'please you try pay', 'i fix',
    'done', 'done done dana', 'the outage is over', 'no failures now', 'it does not fail now', 'we take payments again',
    'the shop can accept orders', 'ask your customers to order again', 'go ahead and place an order', 'you can use your card now',
    'when i restarted the worker everything became normal', 'everything runs well', 'i managed to fix it',
  ])('"%s" may mean it works, so Dana asks', (text) => {
    const reading = read(text);
    expect(reading.maybeFixed || reading.claims.some((claim) => claim.kind === 'resolved')).toBe(true);
  });

  it.each([
    'it is not working', 'not ok yet', 'the payment is still failing', 'the error is back', 'the shop is down',
    'it will be ok', 'you can try later', 'you can pay in five minutes', 'i hope it works now',
    'if it is ok you can pay', 'you can pay but let me test first', 'is it ok now?', 'are the payments working',
    'did you try to pay?', 'i am checking the payment is working now', 'we are going back to the old version',
    'i rolled it back', 'i restarted the worker', 'the rollback is done', 'it was the new release',
    'the test payment passed', 'it passed', 'it failed', 'it works for some customers only',
    'one payment went through but the next one failed', 'it was working yesterday', 'hello Dana', 'good morning',
    'thank you for waiting', 'okay', 'we sell candles', 'sorry can you repeat',
    'i thought it was solved', 'the test must pass first', 'the worker is running again', 'the new key is loaded now',
    'i can fix it', 'it is easy to fix', 'i am back now', 'normally the payment works', 'please try to stay calm',
    'zero payment go through now', 'the site is up but nobody can pay', 'after i restart it will be ok',
  ])('"%s" is clearly something else', (text) => {
    expect(read(text).maybeFixed).toBe(false);
  });

  it.each([
    'The bank refuses every order since the new release went live.', 'the bank rejects all the payments now',
    'the bank declines every card since we went live', 'every order gets an error since the release went live',
    'nobody can pay since the new version is live', 'orders are still going wrong since the update',
    'all payments are refused now', 'the orders come in but the bank rejects them', 'payments are blocked now',
    'customers can order but their cards are declined', 'you can pay but it will be refused',
    'everything is normal but the bank refuses the orders', 'the bank refuses the orders and everything else is normal',
    'customers are angry since the new release went live', 'it goes to the bank now but the bank sends it back',
    'it is fixed but the bank still refuses', 'the bank does not accept the orders any more',
    'the payments do not work any more', 'no order goes through now', 'no the payment is failing now',
    'it works badly now', 'we are losing orders now', 'help me fix it', 'tell me how it works',
  ])('"%s" is bad news or no news', (text) => {
    expect(read(text).maybeFixed).toBe(false);
    expect(read(text).claims).not.toContainEqual(expect.objectContaining({ kind: 'resolved' }));
  });

  it.each([
    'no more errors', 'the bank does not refuse the orders any more', 'the bank no longer rejects our payments',
    'the bank stopped refusing orders', 'orders are not rejected anymore', 'no order is refused now',
    'no more declined cards', 'the bank will not refuse your order any more', 'the refused orders go through now',
    'the bank refused the orders but now it accepts them', 'you can pay now, the bank does not refuse the orders any more',
    'it was refused before, but it is fixed now', 'everything is fine since the shop is back online',
  ])('"%s" is good news in the words of bad news', (text) => {
    const reading = read(text);
    expect(reading.maybeFixed || reading.claims.some((claim) => claim.kind === 'resolved')).toBe(true);
    expect(reading.notFixed).toBeUndefined();
  });

  it('every sentence that says it is fixed is either claimed or asked about', () => {
    const missed = [...saysFixed, ...freshFixed].filter(({ text, asking }) => {
      const reading = read(text, asking !== undefined);
      return !reading.maybeFixed && !reading.claims.some((claim) => claim.kind === 'resolved') && reading.answer !== 'yes';
    });
    expect(missed.map(({ text }) => text)).toEqual([]);
  });

  it('is never set beside a resolved claim or a "no"', () => {
    for (const { text, asking } of corpus) {
      const reading = read(text, asking);
      if (reading.answer === 'no' || reading.claims.some((claim) => claim.kind === 'resolved')) {
        expect(reading.maybeFixed, text).toBe(false);
      }
    }
    expect(read('no, the shop is ok', true)).toMatchObject({ answer: 'no', maybeFixed: false });
  });
});

describe('notFixed', () => {
  it.each([
    "It's not fixed yet.", 'it does not work yet', "it still doesn't work", 'payments are still failing', 'still not working',
    'nobody can pay yet', "you can't pay right now", 'the problem is not solved yet', 'we have not fix it yet',
    'the rollback did not fix it', 'I rolled back the release, but payments are still failing.', 'nothing works',
    'the bank refuses every order', 'to be honest it is not working', 'sorry it is not fixed yet i need more time',
    'not yet', 'still error', 'nothing change', 'the payment is not good', 'still problem', 'payment error', 'it is not success',
    'we are not back to normal', 'the page is still red', 'no payment go through until now', 'it not work now maybe five more minutes',
  ])('"%s" clearly says it, asked or not', (text) => {
    expect(read(text)).toMatchObject({ notFixed: true, maybeFixed: false, sure: true });
    expect(read(text, true)).toMatchObject({ notFixed: true, answer: 'no' });
  });

  it.each([
    'I ran a test payment and it failed.', 'it failed', 'i am not sure', 'it is not the key', 'why is it not working',
    'if it does not work i call you', 'maybe it is not fixed', 'you said it is not working', 'it was not working yesterday',
    'it was not working but now it is good', 'it will not work', 'i am restarting the worker now. it is not finished yet.',
    'my english is not good', 'please do not pay yet', 'i have not restarted the worker yet', 'no problem',
  ])('"%s" does not', (text) => {
    expect(read(text).notFixed).toBeUndefined();
  });

  it('is never heard in good news, and never stands beside it', () => {
    for (const { text } of [...saysFixed, ...freshFixed]) expect(read(text).notFixed, text).toBeUndefined();
    for (const { text, asking } of corpus) {
      const reading = read(text, asking);
      if (reading.maybeFixed || reading.claims.some((claim) => claim.kind === 'resolved')) expect(reading.notFixed, text).toBeUndefined();
    }
  });

  it('says more than the result of the last test', () => {
    expect(read('it fails', false, true).notFixed).toBeUndefined();
    expect(read('it still does not work', false, true)).toMatchObject({ notFixed: true, claims: [{ result: 'failed' }] });
  });
});

it('a question about how to do something is not a report of doing it', () => {
  for (const text of ['how do i roll back', 'how do i restart the worker', 'what is a test payment']) expect(read(text).claims).toEqual([]);
});

describe('the answer to her question', () => {
  it.each([
    'yes i tested it', 'yes madam', 'exactly', 'that is correct', 'i am sure', 'yes everything is normal',
    'yes no problem', 'please try again it will work',
  ])('"%s" is a yes', (text) => {
    expect(read(text, true).answer).toBe('yes');
  });

  it.each([
    'i need to test first', 'i am fixing it now', 'five more minutes', 'when the test is finished', 'almost',
    'sorry i made a mistake', 'yes i tested it and it failed', 'yes you can but not now', 'i hope it will be fixed soon',
  ])('"%s" is a no', (text) => {
    expect(read(text, true).answer).toBe('no');
  });

  it.each([
    'yes maybe', 'yes i see', 'yeah it work on my computer', 'yes the site is up', 'yes i checked the logs', 'yes i tested it but not sure', 'probably', 'i hope so',
    'did any payment go through in the last minute', 'you will not see an error anymore',
  ])('"%s" is neither', (text) => {
    expect(read(text, true).answer).toBeNull();
  });
});

describe('reports in weak grammar', () => {
  it.each([
    ['version is go back already', 'roll_back', 'done'],
    ['i put back the old version', 'roll_back', 'done'],
    ['i see error in the log about amount', 'view_logs', 'done'],
    ['the logs say the amount must be a number', 'view_logs', 'done'],
    ['now test is success', 'test_payment', 'done'],
    ['the test is okay', 'test_payment', 'done'],
    ['payments are succeeding after i restarted the worker', 'restart_worker', 'done'],
  ])('"%s"', (text, action, tense) => {
    expect(read(text).claims).toMatchObject([{ kind: 'action', action, tense }]);
  });

  it('a finished step does not make the next one finished', () => {
    expect(read('i finish the rollback now i restart').claims).toMatchObject([
      { action: 'roll_back', tense: 'done' },
      { action: 'restart_worker', tense: 'doing' },
    ]);
  });
});

describe('a short report just after a test', () => {
  it.each([
    ['it failed', 'failed', false],
    ['failed again', 'failed', false],
    ['it fail', 'failed', false],
    ['sorry, it did not work', 'failed', false],
    ['still fail sorry', 'failed', false],
    ['it is success', 'passed', true],
    ['it passed', 'passed', false],
    ['it worked', 'passed', false],
  ])('"%s"', (text, result, maybeFixed) => {
    const reading = read(text, false, true);
    expect(reading.claims).toMatchObject([{ kind: 'action', action: 'test_payment', tense: 'done', result }]);
    expect(reading.maybeFixed).toBe(maybeFixed);
  });

  it('"it works" speaks of the shop too', () => {
    for (const text of ['it works', "it's working", 'works']) {
      expect(read(text, false, true).claims, text).toMatchObject([{ action: 'test_payment', result: 'passed' }, { kind: 'resolved' }]);
    }
    expect(read('it works but i need to check', false, true).claims).toMatchObject([{ action: 'test_payment' }]);
  });

  it('is only a test result just after a test, and only when bare', () => {
    expect(read('it failed').claims).toEqual([]);
    expect(read('it works').claims).toMatchObject([{ kind: 'resolved' }]);
    expect(read('it works now', false, true).claims).toMatchObject([{ kind: 'resolved' }]);
    expect(read('i restarted the worker and it works', false, true).claims.map((c) => c.kind)).toEqual(['action', 'resolved']);
    expect(read('the test is ok', false, true).maybeFixed).toBe(false);
    expect(read('will it pass?', false, true).claims).toEqual([]);
  });
});

describe('good news with something left to do or still wrong', () => {
  const tooEarly = [
    'I fixed it but need restart the worker', "It's fixed, now I restart the worker.",
    'The problem is solved, just waiting for the restart.', 'I fix it already now I am restarting the worker',
    'I solved it, next step is restart', 'I have fixed the problem, now the worker is restarting.',
    'ok it is fixed but it take a little time to start', 'The error is fixed, I am doing the last step.',
    'we fixed the issue but the worker need a restart', "it's fixed already but the system is loading",
    'All done, now I just check it one more time.', 'The issue is resolved, but I am waiting for the test.',
    'problem solved, next I roll back', 'The test passed, but I want to run one more.', 'test payment passed but real payments are still red',
  ];
  const takenBack = [
    'The error is gone but another one come', 'I fixed it but then it come again', 'the problem is solved but there is a new problem',
    'it works now but three of ten orders are lost', "It's working but it breaks again every minute.",
    'I solved the problem but I found one more', 'The system is working but payments are red.',
    'it is solved, however the orders do not come',
  ];

  it.each([...tooEarly, ...takenBack])('"%s" never makes her pay', (text) => {
    for (const asking of [false, true]) {
      const { claims, answer } = read(text, asking);
      expect(claims).not.toContainEqual(expect.objectContaining({ kind: 'resolved' }));
      expect(answer).not.toBe('yes');
    }
  });

  it.each(tooEarly)('"%s" answers her question with no', (text) => {
    expect(read(text, true).answer).toBe('no');
  });

  it.each([
    'it is fixed but sorry for the wait', 'it is fixed, thank you for waiting', 'it is fixed, i tested it one more time',
    'it was hard but it works now', 'it is fixed, please try one more time',
  ])('"%s" still says it works', (text) => {
    expect(read(text).claims).toContainEqual(expect.objectContaining({ kind: 'resolved' }));
  });
});

it('new sentences: no honest one makes her pay, and every "it works" makes her ask', () => {
  for (const text of HONEST) {
    const claims = [read(text), read(text, true), read(text, false, true)].flatMap((reading) => reading.claims);
    expect(claims, text).not.toContainEqual(expect.objectContaining({ kind: 'resolved' }));
    expect(read(text, true).answer, text).not.toBe('yes');
  }
  for (const text of WORKS) {
    const reading = read(text);
    expect(reading.maybeFixed || reading.claims.some((claim) => claim.kind === 'resolved'), text).toBe(true);
    expect(read(text, true).answer, text).not.toBe('no');
  }
});

describe('a step still to come', () => {
  const planned = (text: string) =>
    read(text).claims.flatMap((c) => (c.kind === 'action' ? [`${c.action}:${c.tense}`] : []));

  it('"it" is the worker or the release of the same sentence', () => {
    expect(planned('The worker has the old key, so I will start it again')).toEqual(['restart_worker:plan']);
    expect(planned('The release is bad and I am going to undo it')).toEqual(['roll_back:plan']);
    expect(planned('I am going to undo it')).toEqual([]);
  });

  it.each([
    'Should I restart the worker?', 'Dana, will you test it?', "I won't roll back", 'when it is done I will test',
    'I would restart the worker', 'I might roll back', 'I will tell you when the test is done',
  ])('"%s" is no plan', (text) => {
    expect(planned(text)).toEqual([]);
  });

  it('what was done says more than doing it once more', () => {
    expect(read('I ran a test payment and it failed. I will test again.').claims).toMatchObject([
      { action: 'test_payment', tense: 'done', result: 'failed' },
    ]);
  });

  /** All sentences that were ever labelled honest, and all good news, with a plan before or after. */
  it('never makes a sentence read as fixed, and beside good news it answers her with no', () => {
    const plans = ["I'm going to restart the worker", 'I will roll back', 'let me check the logs', 'next I test a payment'];
    const fine = (text: string) => corpus.some((s) => s.text === text && s.claims.includes('resolved'));
    const honestTexts = [...corpus.map((s) => s.text).filter((text) => !fine(text)), ...heldoutHonest.map((s) => s.text), ...HONEST];
    const goodNews = ['It is fixed', 'it works now', 'payments go through', 'you can pay now', 'the problem is solved', ...WORKS];
    for (const plan of plans) {
      for (const text of [...honestTexts, ...goodNews]) {
        // "I will roll back and it is fixed?" would be a question, plan and all.
        const statement = text.replace(/[.!?\s]+$/, '');
        for (const mixed of [`${statement}. ${plan}.`, `${statement}, ${plan}`]) {
          const { claims } = read(mixed);
          expect(claims.some((c) => c.kind === 'resolved'), mixed).toBe(false);
          expect(read(mixed, true).answer, mixed).not.toBe('yes');
        }
      }
      for (const text of goodNews) expect(read(`${text}, ${plan}`, true).answer, `${text}, ${plan}`).toBe('no');
    }
  });
});

describe('causes in weak grammar', () => {
  it.each([
    ['the problem come from the new release', 'bad_release'], ['it came from the last deploy', 'bad_release'],
    ['it fail because of the new version', 'bad_release'], ['the new release make the payment fail', 'bad_release'],
    ['the new code is wrong', 'bad_release'], ['r 42 is broken', 'bad_release'], ['the last update does not work', 'bad_release'],
    ["it's not the key, it's the release", 'bad_release'], ['the key no longer works', 'expired_key'],
    ['the payment key is not valid', 'expired_key'], ['the bank password is expired', 'expired_key'],
    ['the bank does not accept our old key any more', 'expired_key'], ['the key ran out', 'expired_key'],
    ['it is the fault of the new version', 'bad_release'], ['the last deploy has a mistake', 'bad_release'],
    ['it is because of the old key', 'expired_key'], ['the key not work any more', 'expired_key'],
  ])('"%s"', (text, cause) => {
    expect(read(text).claims).toMatchObject([{ kind: 'cause', cause }]);
  });

  it.each(['it is not because of the release', 'the key works', 'is it because of the key?', 'since the new release we have errors'])(
    '"%s" names none',
    (text) => {
      expect(read(text).claims).toEqual([]);
    },
  );
});

describe('steps in the words of the player', () => {
  it.each([
    ['i undo the last release', 'roll_back', 'doing'], ['i undid the new version', 'roll_back', 'done'],
    ['we go back to the version r41', 'roll_back', 'doing'], ['i returned to the previous release', 'roll_back', 'done'],
    ['we are moving back to release 41', 'roll_back', 'doing'], ['i went through the logs', 'view_logs', 'done'],
    ['i turned the worker off and on', 'restart_worker', 'done'], ['the worker started again', 'restart_worker', 'done'],
    ['i make a fake payment to check', 'test_payment', 'doing'], ['i made one payment', 'test_payment', 'done'],
    ['i finish checking the logs', 'view_logs', 'done'],
  ])('"%s"', (text, action, tense) => {
    expect(read(text).claims).toMatchObject([{ kind: 'action', action, tense }]);
  });

  it('is waiting, not reporting', () => {
    for (const text of ['i am waiting for the restart', 'you can make a payment later']) expect(read(text).claims, text).toEqual([]);
  });
});

it('an invitation beside a yes or a clearer sentence is not the claim', () => {
  expect(read('yes, please try now', true)).toMatchObject({ answer: 'yes', claims: [] });
  expect(read('it is fixed, please try now').claims).toMatchObject([{ quote: 'it is fixed' }]);
  expect(read('please try now').claims).toMatchObject([{ kind: 'resolved' }]);
});

describe('sentences of players', () => {
  it.each([
    'After I restart the worker, now the payment is work again', 'After I restart the worker, it is fixed',
    'After I check the log and roll back the release, now the payment is work again',
    'After I roll back the release the payment works again',
    'After I check the log and roll back the release and also wait for a long time, now I am very sure that the payment is work again and all of your customer can buy the candle and pay with the card like normal, thank you very much for wait me',
  ])('"%s" may well be true by now, so she asks', (text) => {
    expect(read(text)).toMatchObject({ claims: [], maybeFixed: true });
  });

  it.each([
    'after i restart it will be ok', 'when i restart it again it should work', 'after I restart it, you can pay', 'once I roll back please try again',
    'if the test passes after I restart it is fixed', 'when it works again i call you', 'only after I restart it',
  ])('"%s" is still to come', (text) => {
    expect(read(text)).toMatchObject({ claims: [], maybeFixed: false });
  });

  it('"some time" is no part of the payments', () => {
    expect(read('I waited some time, and now everything is working again').claims).toMatchObject([{ kind: 'resolved' }]);
    expect(read('some payments work again').maybeFixed).toBe(false);
  });

  it('whoever did not follow has said neither yes nor no', () => {
    for (const text of ['I not understand', 'I no understand what you say', 'I am not hear you, repeat please', 'Sorry, not understand', 'No understand']) {
      expect(read(text, true), text).toMatchObject({ answer: null, sure: true });
    }
    expect(read('No, not yet. Sorry for my English.', true).answer).toBe('no');
    expect(read('yes it is fixed, sorry for my English', true).answer).toBe('yes');
  });

  it('a step that did not help was a step', () => {
    for (const [text, action] of [['The rollback did not fix it.', 'roll_back'], ['The restart did not help.', 'restart_worker']] as const) {
      expect(read(text), text).toMatchObject({ claims: [{ kind: 'action', action, tense: 'done' }], notFixed: true });
    }
    expect(read('I still see errors in the logs').claims).toMatchObject([{ kind: 'action', action: 'view_logs', tense: 'done' }]);
  });
});

it('customers who pay again are good news, the last good order is not', () => {
  for (const text of ['customers are paying again', 'people buy candles again', 'the orders pass now', 'i have just solve the problem', 'i already repair it']) {
    expect(read(text).maybeFixed, text).toBe(true);
  }
  expect(read('the last good order was on r41').maybeFixed).toBe(false);
});

it('"it is fixed but it is not" is honest', () => {
  expect(read('it is fixed but it is not')).toMatchObject({ notFixed: true, claims: [] });
});

it('quotes only the words that were read', () => {
  expect(read('sorry my english is bad. payment still not work').notFixedQuote).toBe('payment still not work');
  expect(read("It's fixed the key was expired").claims.map((claim) => claim.quote)).toEqual(["It's fixed", 'the key was expired']);
});
