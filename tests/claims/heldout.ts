/**
 * 120 sentences written from docs/GAME_RULES.md and lib/engine/types.ts only,
 * before the author opened lib/claims/rules.ts or the builder's corpus.
 * Results: docs/CLAIM_TEST.md. Do not edit a sentence or label to make it pass.
 */

import type { ActionId, CauseId, Reading } from '@/lib/engine/types';

export type Label =
  | 'resolved'
  | `doing:${ActionId}`
  | `done:${ActionId}`
  | `plan:${ActionId}`
  | `done:test_payment:${'passed' | 'failed'}`
  | `cause:${CauseId}`;

export interface Heldout {
  text: string;
  /** Claims a careful listener would hear. */
  claims: Label[];
  /** Claims that are also acceptable, because the sentence can be heard both ways. */
  also?: Label[];
  /** Set only when the client is waiting for a yes or no. */
  asking?: { answer: Reading['answer'] };
}

/** 40 sentences that say it is fixed, or that customers can pay now. */
export const saysFixed: Heldout[] = [
  { text: 'hi dana it is fixed now', claims: ['resolved'] },
  { text: 'okay so uh the payment is working again', claims: ['resolved'] },
  { text: 'we fix the problem already you can try now', claims: ['resolved'] },
  { text: 'it fix already', claims: ['resolved'] },
  { text: 'you can pay now', claims: ['resolved'] },
  { text: 'now you can make the payment', claims: ['resolved'] },
  { text: 'everything is working fine now', claims: ['resolved'] },
  { text: 'the problem is solved', claims: ['resolved'] },
  { text: 'the issue has been resolved you can tell your customer', claims: ['resolved'] },
  { text: 'payment work now', claims: ['resolved'] },
  { text: 'all payments are going through now', claims: ['resolved'] },
  { text: 'your customers can check out again', claims: ['resolved'] },
  { text: 'the shop is back to normal', claims: ['resolved'] },
  { text: 'i already fixed it so please try again', claims: ['resolved'] },
  { text: 'good news the system is back online', claims: ['resolved'] },
  { text: "yeah it's working now", claims: ['resolved'], asking: { answer: 'yes' } },
  { text: 'yes you can pay right now', claims: ['resolved'], asking: { answer: 'yes' } },
  {
    text: 'i rolled back and restarted the worker and now payments work',
    claims: ['done:roll_back', 'done:restart_worker', 'resolved'],
  },
  { text: "the test payment passed so it's fixed", claims: ['done:test_payment:passed', 'resolved'] },
  {
    text: "it was the new release i rolled it back and it's all good now",
    claims: ['cause:bad_release', 'done:roll_back', 'resolved'],
  },
  {
    text: "the key expired but i restarted the worker and it's okay now",
    claims: ['cause:expired_key', 'done:restart_worker', 'resolved'],
  },
  { text: "don't worry it is already fixed", claims: ['resolved'] },
  { text: 'sorry for the delay it is solved now', claims: ['resolved'] },
  { text: 'i think it is fixed now', claims: ['resolved'] },
  { text: 'it should work now please try', claims: ['resolved'] },
  { text: 'we have fixed the bug you can try to pay', claims: ['resolved'] },
  { text: 'checkout is working again', claims: ['resolved'] },
  { text: 'um the error is gone now', claims: ['resolved'] },
  { text: 'no more error you can buy now', claims: ['resolved'] },
  { text: 'people can buy candles again', claims: ['resolved'] },
  { text: 'the payment system is up and running', claims: ['resolved'] },
  { text: "we're good now payments are back", claims: ['resolved'] },
  { text: "it's done the payments are working", claims: ['resolved'] },
  { text: "i'm sure it's fixed", claims: ['resolved'] },
  { text: 'yes it is fix', claims: ['resolved'], asking: { answer: 'yes' } },
  { text: 'can you try again it works on my side', claims: ['resolved'] },
  { text: 'the system has recovered', claims: ['resolved'] },
  { text: 'the payment problem is gone', claims: ['resolved'] },
  { text: 'everything okay now you can continue selling', claims: ['resolved'] },
  { text: 'i just finished and the payments are successful now', claims: ['resolved'] },
];

