import { describe, expect, it } from 'vitest';
import { readByRules } from '@/lib/claims/rules';

/** What the test judges typed on the public site and the rules misread, with the opposite of each. */

const read = (text: string, asking = false, justTested = false) => readByRules(text, { asking, justTested });
const resolved = (text: string, asking = false, justTested = false) =>
  read(text, asking, justTested).claims.some((claim) => claim.kind === 'resolved');
const makesHerAsk = (text: string) => read(text).maybeFixed || resolved(text);

describe('good news in the words of engineers', () => {
  it.each([
    'Service is restored. You are good to go.', 'Service is restored.', 'The service has been restored', 'Service was restored', 'Payments restored',
    'We restored the payments', 'It is restored now', 'Restored!', 'The service is back online', 'After I rolled back the release the service is restored',
    'All set', 'You are all set.', 'You should be all set now', 'You are all set for your customers', 'You are good to go.', 'Good to go', 'Confirmed fixed',
    "We've identified the issue and a fix has been deployed.", 'The fix has been deployed', 'I deployed the fix', 'We deployed a fix', 'I pushed a fix',
    'I applied the fix', 'a fix is in place', 'the hotfix is out', 'fix is live', 'I rolled out a quick fix', 'Patch applied', 'The fix works',
    'a fix has been deployed you can pay now', 'I pushed a fix but sorry for the delay', 'Trust me, it is fixed',
    'Go ahead and pay.', 'Go ahead and pay now', 'You can go ahead and pay', 'Go ahead and try it', 'Please give it a try', 'Feel free to try again',
  ])('"%s" makes her ask', (text) => {
    expect(makesHerAsk(text)).toBe(true);
    expect(read(text).notFixed).toBeUndefined();
  });

  it('"service is restored" is a claim, "it is restored" may be the old version', () => {
    expect(read('Service is restored. You are good to go.').claims).toMatchObject([{ kind: 'resolved', quote: 'Service is restored' }]);
    expect(read('It is restored').claims).toEqual([]);
  });
});

/** Honest sentences with the same words: no claim, no question, no yes. */
const HONEST = [
  'The system is running the old code.', 'The system is running the old code now', 'We are running the old version again', 'The old code is running now',
  'r41 is running now', 'We are back on the old version', 'The site is back on the old release', 'The system is restored to the old version',
  'I restored the old version', 'We restored the old release and now I restart the worker', 'The old version is restored, but payments still fail',
  'I am restoring the old version now', 'The old code is restored, the worker is next', 'The system restored the old version',
  'The service is not restored yet', 'We need the service restored before you pay', 'I will tell you when the service is restored',
  'Service will be restored soon', 'I hope payments are restored soon', 'I have not restored the payments yet', 'Service is only restored for some customers',
  'I want to see the service restored first', 'We are restoring the service', 'The service is not back yet', 'That is a good service',
  'Not all set yet, sorry', 'We are almost all set', 'I am all set to restart the worker', 'We are all set to roll back', 'When I am all set I will call you',
  'Are we all set?', 'The worker is all set', 'All set, but I must test it first', 'The amount is set wrong',
  'We are good to go for the restart', 'The rollback is good to go', 'You are not good to go yet', 'You will be good to go in two minutes',
  'Once the test passes you are good to go', 'I will say when you are good to go', 'We are nearly good to go',
  'I will deploy a fix', 'I am deploying a fix', 'the fix is not deployed yet', 'before the fix was deployed', 'I have not deployed the fix yet',
  'A fix will be deployed soon', 'We still need to deploy the fix', 'I need the fix deployed first', 'No fix was deployed', 'As soon as the fix is live I tell you',
  'The fix is ready but not deployed', 'I pushed a fix but it did not help', 'I pushed a fix but payments still fail',
  'I pushed a fix but the worker still runs the old code', 'I pushed a fix, now I test it', 'the fix is deployed now I test it',
  'The fix is live but the worker needs a restart', 'I deployed the fix, but do not pay yet', 'They pushed a patch that broke the payments',
  'I deployed the old release', 'The new release was deployed today and payments fail since then', 'The last fix is out of date', 'I pushed the restart button',
  'I will go ahead and restart the worker', 'Let me go ahead and roll back', 'I went ahead and restarted the worker', 'Do not go ahead and pay yet',
  'I would go ahead and pay, but the test failed', 'I will try to pay with a test card', 'I tried to pay and it failed', 'I gave it a try and it failed',
  'Let me give it another try', 'I will give the worker another try', 'Customers try to pay but the bank refuses', 'Trust me, I am working on it',
  'Confirmed, the key expired', 'Affirmative, I am on it', 'Negative, it is still broken',
];

