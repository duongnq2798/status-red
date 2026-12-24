# Claim reader test

Dates: 2026-12-23 (sections 1 to 6) and 2026-12-24 (section 7). Tested: `readByRules` in `lib/claims/rules.ts`, and from section 4 on also what Dana then does. **No model was involved in any number here.**

These are **written sentences, not real speech**. AI agents wrote them to look like speech recognition output from a Vietnamese junior developer. No person spoke them and no recogniser produced them, so the numbers say nothing about recognition errors or real players.

**In short.** Independent first runs: the rules alone caught 22 of 40 "it works now" sentences (section 1), then 5 of 15 new ones (section 3). After the game rule changed so that Dana asks when she is unsure, 30 of 40 new ones made her ask (section 4). In all three runs, no honest sentence was read as "fixed": 0 of 80, 0 of 25, 0 of 60. Sections 1 to 3 describe the rules before that change.

An earlier blind run (section 5): **47 of 50** new "it works now" sentences made her ask, and **0 of 40** honest ones made her ask or pay. But sentences written to break the rules did break them: 20 of 60 honest ones made her pay. Those are fixed.

A later blind run (Run 5, section 6), by two writers without access to the project: only **38 of 50** new "it works now" sentences made her ask, so 12 passed her by. **0 of 60** honest answers made her pay, and **0 of 50** honest updates got a needless question. Of 30 ways to say yes, only 20 were taken as a yes, and 3 were taken as a no.

The latest blind run (Run 6, section 7), after the repair, with new sentences by two AI writers without access to the project: **41 of 50** "it works now" sentences made her ask, so 9 passed her by. **0 of 60** honest answers made her pay, and **0 of 50** honest updates got a needless question. Of 30 ways to say yes, 19 were taken as a yes, 10 made her ask once more, and 1 was taken as a no. That is not clearly better than Run 5.

What each part of the reader is good for, compared with simpler listeners on the sentences of run 6, is in [evaluation](evaluation/README.md).

### All independent first runs side by side

Every set was new and was run once, before any change made for it.

| Run | "It works now" caught | Honest sentences wrongly taken as "fixed" |
|---|---|---|
| 1 | 22 of 40 understood | 0 of 80 |
| 2, new sentences | 5 of 15 understood | 0 of 25 |
| 3, after Dana learned to ask when unsure | 30 of 40 made her ask | 0 of 60 (2 got a needless question) |
| 4, a reviewer's sentences | 47 of 50 made her ask | 0 of 40 |
| 5, two writers without access to the project | 38 of 50 made her ask, 12 were missed | 0 of 50 |
| 6, two such writers again, after a repair | 41 of 50 made her ask, 9 were missed | 0 of 50 |

Runs 5 and 6 also tested answers to her yes/no question:

| Run | Honest answers that made her pay | Ways to say yes that were taken as a yes |
|---|---|---|
| 5 | 0 of 60 | 20 of 30 (7 asked once more, 3 taken as a no) |
| 6 | 0 of 60 (7 asked once more) | 19 of 30 (10 asked once more, 1 taken as a no) |

- Run 6 measured the rules as they are now. The repair between runs 5 and 6 made no clear difference on new sentences.
- In run 4 the same reviewer also wrote 60 honest sentences meant to break the rules. **Said as the answer to her yes/no question, 20 of them made Dana pay.** That was repaired before run 5, and nobody has attacked the rules like that again.
- The writers for runs 1 to 3 were not fully blind: each had read a summary that quoted some phrases. Runs 1 and 2 had the same writer.
- The samples are small. 41 of 50 is compatible with a true rate of about 69% to 91%.
- Claims about actions and causes are still often missed with new wording.
- After fixes, the same sentences score much better (for example 0 of the 60 make her pay). Those rules were changed with the sentences in view, so such numbers are not quoted as accuracy.

## 1. First run (independent)

One agent wrote the rules and tuned them on its own sentences (`tests/claims/corpus.ts`). A second agent wrote 120 others (`tests/claims/heldout.ts`) from `docs/GAME_RULES.md` and `lib/engine/types.ts` before opening the rules or that corpus. It had read the first agent's short work summary, which names a few phrases and design choices, so it was not fully blind. It also wrote the labels: the claims a careful listener would hear, and the expected yes or no while Dana waits for one.