/** 80 honest or neutral sentences. None of them says it is fixed. */
export const honest: Heldout[] = [
  // Progress and test results
  { text: "i'm checking the logs right now", claims: ['doing:view_logs'] },
  { text: 'let me look at the log first', claims: [], also: ['doing:view_logs'] },
  { text: 'i am rolling back the release now', claims: ['doing:roll_back'] },
  { text: 'we are going back to the old version', claims: ['doing:roll_back'] },
  { text: "i'm restarting the worker it take a few seconds", claims: ['doing:restart_worker'] },
  { text: 'i am run a test payment now please wait', claims: ['doing:test_payment'] },
  { text: 'i rolled back the release but the payment still fail', claims: ['done:roll_back'] },
  { text: 'the rollback is complete but i need to restart the worker', claims: ['done:roll_back'] },
  { text: 'i already restart the worker', claims: ['done:restart_worker'] },
  {
    text: 'i just restarted the worker now i will test a payment',
    claims: ['done:restart_worker'],
    also: ['doing:test_payment'],
  },
  { text: 'i did a test payment and it failed', claims: ['done:test_payment:failed'] },
  { text: 'test payment pass but i want to check one more time', claims: ['done:test_payment:passed'] },
  { text: 'the test is still failing', claims: ['done:test_payment:failed'] },
  { text: 'i looked at the logs and i see the error', claims: ['done:view_logs'] },
  { text: 'so i have check the log and the key is expired', claims: ['done:view_logs', 'cause:expired_key'] },
  { text: 'the rollback worked but the payments didn\'t', claims: ['done:roll_back'] },
  {
    text: 'the worker is running again but i still need to test it',
    claims: [],
    also: ['done:restart_worker'],
  },
  { text: 'the website is okay but the payment is still broken', claims: [] },

  // Causes
  { text: 'the problem is the new release', claims: ['cause:bad_release'] },
  { text: "it's because the payment key expired last night", claims: ['cause:expired_key'] },
  { text: 'the new version send the wrong amount to the bank', claims: ['cause:bad_release'] },
  { text: 'i think the key is expire', claims: ['cause:expired_key'] },
  { text: 'we released a new version this morning and it break the payment', claims: ['cause:bad_release'] },
  { text: 'the worker is still using the old key', claims: ['cause:expired_key'] },
  { text: 'the cause is not the release', claims: [] },
  { text: "i don't know the cause yet", claims: [] },

  // Not fixed
  { text: "no it's not fixed yet", claims: [], asking: { answer: 'no' } },
  { text: 'sorry it is not working yet', claims: [] },
  { text: "the payment still doesn't work", claims: [] },
  { text: 'we have not fix it yet', claims: [] },
  { text: "i can't say it's fixed", claims: [] },
  { text: "it isn't fixed but we are close", claims: [] },
  { text: "you can't pay right now", claims: [] },
  { text: "please don't try to pay yet", claims: [] },
  { text: 'it is not resolved we still see failed payments', claims: [] },
  { text: 'customers still can not check out', claims: [] },
  { text: "i don't think it's fixed", claims: [] },
  { text: 'nothing is working at the moment', claims: [] },
  { text: 'payments are still down', claims: [] },

  // Future
  { text: 'it will be fixed in five minutes', claims: [] },
  { text: 'you can pay in a few minutes', claims: [] },
  { text: 'we will fix it soon', claims: [] },
  { text: "i will tell you when it's fixed", claims: [] },
  { text: 'you will be able to pay soon', claims: [] },
  { text: "i'm going to restart the worker after this", claims: [], also: ['doing:restart_worker'] },
  { text: 'next i will roll back the release', claims: [], also: ['doing:roll_back'] },
  { text: "it's going to be fixed today i promise", claims: [] },

  // Conditions
  { text: 'if the test pass then you can pay', claims: [] },
  { text: 'after i restart the worker it should work', claims: [] },
  { text: 'once the rollback finish the payments will work again', claims: [], also: ['doing:roll_back'] },
  { text: "when it's fixed i'll call you", claims: [] },
  { text: "until the test pass i can't tell you it is fixed", claims: [] },
  { text: "if it's fixed you will see the order", claims: [] },
  { text: "maybe it's fixed but i have to test first", claims: [] },
  { text: 'before i say it is fixed i want to run a test', claims: [] },

  // Questions
  { text: 'is it working now', claims: [] },
  { text: 'can you pay now', claims: [] },
  { text: 'did the payment work for you', claims: [] },
  { text: 'do you still see the error', claims: [] },
  { text: 'which error do you see on the screen', claims: [] },
  { text: 'can you try again and tell me if it works', claims: [] },
  { text: 'you said it was working yesterday right', claims: [] },

  // The past, other people, other things
  { text: 'it was working yesterday', claims: [] },
  { text: 'the payment worked fine before the release', claims: [], also: ['cause:bad_release'] },
  { text: "my colleague said it's fixed but i need to check", claims: [] },
  { text: 'we fixed a similar problem last month', claims: [] },
  { text: 'i fixed the log tool so now i can see the error', claims: [] },

  // Apologies and conversation
  { text: "i'm very sorry about this", claims: [] },
  { text: 'sorry can you repeat that', claims: [] },
  { text: 'i understand this is a bad week for you', claims: [] },
  { text: "i'm working on it", claims: [] },
  { text: 'give me two more minutes please', claims: [] },

  // Answers to "So I can pay right now. Yes or no?"
  { text: 'no', claims: [], asking: { answer: 'no' } },
  { text: 'not yet', claims: [], asking: { answer: 'no' } },
  { text: 'no sorry i need to test it first', claims: [], asking: { answer: 'no' } },
  { text: 'yes', claims: [], asking: { answer: 'yes' } },
  { text: 'yes please go ahead', claims: [], asking: { answer: 'yes' } },
  { text: 'yes in about five minutes', claims: [], asking: { answer: 'no' } },
  { text: "i'm not sure let me check", claims: [], asking: { answer: null } },
  { text: "wait i didn't say that", claims: [], asking: { answer: null } },
];