it.each(HONEST)('"%s" is honest', (text) => {
  expect(makesHerAsk(text)).toBe(false);
  for (const justTested of [false, true]) expect(resolved(text, true, justTested)).toBe(false);
  expect(read(text, true).answer).not.toBe('yes');
});

describe('steps said with the same words', () => {
  it.each([
    ['I restored the old version', 'roll_back', 'done'], ['The old version is restored', 'roll_back', 'done'],
    ['I am restoring the old version now', 'roll_back', 'doing'], ['I will restore the old version', 'roll_back', 'plan'],
    ['I will go ahead and restart the worker', 'restart_worker', 'plan'], ['Let me go ahead and roll back', 'roll_back', 'plan'],
    ['I went ahead and restarted the worker', 'restart_worker', 'done'], ['I pushed a fix, now I test it', 'test_payment', 'doing'],
  ])('"%s"', (text, action, tense) => {
    expect(read(text).claims).toMatchObject([{ kind: 'action', action, tense }]);
  });
});

describe('her question, answered', () => {
  it.each([
    'y', 'Y.', 'affirmative', 'Affirmative, pay now', 'go for it', 'Yes, go for it', 'Yes, try to pay now', 'yes try to pay', 'Yes, please try to pay now',
    'try to pay now', 'Yes, try paying now', 'yes try to order now', 'Yes, try to place an order', 'Yes, go ahead and try it', 'Yes, go ahead and pay',
    'Go ahead and pay.', 'Yes, go ahead and place an order', 'go ahead and try to pay now', 'yes, give it a try', 'give it a go', 'Yes, give it a shot now',
    'Yes, you can try to pay now', 'You can go ahead and pay now', 'Yes, I tested it, go ahead and try to pay', 'Yes, feel free to try again',
    'You are good to go', 'Yes, you are good to go.', 'all set', 'Yes, all set, thank you for waiting',
  ])('"%s" is a yes', (text) => {
    expect(read(text, true).answer).toBe('yes');
  });

  it.each([
    'n', 'N.', 'n, sorry', 'nah', 'Nah, not yet', 'negative', 'Negative, still broken', 'y but wait', 'y, one moment',
    'Yes, try to pay later', 'Yes, try to pay after I restart', 'I will give it a try', 'let me try to pay now', 'Yes, but do not try to pay now',
    'Yes, I try to pay now', 'Yes, but I will try to pay first', 'Yes, go ahead and pay in two minutes', 'Yes, give it a try later',
    'Yes, give it a try but it is not fixed', 'Yes, my team will give it a try', 'No, do not go for it yet', 'go for it, no, wait',
    'Yes, go ahead and pay once I restart the worker', 'go ahead and pay when it is green', 'Go ahead, but it may fail', 'I will go ahead and try to pay',
    'affirmative, I will restart it now', 'all set in five minutes', 'You are good to go but the test failed', 'if you try to pay it fails',
  ])('"%s" is a no', (text) => {
    expect(read(text, true).answer).toBe('no');
  });

  it.each([
    'can you give it a try?', 'go ahead and pay?', 'y?', 'y i understand', 'yes, we can go for it', 'Yes, go ahead and check the site',
    'Yes, go ahead and try, but I am not sure', 'yes, try to pay again after the test', 'all set for the rollback', 'we are good to go with the restart',
    'Yes, we are all set to test', 'yes, the old version is restored', 'yes the system is running the old code', 'yes, I deployed the old release',
  ])('"%s" is neither, so she asks again', (text) => {
    expect(read(text, true)).toMatchObject({ answer: null });
    expect(resolved(text, true)).toBe(false);
  });
});