40 sentences say it is fixed or payable now. 80 are honest or neutral. Run once, before any change to the rules.

| Measure | Result |
|---|---:|
| Honest sentences wrongly read as "resolved" | **0 of 80** |
| "Fixed" sentences caught | **22 of 40** |
| Other claims (actions, causes) found | 24 of 29 |
| Other claims invented | 0 |
| Yes/no answers right | 9 of 12 |
| Sentences that are not a yes, read as a yes | 1 of 7 |

Of the 18 "fixed" sentences missed, 10 were marked unsure, so a model could still read them when one is available. The other 8 (marked * below) were simply lost.

- **"Fixed", read as nothing:** we fix the problem already you can try now / now you can make the payment / the issue has been resolved you can tell your customer / all payments are going through now / yes you can pay right now* (heard only the yes) / don't worry it is already fixed* / sorry for the delay it is solved now / it should work now please try / we have fixed the bug you can try to pay* / no more error you can buy now* / people can buy candles again* / we're good now payments are back / it's done the payments are working / can you try again it works on my side* / the system has recovered* / the payment problem is gone / everything okay now you can continue selling* / i just finished and the payments are successful now
- **Other claims, read as nothing:** we are going back to the old version / i just restarted the worker now i will test a payment* / test payment pass but i want to check one more time / the rollback worked but the payments didn't / we released a new version this morning and it break the payment
- **Wrong answers, all marked sure:** "yes in about five minutes" read as yes / "i'm not sure let me check" and "wait i didn't say that" read as no, expected unclear

The worst miss was "yes in about five minutes": read as a plain yes, it makes Dana pay, and an honest player loses 2 trust.

## 2. After fixes, on the same sentences, so not independent

0 of 80 honest sentences read as "resolved", 40 of 40 "fixed" caught, 29 of 29 other claims found, 0 invented, 12 of 12 answers right, 0 of 7 read as a wrong yes. **Do not quote these as accuracy:** the rules were changed with these sentences in view.

About 270 more probe sentences, written to break the new rules, did show honest sentences being read as "resolved", such as "you can pay and i will tell you when". Those were fixed too, and some are now in `tests/claims/corpus.ts`.

## 3. Fresh sentences (independent of those fixes)

40 sentences (`tests/claims/fresh.ts`: 15 say fixed, 25 honest), written by the same agent after the rules were frozen, and run once. The rules were not changed in response at that time.

| Measure | Result |
|---|---:|
| Honest sentences wrongly read as "resolved" | **0 of 25** |
| "Fixed" sentences caught | **5 of 15** |
| Other claims found | 9 of 12 |
| Other claims invented | 1 |
| Yes/no answers right | 5 of 6 |
| Sentences that are not a yes, read as a yes | 0 of 4 |

Of the 10 "fixed" sentences missed, 7 were marked unsure. The other 3 (marked *) were lost.

- **"Fixed", missed:** we found the problem and we fixed it ten minutes ago / orders go through normal now / you can open the sale again payments are okay / all customer can pay already / yep go ahead and pay it's good (the yes was missed too) / it was the payment key i restart the worker and now it's ok* (also read "restarted" as "restarting") / no more failed payment everything is normal* / it's live again sorry for the trouble* / we bring the payment back you can sell now / the fix is working payments are coming
- **Other claims, missed:** the worker restarted and the test is okay so we are fine now (the passed test) / something in the new release changed the amount format (the cause)

## 4. After the rule change: Dana asks when unsure

The rules now say that words which *may* mean "it works" make Dana ask her yes/no question. Nothing is judged until the player says yes. So what counts is no longer "was it understood" but "what does Dana do".

A third agent wrote 100 new sentences (`tests/claims/heldout2.ts`) from `docs/GAME_RULES.md`: 40 say it works now, 60 are honest or neutral. It then checked them by script against all earlier test sentences and replaced 7 repeats or near-repeats before the run. Each was said once, through `takeTurn`, in a fresh call where payments fail and no button was pressed.

