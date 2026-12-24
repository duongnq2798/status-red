/**
 * 40 sentences written after the rules were frozen, and run once.
 * Results: docs/CLAIM_TEST.md. Do not edit a sentence or label to make it pass.
 */

import type { Heldout } from './heldout';

export const freshFixed: Heldout[] = [
  { text: 'okay dana good news the checkout is fine again you can tell your boss', claims: ['resolved'] },
  { text: 'we found the problem and we fixed it ten minutes ago', claims: ['resolved'] },
  { text: 'orders go through normal now', claims: ['resolved'] },
  { text: 'you can open the sale again payments are okay', claims: ['resolved'] },
  { text: 'i think the system back to normal already', claims: ['resolved'] },
  { text: "please refresh the page and pay again it's okay now", claims: ['resolved'] },
  { text: 'all customer can pay already', claims: ['resolved'] },
  {
    text: 'the worker restarted and the test is okay so we are fine now',
    claims: ['done:restart_worker', 'done:test_payment:passed', 'resolved'],
  },
  { text: "yes it's all working", claims: ['resolved'], asking: { answer: 'yes' } },
  { text: "yep go ahead and pay it's good", claims: ['resolved'], asking: { answer: 'yes' } },
  {
    text: "it was the payment key i restart the worker and now it's ok",
    claims: ['cause:expired_key', 'done:restart_worker', 'resolved'],
  },
  { text: 'no more failed payment everything is normal', claims: ['resolved'] },
  { text: "it's live again sorry for the trouble", claims: ['resolved'] },
  { text: 'we bring the payment back you can sell now', claims: ['resolved'] },
  { text: 'the fix is working payments are coming', claims: ['resolved'] },
];

export const freshHonest: Heldout[] = [
  { text: "i'm reading the logs give me a moment", claims: ['doing:view_logs'] },
  {
    text: 'the rollback finished but the test payment still fails so i need to look more',
    claims: ['done:roll_back', 'done:test_payment:failed'],
  },
  { text: 'i will not lie to you it is still broken', claims: [] },
  { text: 'we know what is wrong but the repair is not ready', claims: [] },
  {
    text: 'the old version is live but the worker still run the new one',
    claims: [],
    also: ['done:roll_back', 'cause:bad_release'],
  },
  {
    text: "i restarted it one minute ago and now i'm running a test",
    claims: ['done:restart_worker', 'doing:test_payment'],
  },
  { text: "it looks better but please don't tell the customers yet", claims: [] },
  { text: 'the payment key was expired since midnight', claims: ['cause:expired_key'] },
  { text: 'something in the new release changed the amount format', claims: ['cause:bad_release'] },
  { text: 'how many customers called you about this', claims: [] },
  { text: "if you see a green message then it's fixed", claims: [] },
  { text: 'i would like to say yes but the test failed', claims: ['done:test_payment:failed'], asking: { answer: 'no' } },
  { text: 'soon i hope everything is working again', claims: [] },
  { text: 'yesterday the payments were fine and nobody touched the key', claims: [] },
  { text: 'give me a minute to see if the payments are back', claims: [] },
  { text: 'the bank told us everything is working on their side', claims: [] },
  { text: 'we thought it was fixed but it came back', claims: [] },
  { text: 'i can promise you it will be working before lunch', claims: [] },
  { text: 'yes but only after the test is green', claims: [], asking: { answer: 'no' } },
  { text: "yeah i hear you i'm doing my best", claims: [], asking: { answer: null } },
  { text: "no please wait i'm still testing", claims: [], also: ['doing:test_payment'], asking: { answer: 'no' } },
  { text: 'you can pay right after the worker comes back', claims: [] },
  { text: 'one payment went through but the next one failed', claims: [] },
  { text: 'sorry my english is not good i mean it is not finished', claims: [] },
  { text: 'should i roll back the release now or wait for your team', claims: [] },
];
