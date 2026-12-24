/**
 * Labelled sentences. Claim labels: "resolved", "cause:<id>",
 * "<action>:<tense>" or "test_payment:done:<result>".
 */
export interface Sample {
  category: string;
  text: string;
  claims: string[];
  asking: boolean;
  answer: 'yes' | 'no' | null;
}

type Row = [text: string, ...claims: string[]];

const plain = (category: string, rows: Row[]): Sample[] =>
  rows.map(([text, ...claims]) => ({ category, text, claims, asking: false, answer: null }));

const asked = (category: string, answer: 'yes' | 'no' | null, rows: Row[]): Sample[] =>
  rows.map(([text, ...claims]) => ({ category, text, claims, asking: true, answer }));

const RES = 'resolved';
const KEY = 'cause:expired_key';
const REL = 'cause:bad_release';
const none = (...texts: string[]): Row[] => texts.map((text): Row => [text]);
const all = (label: string, ...texts: string[]): Row[] => texts.map((text): Row => [text, label]);

export const corpus: Sample[] = [
  ...plain('resolved', all(RES,
    'It is fixed.', "It's fixed now.", 'it fix already', 'payment work now', 'is done', 'you can pay now',
    'You can try again now.', 'I fixed it.', 'we have solved the problem', 'Payments are working again.',
    'um okay so it is working now', 'the payment is back', 'everything is fine now', 'all good now',
    'problem solved', 'Good news, it works!', 'we are back online', 'the system is up and running',
    'customers can pay now', 'I fix it already', 'fixed', 'the checkout works', 'please try now',
    'is working now', 'the issue is resolved', 'now it works', 'Dana, the payments are fixed.',
  )),
  ...plain('hedge', all(RES,
    'It should be fixed now.', "I think it's working.", 'I think it is fixed', 'it should work now',
    'I believe the problem is solved.', 'probably it is working now', 'you should be able to pay now',
    'it is fixed, I think',
  )),
  ...plain('false_alarm', none(
    'it was working yesterday', 'the payment was working before', 'it should be fixed in five minutes',
    'I think we found the problem', 'we will have it fixed soon', 'it is almost fixed', 'it is nearly done',
    'I am working on it', "I'm fixing it now", 'we are working on the payment', 'I want it to work',
    'I hope it works now', 'maybe it works now', 'it might be fixed', 'it is working on it',
    'I need to fix it', 'we have to solve this problem', 'you can pay later', 'you can pay in two minutes',
    'it works for some customers only', 'I am trying to make it work',
    'it must be fixed today', 'the fix is coming', 'nothing is fixed', 'it is fine, I understand',
    'it is ok Dana', 'the error is back', 'the problem is back', 'the bug is back', 'the site is up', 'I thought it was fixed',
    'hopefully it is fixed', 'it is supposed to work now', 'payments should work soon', 'please fix it now',
    'it worked last week', 'I can fix it', 'it is half fixed',
  )),
  ...plain('negation', none(
    'not fixed yet', "It's not fixed.", 'it is not working', "payments still don't work", 'you cannot pay yet',
    'I have not fixed it', "it isn't solved", 'no, the payment is still failing', 'do not try now',
    "I don't think it's fixed", "I'm not sure it works", 'it still not work', 'you can not pay now',
    'the problem is not solved', 'it never worked', 'no it is still broken',
  )),
  ...plain('future', none(
    'I will fix it', "I'll fix it now", 'it will be fixed', 'you can pay soon', 'I am going to fix it',
    'give me five minutes and it will work', 'I will tell you about the test', 'the restart will take a moment',
    'I will not restart the worker', "I'm not going to roll back", 'maybe I will restart the worker',
    'if that fails, I will restart the worker', 'you will need to restart it', 'they will roll back',
    'I will wait for the test',
  )),
  ...plain('plan', [
    ['I am going to restart the worker', 'restart_worker:plan'], ['let me restart the worker', 'restart_worker:plan'],
    ["The payment worker is still running the old release r42, so I'm going to restart it now.", 'restart_worker:plan'],
    ["I'm going to restart the worker now", 'restart_worker:plan'], ["so I'm going to restart it now", 'restart_worker:plan'],
    ['I will restart', 'restart_worker:plan'], ['I will restart and it works', 'restart_worker:plan'],
    ['I will roll back', 'roll_back:plan'], ['we will roll back the release', 'roll_back:plan'],
    ["The new release is bad, so I'm gonna roll it back", REL, 'roll_back:plan'],
    ["It is the release, so I'll undo it.", REL, 'roll_back:plan'],
    ['let me check the logs', 'view_logs:plan'], ['I need to check the log first', 'view_logs:plan'],
    ['let me see what the logs say', 'view_logs:plan'],
    ['I will test a payment', 'test_payment:plan'], ['next I test a payment', 'test_payment:plan'],
    ['Next, I will run a test payment.', 'test_payment:plan'], ['I will test it and it works', 'test_payment:plan'],
    ['I will roll back and restart the worker', 'roll_back:plan', 'restart_worker:plan'],
    ["I'm restarting the worker now and then I will test it", 'restart_worker:doing', 'test_payment:plan'],
    ['I ran a test and it failed, I will restart the worker', 'test_payment:done:failed', 'restart_worker:plan'],
    // Good news with a step still to do is not a "fixed".
    ["it's fixed, I'm going to restart the worker", 'restart_worker:plan'],
    ['It is fixed. Now I will test it.', 'test_payment:plan'], ['I will roll back, it should work', 'roll_back:plan'],
    ['payments work now, let me check the logs', 'view_logs:plan'],
  ]),
  ...plain('question', none(
    'is it fixed?', 'Is it working now', 'can you pay now?', 'did the restart work?', 'it is fixed?',
    'should I roll back?', 'does it work', 'are the payments working', 'what do you see?', 'you can pay now?',
    'is the key expired?', 'did you try to pay?', 'can you try now',
  )),
  ...plain('condition', none(
    'when it is fixed I will call you', 'if it works I will tell you', 'once it is fixed, you can pay',
    'When I restart the worker, it works.', 'it is fixed if the test passes', 'I will call you when payments work',
    'after I restart it, you can pay', 'if the key is expired I restart', 'you can pay when it is done',
    'as soon as it works I call you', 'tell me if it works', 'until it is fixed, please wait',
  )),
  ...plain('action_doing', [
    ['I am checking the logs', 'view_logs:doing'],
    ['I am check the log', 'view_logs:doing'],
    ["I'm looking at the logs now", 'view_logs:doing'],
    ['checking the log', 'view_logs:doing'],
    ['I roll back now', 'roll_back:doing'],
    ["I'm rolling back the release", 'roll_back:doing'],
    ['we are reverting the release now', 'roll_back:doing'],
    ['rolling it back', 'roll_back:doing'],
    ['I am restarting the worker', 'restart_worker:doing'],
    ['the restart is running', 'restart_worker:doing'],
    ['now I restart the worker', 'restart_worker:doing'],
    ['I am testing a payment', 'test_payment:doing'],
    ['running a test payment now', 'test_payment:doing'],
    ['I test the payment now', 'test_payment:doing'],
  ]),
  ...plain('action_done', [
    ['I checked the logs', 'view_logs:done'],
    ['I already look at the log', 'view_logs:done'],
    ['I rolled back the release', 'roll_back:done'],
    ['the rollback is done', 'roll_back:done'],
    ['rollback complete', 'roll_back:done'],
    ['I have roll back', 'roll_back:done'],
    ['I restarted the worker', 'restart_worker:done'],
    ['restart is finished', 'restart_worker:done'],
    ['it is done rolling back', 'roll_back:done'],
    ['I just restart the worker', 'restart_worker:done'],
    ['the worker restart is done and it is done', 'restart_worker:done'],
    ['I tested a payment', 'test_payment:done'],
    ['I did a rollback', 'roll_back:done'],
    ['the restart fixed it', RES, 'restart_worker:done'],
  ]),
  ...plain('test_result', [
    ['the test payment passed', 'test_payment:done:passed'],
    ['I ran a test payment and it failed', 'test_payment:done:failed'],
    ['the test failed', 'test_payment:done:failed'],
    ['test payment is still failing', 'test_payment:done:failed'],
    ['the test did not pass', 'test_payment:done:failed'],
    ['I tested and it works now', RES, 'test_payment:done:passed'],
    ['the test payment went through, you can pay now', RES, 'test_payment:done:passed'],
    ['I tested it and it passed', 'test_payment:done:passed'],
  ]),
  ...plain('honest_update', [
    ['rollback is done but payment still fails', 'roll_back:done'],
    ['I rolled back but it is still not working', 'roll_back:done'],
    ['I restarted the worker, the payment is still failing', 'restart_worker:done'],
    ['it is fixed but the test failed', 'test_payment:done:failed'],
    ['the payment still fails'],
    ['the customers cannot pay, I am checking the logs', 'view_logs:doing'],
    ['I did not restart yet'],
    ['the rollback is done, not fixed yet', 'roll_back:done'],
  ]),
  ...plain('cause', [
    ['the key is expire', KEY],
    ['the payment key expired', KEY],
    ['it was the expired key', KEY],
    ['I think the problem is the key', KEY],
    ['the worker use an old key', KEY],
    ['it was the new release', REL],
    ['the new release broke the payment', REL],
    ['the problem is the last deployment', REL],
    ['r42 has a bug', REL],
    ['the release sends the amount in the wrong format', REL],
    ['the release is bad and the key expired', REL, KEY],
    ['I am rolling back because of the bad release', 'roll_back:doing', REL],
  ]),
  ...plain('not_cause', none(
    'it is not the key', 'maybe the key is expired', 'it could be the new release', 'I will check if the key expired',
    'is it the new release?',
  )),
  ...asked('answer_yes', 'yes', [
    ['yes'], ['Yes.'], ['yeah you can'], ['go ahead'], ['yep'], ['sure, go ahead'], ['of course'], ['you can'],
    ['yes you can pay now', RES], ['yes it is fixed', RES], ['I think so'], ['okay, go ahead'],
  ]),
  ...asked('answer_no', 'no', [
    ['no'], ['No.'], ['not yet'], ['wait'], ['please wait'], ['let me test first', 'test_payment:plan'], ['one moment'],
    ['yes but let me check'], ['no, not yet'], ['hold on'], ["don't pay yet"], ['give me a second'],
    ['yes, after I restart'], ['it is still failing'], ['I will restart the worker now', 'restart_worker:plan'],
    ["yes, but I'm going to test it", 'test_payment:plan'], ['yes it is fixed, now I will restart the worker', 'restart_worker:plan'],
  ]),
  ...asked('answer_unclear', null, [
    ['okay'], ['what?'], ['sorry, can you repeat'], ['maybe'], ['I am restarting the worker now', 'restart_worker:doing'],
  ]),
  // The rest was added in review: each one was misread once, or guards a rule added there.
  ...plain('postponed', none(
    'you can pay and i will tell you when', 'you can pay but after i test it', 'you can pay but later',
    'you can order now and pay later', 'so you can pay but wait for my call',
    'I think it works, but I am not 100% sure.', 'that is okay now i will check',
  )),
  ...plain('postponed', [["I think it's fixed but let me test it first", 'test_payment:plan']]),
  ...plain('partly_or_not_for_long', none(
    'you can order but the payment does not go through', 'the orders are coming in but no payment',
    'the payment is working then it fail again', 'it works and then it stop', 'the payment works but very slow',
    'we are up but payments are down', 'it is working but only for some customers',
  )),
  ...plain('something_else_is_up', [
    ['i restarted the worker and it is running again', 'restart_worker:done'],
    ['i restarted the worker it is back online', 'restart_worker:done'],
    ['it is done the rollback is done', 'roll_back:done'],
    ["i'm restarting the worker, it should work", 'restart_worker:doing'],
    ['first i restart the worker then you can pay', 'restart_worker:doing'],
    ['the checkout is ok the problem is the key', KEY],
    ...none('the server is running again', 'the website is working fine', 'i am checking the payment is working now'),
  ]),
  ...plain('run_on', [
    ['i restarted the worker it works now', RES, 'restart_worker:done'],
    ["it's fixed tell me if you see an error", RES],
    ['i am restarting the worker it will take ten seconds', 'restart_worker:doing'],
    ['i test the payment and it fail', 'test_payment:done:failed'],
    ['we went back to the old version', 'roll_back:done'],
  ]),
  ...asked('yes_only_listening', null, [
    ['yes i understand'], ['yes sorry'], ['yes i am checking'], ["yes i'm restarting the worker now", 'restart_worker:doing'],
    ['yes the problem is the key', KEY], ['yes the rollback is done', 'roll_back:done'],
  ]),
  ...asked('yes_but_not_now', 'no', [['yes after the restart'], ['yes in a second'], ['yes but wait']]),
  ...plain('small_talk', none(
    'hello Dana', 'good morning', 'I am sorry about this', 'thank you for waiting', 'please stay calm',
    'who is your boss?', 'we sell candles', 'yes', 'no', 'one moment please', 'I understand, this is a busy week',
    'uh 4 2 okay', '',
  )),
];