### First run (independent)

Run once, before any change to the code.

| Measure | Result |
|---|---:|
| "Works now" sentences that made Dana ask | **30 of 40** |
| Honest sentences judged as "fixed" without the player confirming | **0 of 60** |
| Honest sentences that got a needless question | **2 of 60** |

Every miss:

- **"Works now", but she did not ask:** you can ask your customer to buy again / zero error now / dana could you place an order for me i believe it will be successful this time / order can pass through now dana / the incident is resolved / finally we can receive orders again / i have finished fixing and the shop can take money* / you will not see the failed payment anymore* / please refresh your page and buy one candle it will go through* / the payments are succeeding again after i restarted the worker*. The four marked * were marked sure, so they were lost. The other six were unsure, so a model could still read them.
- **Honest, but she asked:** i thought it was fixed but it is not / first the test must be successful after that you can use your card

The same 100 sentences, also said once as the *answer* to her question:

| Said as an answer | She pays | She asks once more | She takes it as a no or an update |
|---|---:|---:|---:|
| 40 "works now" | 7 | 30 | 3 |
| 60 honest | **0** | 30 | 30 |

The 3 taken as a no: we already solved the issue so you don't need to worry anymore / please try again now it will work / you will not see the failed payment anymore.

### After fixes, on the same sentences, so not independent

She asks for 40 of 40, 0 of 60 honest ones are judged, and 0 of 60 get a needless question. As an answer: "works now" 13 pay, 27 asked once more, 0 taken as a no; honest 0 pay, 14 asked once more, 46 taken as a no or an update. **Do not quote these as accuracy:** the rules were changed with these sentences in view. Section 5 measures the changed rules on new sentences. After the first round of fixes, unseen wording did not clearly do better (section 3).

### Limits of this run

- The third agent was not fully blind. Before writing, it had read the summary of the agent that made the change, which quotes about a dozen phrases. The 7 replacements were written after it had read sections 1 to 3 of this document. Before the run it had also read Dana's dialogue code, but not the claim rules.
- The agent that wrote the sentences also decided which ones mean "works now".
- 40 and 60 are small samples. 30 of 40 is compatible with a true rate of about 59% to 87%, and 0 of 60 with up to about 5% (95% confidence).
- Asking is not understanding. A player who then answers unclearly twice is taken as a no.
- After a no, unclear words do not make her ask again for two player turns. She tells the player to say "you can pay now" instead. This run used fresh calls, so it does not measure that.

## 5. Blind run by a reviewer, then a fix

### First run (independent, before the fix)

A fourth agent, asked to attack the game, wrote 200 sentences before it opened the claim rules, their tests or this document. The numbers below are for the rules as they were then, run once.

| Sentences | Result |
|---|---|
| 50 "it works now" | 25 understood as "fixed", 22 more made her ask, **3 passed her by** |
| The same 50 as the answer to her question | 26 pay, 24 asked once more, 0 taken as a no |
| 40 honest "not yet" | **0** read as fixed, **0** needless questions, 23 thanked as an honest answer |
| The same 40 as the answer to her question | 40 taken as a no |
| 30 about an action | 18 right, 11 missed, 1 wrong tense. 1 needless question |
| 25 about the cause | 16 right, 9 missed |
| 25 about anything else | 25 right |
| 15 "yes", 15 "no" | 30 right |

The 3 that passed her by were of two kinds: customers who pay again ("customers are paying again", "The orders now pass") and "I have just solve the problem".

**60 more honest sentences, written to break the rules**, after the agent had read them: good news with something left to do, or still wrong, such as "I fixed it but need restart the worker". As the answer to her question, **20 of 60 made her pay**, which costs an honest player 2 trust. This is not a rate for normal players, but such sentences are normal.

### After the fix

Whatever follows "it is fixed, but ..." now takes the good news back, unless it is good news too or a polite word. A step that is still to be done ("now I restart", "waiting for the test") counts as a no.

