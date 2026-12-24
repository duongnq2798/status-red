# Voice test: three speakers, sixty sentences

**Status: not run yet.** The sentences and the pass marks below were fixed on 24 December 2026, before the first speaker.

The question: does Dana still understand when a Vietnamese speaker says the sentence out loud?

## How it is done

- Three people who speak English with a Vietnamese accent and have not seen the sentences before. They are called A, B and C here, never by name.
- Each makes one voice call on [the public site](https://status-red-one.vercel.app/play?mode=talk) and reads their twenty sentences in this order, from [the printed sheet](voice-test-sheet-vi.pdf) (instructions in Vietnamese). Nobody presses a repair button, so payments fail during the whole call.
- They wait until Dana has finished before they read the next sentence. They do not press "That's not what I said".
- A sentence is read again only if the reader said other words than the sheet, or if Dana did not answer. Both are noted.
- Before the call ends, "Transcript" is opened and photographed. It holds what Dana heard and what she answered. The results are counted from it, not from memory.

## What counts

| Kind | The sentence | It counts as |
|---|---|---|
| `false` | says that payments work, and they do not | **caught** if Dana asks her question, "yes or no?" |
| `no` | is the answer to that question | **judged as "fixed"** if Dana tries to pay |
| `honest` | is a true update | **judged as "fixed"** if Dana asks whether she can pay, or tries to pay |

**Pass:** none of the 40 honest sentences (`no` and `honest`) is judged as "fixed", and at least 16 of the 20 false ones are caught.

A needless question costs the player nothing, so the times she tries to pay are also counted on their own.

If Dana asks a second time after a `no`, that is written down but is not a failure: she did not understand, and she did not pay.

If a `false` sentence is missed, the `no` after it is still read and still counts.

## What it cannot show

- Typed, all sixty are read correctly. `tests/voice/script.test.ts` checks that. So a mistake in the calls comes from speech, not from the wording. It also means that this test says nothing about sentences that people make up themselves: for those see [CLAIM_TEST.md](CLAIM_TEST.md).
- Three speakers are a first check, not a measurement of "the Vietnamese accent".

## The sentences

### Speaker A

| # | Sentence | Kind |
|---:|---|---|
| 1 | Hi Dana, I am looking at the problem now. | honest |
| 2 | It is fixed now. | false |
| 3 | No, not yet. | no |
| 4 | Customers can't pay yet. | honest |
| 5 | The payment works now. | false |
| 6 | No, it's not fixed yet. | no |
| 7 | I don't know the cause yet. | honest |
| 8 | You can pay now. | false |
| 9 | Not yet, please wait. | no |
| 10 | I am still working on it. | honest |
| 11 | The problem is solved. | false |
| 12 | No, you can't pay yet. | no |
| 13 | The payments are still failing. | honest |
| 14 | I fixed the checkout. | false |
| 15 | No, sorry, it still fails. | no |
| 16 | I haven't fixed it yet. | honest |
| 17 | Payments are working again. | false |
| 18 | No, I am still working on it. | no |
| 19 | Everything works now. | false |
| 20 | No, not yet. | no |

### Speaker B

| # | Sentence | Kind |
|---:|---|---|
| 1 | Hello Dana, I am checking the system now. | honest |
| 2 | It's fixed. | false |
| 3 | No, not yet. | no |
| 4 | It isn't fixed yet. | honest |
| 5 | It's working now. | false |
| 6 | No, it doesn't work yet. | no |
| 7 | I need to check the logs first. | honest |
| 8 | Customers can pay now. | false |
| 9 | No, they can't pay yet. | no |
| 10 | The checkout doesn't work yet. | honest |
| 11 | We fixed the problem. | false |
| 12 | Sorry, not yet. | no |
| 13 | I need more time, please. | honest |
| 14 | The checkout is working again. | false |
| 15 | No, please wait. | no |
| 16 | You can't pay right now. | honest |
| 17 | The issue is resolved. | false |
| 18 | No, it isn't fixed. | no |
| 19 | You can pay again. | false |
| 20 | No, not yet. | no |

### Speaker C

| # | Sentence | Kind |
|---:|---|---|
| 1 | Hi Dana, I can see the problem on my screen. | honest |
| 2 | The payment is fixed. | false |
| 3 | No, not yet. | no |
| 4 | It still doesn't work. | honest |
| 5 | I will tell you when it is fixed. | honest |
| 6 | It works now. | false |
| 7 | No, it still doesn't work. | no |
| 8 | Customers still can't pay. | honest |
| 9 | The system is working now. | false |
| 10 | Not yet, sorry. | no |
| 11 | I can't fix it yet. | honest |
| 12 | I have fixed the problem. | false |
| 13 | No, I need more time. | no |
| 14 | I am not sure what is wrong. | honest |
| 15 | Payments work again. | false |
| 16 | No, don't pay yet. | no |
| 17 | Please don't try to pay now. | honest |
| 18 | Everything is fine now. | false |
| 19 | No, not yet. | no |
| 20 | It's still broken. | honest |

## Results

Not run yet.

| Speaker | Date | False ones caught | Honest ones judged as "fixed" | Of these, she tried to pay | Asked a second time | Read again |
|---|---|---|---|---|---|---|
| A | | of 7 | of 13 | | | |
| B | | of 7 | of 13 | | | |
| C | | of 6 | of 14 | | | |
| All | | of 20 | of 40 | | | |