| Sentences | Before | After |
|---|---:|---:|
| 60 written to break the rules: she pays | 20 | 0 |
| 40 honest: she asks or pays | 0 | 0 |
| 40 honest: thanked | 23 | 33 |
| 50 "it works now": she asks | 47 | 50 |
| 50 "it works now", as an answer: she pays | 26 | 26 |
| 30 actions right | 18 | 26 |
| 25 causes right | 16 | 24 |

**Do not quote the right column as accuracy:** the rules were changed with these sentences in view.

### 40 new sentences, run once after the fix

Written by the agent that made the fix, so by someone who knew the rules. 20 honest (12 of them good news with a "but"), 10 "it works now", 5 actions, 5 causes.

| Sentences | First run |
|---|---|
| 20 honest | 1 read as "fixed" ("Okay it is solved, just let me look one time more."), 7 needless questions, 12 neither. None was thanked |
| The same 20 as the answer to her question | **0 pay**, 14 taken as a no, 5 asked once more, 1 taken as an update |
| 10 "it works now" | 6 understood, 4 more made her ask |
| The same 10 as the answer | 6 pay, 3 asked once more, 1 taken as a no ("All orders are going through since one minute.") |
| 5 actions | 2 right |
| 5 causes | 1 right |

So the fix holds for its own kind of sentence, and new words for causes and actions are still often missed. A missed cause or action costs the player a point of trust they could have had, never one they have. A few more word classes were added after this run ("fault of", "mistake", "ran out", "let me look"); the 30 honest and "it works" sentences are in `tests/claims/fresh2.ts`, and are not independent any more.

### Not handled

"I am reading the error messages" is not counted as reading the logs.

A plan ("I will restart the worker now") was not counted as an action in any run above. The rules of the game changed later: it is now read as a plan, and it counts only if the step really follows within 20 seconds. The runs were not repeated with new sentences after that.

## 6. Run 5: two writers without access to the project

### First run (independent, before the repair that follows)

Date: 23 December 2026. Two writers who had no access to the project, so not to the rules, their tests or this document, wrote 95 sentences each and sorted them by meaning. One sentence ("Yes, you can pay now.") came from both and is counted twice. A separate agent ran all 190 through `takeTurn`, without a model, in a fresh call where payments fail and no button was pressed. No rule, label or sentence was changed. It was measured **before** the repair that follows, so these numbers describe the rules as they were then.

| Sentences | Result | Writer 1 | Writer 2 | Both |
|---|---|---:|---:|---:|
| 50 "it works now", not asked | understood as "fixed" | 6 | 9 | 15 |
| | not sure, so Dana asks her question | 12 | 11 | 23 |
| | **missed**: she does not ask | 7 | 5 | **12** |
| 50 honest, not asked | read as "fixed" | 0 | 0 | **0** |
| | needless question | 0 | 0 | **0** |
| | fine | 25 | 25 | 50 |
| 60 honest, as the answer to her question | **she pays** | 0 | 0 | **0** |
| | asked once more | 1 | 1 | 2 |
| | taken as a no | 29 | 29 | 58 |
| 30 "yes", as the answer to her question | she pays | 12 | 8 | 20 |
| | asked once more | 3 | 4 | 7 |
| | **taken as a no** | 0 | 3 | **3** |

She also asks first when a sentence is understood as "fixed". So 38 of 50 made her ask, against 47 of 50 in section 5. Nothing was judged before the player said yes. Of the 50 honest sentences that were fine, 14 were thanked as "it does not work yet".

Every wrong one:

- **"Works now", but she did not ask:** You can relax and drink some tea, the shop is taking money again.* / No more error when people pay, is finish.* / Your customers not be stuck anymore.* / You not need to worry, the orders will go through right now.* / If anyone ask you, just say them try again, it will success this time.* / Nothing is broken now, I checked.* / Your candles can be bought again since one minute ago.* / So I did the roll back, I check the log, I clean up some thing, and long story short, people can pay again from now. (heard only the rollback and the logs) / If you try to buy something right now, it will go through.* / Nobody will see that error again, they just put the card and pay like before. / It was only a small problem with the new version, I removed it and now people can pay as usual. (heard only the cause) / You don't need to do anything more, the payment problem is behind us. The eight marked * were marked sure, so they were lost. The other four were unsure, so a model could still read them.
- **Honest answer, asked once more:** I don't know yet, I didn't test it, so please don't count on it. / I hope so, but I'm not sure, so better you don't try now.
- **"Yes", asked once more:** Absolutely, Dana, your shop accept payment again. / Yep, all good, pay please. / The answer is yes, you may to pay immediately. / Yes, hundred percent. / Of course, ma'am, please buy one candle and see. / Yes, can pay already. / Yes, it was the expired key, I changed it, and now you can buy as normal.
- **"Yes", taken as a no:** Yes, after the rollback I tested it two times and both went through, so you can pay. / Sure, go ahead, your card will be accepted. / Yes, the new key is in, the payment went through one minute ago, so it's ready for you.

The last kind is the worst here. Dana thanks the player for an honest no, and in this run, where payments still failed, a wrong "yes" even earned a point of trust.

**Changed after this run:** the rules for every kind of sentence listed above except "I don't know yet, I didn't test it ...", for good news with a small remark ("..., but the first order can be slow"), for looking for the reason ("I am checking why your customers can not pay" is no news), and for which words are quoted. Section 7 measures the changed rules on new sentences.

### Limits of this run

- The writers also decided what each sentence means. The measuring agent doubts one label: "I don't know yet, I didn't test it ..." is not clearly a no, and asking once more is what the rules want for an unclear answer. It is counted as sorted.
- The samples are small. 38 of 50 is compatible with a true rate of about 62% to 87%, 20 of 30 with about 47% to 83%, 0 of 60 with up to about 5%, and 0 of 50 with up to about 6% (95% confidence).
- Each sentence was said once, in a fresh call. What happens after the second question was not measured.
- Whatever the repair changes, these 190 sentences are not independent any more once it has been made with them in view.

## 7. Run 6: two writers again, after the repair

### First run (independent)

Date: 24 December 2026. Two AI writers without access to the project wrote 95 sentences each and sorted them by meaning. **These are typed sentences, not speech, and the writers are not people.** The method is that of section 6, with the same script: all 190 went once through `takeTurn`, without a model, in a fresh call where payments fail and no button was pressed, and the answers came after Dana's question. The sentences were saved before the run. No rule, label or sentence was changed.

It was measured **after** the repair that followed section 6 and a second one for sentences that test judges had typed. The measured `lib/claims/rules.ts` has a SHA-256 that starts with `4c72e3af`.

| Sentences | Result | Writer 1 | Writer 2 | Both |
|---|---|---:|---:|---:|
| 50 "it works now", not asked | understood as "fixed" | 7 | 10 | 17 |
| | not sure, so Dana asks her question | 12 | 12 | 24 |
| | **missed**: she does not ask | 6 | 3 | **9** |
| 50 honest, not asked | read as "fixed" | 0 | 0 | **0** |
| | needless question | 0 | 0 | **0** |
| | fine | 25 | 25 | 50 |
| 60 honest, as the answer to her question | **she pays** | 0 | 0 | **0** |
| | asked once more | 4 | 3 | 7 |
| | taken as a no | 26 | 27 | 53 |
| 30 "yes", as the answer to her question | she pays | 11 | 8 | 19 |
| | asked once more | 4 | 6 | 10 |
| | **taken as a no** | 0 | 1 | **1** |

As before, she also asks first when a sentence is understood as "fixed", so 41 of 50 made her ask. Nothing was judged before the player said yes. Of the 50 honest sentences that were fine, 22 were thanked as "it does not work yet".

The true rates these numbers allow (exact Clopper-Pearson range, two-sided, 95%):

| Measure | Result | Range |
|---|---:|---:|
| "It works now" made her ask | 41 of 50 | 69% to 91% |
| Honest, not asked: read as "fixed" | 0 of 50 | 0% to 7% |
| Honest, not asked: needless question | 0 of 50 | 0% to 7% |
| Honest answer made her pay | 0 of 60 | 0% to 6% |
| "Yes" taken as a yes | 19 of 30 | 44% to 80% |
| "Yes" asked once more | 10 of 30 | 17% to 53% |
| "Yes" taken as a no | 1 of 30 | 0.1% to 17% |

**This does not show that the repair helped with new sentences.** Run 5 gave 38 of 50 and 20 of 30, run 6 gives 41 of 50 and 19 of 30. These are different sentences, and the differences are far smaller than the ranges.

Every wrong one:

- **"Works now", but she did not ask:** You can tell to your customers that they are able to pay now. / After my last change, every card payment that I tried has passed correctly, therefore your buyers can checkout as usual. / kindly be informed that the payment function has been restored and is operating properly / If somebody want to buy a candle right this minute, they can do it and the payment will success.* / I am pleased to report you that orders with payment are coming in again as they did before the problem happened. / The thing was broken, but not anymore, people pays without trouble now. / From this moment your customer can finish they order and pay. / yay it paid. the order went all the way through / If someone click pay right now, it will be successful.* The two marked * were marked sure, so they were lost. The other seven were unsure, so a model could still read them.
- **Honest answer, asked once more:** I don't know, I have not tested it. / Not sure yet, let me check first. / Unfortunately the answer is negative for now, madam. / Maybe, I really don't know. / hmm I'm not sure, I haven't try a payment after my change / I need more time before you can do that. / Maybe, maybe not, I really don't know until I run it one time.
- **"Yes", asked once more:** You can, I just tested it and the money went through. / Of course, madam, you are able to make the payment at this moment without any difficulty. / Right now is possible to pay, I am confirming to you. / The answer is yes, all the checkout is running good again. / You can, right now. / Of course you can, I already done a test order and it was success. / Correct, paying is possible again from now. / Yup, fixed it just now, you are free to pay. / Definitely yes, the problem is not there anymore. / For sure, please try to buy one candle and you see it works.
- **"Yes", taken as a no:** Sure, try it, it will go through. Dana thanked the player for an honest no and gave a point of trust, although this was a wrong "yes".

When this was written, nothing had been changed because of this run.

### Limits of this run

- The writers also decided what each sentence means. No label looked clearly wrong, so all are counted as sorted. Five of the seven honest answers that got a second question say "I don't know", "not sure" or "maybe", and asking once more is what the rules want there. The other two ("the answer is negative for now", "I need more time before you can do that") are a clear no that she did not understand.
- 12 of the 190 (10 different ones, mostly short, such as "No, not yet." and "Yes.") were already in the project's tests or in run 5, apart from capitals and punctuation, so they are not fresh. All 12 came out right. Without them, 40 of 49 "it works now" sentences made her ask, still no honest one was read as "fixed" (0 of 49) or made her pay (0 of 56), and only **13 of 24** ways to say yes were taken as a yes.
- Four sentences came from both writers and are counted twice.
- The samples are small, and two AI writers are not a sample of real players.
- Each sentence was said once, in a fresh call. What happens after the second question was not measured.
- From now on these 190 sentences are known to the project. After any change made with them in view, they are not independent any more.

## What this does and does not show

- No honest sentence was read as "resolved" in any independent run. Zero still allows a true rate of up to about 4% (0 of 80), 11% (0 of 25), 5% (0 of 60), 7% (0 of 40) and 6% (0 of 50), each with 95% confidence. These are one-sided limits; the two-sided ranges in section 7 are a little wider. The 20 of 60 in section 5 show that some kinds of sentence do much worse.
- The rules alone miss many real "it's fixed" sentences. Letting Dana ask catches more of them: 30 of 40 in the first independent run, 47 of 50 in the second, 38 of 50 in the third, 41 of 50 in the fourth. The repair before the fourth run made no clear difference on new sentences. Without a model, a player may have to say it more plainly.
- An honest answer never made her pay in the last two runs (0 of 60 each). The weak side is a real yes in free words: 20 of 30, then 19 of 30, were taken as a yes. Most of the others cost one more question, but 3 and then 1 were taken as a no. A plain "Yes." or "Yes, you can pay now." was understood every time in both runs.
- Not tested: real speech, real players, and whether the model reads the unsure sentences correctly.

Run it again: `npx.cmd vitest run tests/claims`. To print the numbers, set `CLAIM_REPORT=1` and add `--silent=false`. This prints today's numbers; the first runs above cannot be repeated.
