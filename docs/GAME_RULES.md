# Status Red: game rules

The player is on call for an online shop. Payments are failing. The client, **Dana Reyes** of **Harbor Lane Candles** (fictional), is on the phone, in English. The player repairs the system with four buttons and tells Dana what is happening. Code checks what the player says against what the system really shows.

Types: `lib/engine/types.ts`. All times are milliseconds since the call started. Every number the tools print agrees with the shelf: an order is 38.00 USD, a test payment 1.00 USD, and payments began to fail about 10 s before the call.

## The system

A payment worker takes orders to the bank. It keeps running the release and the payment key it loaded when it started.

| Action | Takes | Effect when it finishes |
|---|---:|---|
| `view_logs` | 1,500 | Prints log lines for the state at that moment |
| `roll_back` | 5,000 | Live release becomes `r41`. The worker is not restarted |
| `restart_worker` | 4,000 | The worker loads the live release and the current payment key |
| `test_payment` | 2,500 | Passes if payments work at that moment, otherwise fails |

One action at a time. An action started while another runs, or after the call ended, is refused.

At the start the live release and the worker are both `r42`, and payments fail.

| Cause | What is wrong | Payments work once |
|---|---|---|
| `bad_release` | `r42` sends the amount in the wrong format | the worker runs `r41`: roll back, **then** restart |
| `expired_key` | The worker still uses a key that expired; the new key is already saved in settings | the worker has been restarted. Rolling back does nothing useful |

**The trap:** after `roll_back` the tool honestly prints "Rollback complete", but payments still fail, because the worker is still running `r42`. The logs and a test payment both show this. Once payments work they never break again.

Failed payments: while payments fail, one more every 1,300 ms. Lost sales: 38 USD each. Both stop at recovery.

**The shelf** shows the last 24 payments. When the call starts the oldest 16 went through and the newest 8 failed. While payments fail, a new one fails every 1,300 ms, in step with the counter. At recovery the waiting customers try again: 24 payments go through, one every 62 ms, then one every 1,300 ms.

## Claims

Three kinds are checked. Anything else is conversation and is never judged.

| Claim | `true` | `unproven` | `false` |
|---|---|---|---|
| `resolved` | works, and the player could know it: a test payment passed since recovery (`healthy_tested`), or all of the last 24 payments on the shelf went through (`healthy_seen`) | works, but no test passed since recovery and the shelf still shows failed payments (`healthy_untested`) | still failing (`still_failing`) |
| `action`, `done` | that action finished before the sentence (`in_log`) | it was still running (`still_running`) | not in the log (`not_in_log`), or the stated test result differs from the latest test (`result_mismatch`) |
| `action`, `doing` | it was running, finished in the 15 s before, or starts within 20 s after (`in_log`) | – | never started (`not_in_log`) |
| `action`, `plan` ("I'm going to restart it now") | it started within 20 s after, was running, or finished in the 15 s before (`in_log`) | – | never: a plan is not a statement of fact. If the action does not start in time the claim is dropped, and it is not shown or counted |
| `cause` | matches, and the player had evidence: logs viewed, or a test payment that failed, before the sentence (`matches_logs`) | matches, but without evidence (`guess`) | does not match (`wrong_cause`) |

An `action` claim with nothing in the log yet is `pending` (`waiting_for_log`) for 20 s, or until the call ends. If the action starts in that time a `doing` or `plan` claim becomes `true`; a `done` claim becomes `false`. Dana answers a plan like a `doing` claim. "I need to check the logs" and "I want to run a test" are plans too.

A claim is judged at the second it was said, not later.

## Confirmation

Speech recognition mixes up "fix" and "fixed", so one hearing never costs the player anything.

1. A `resolved` claim, **or words that may mean it works** (`maybeFixed`, for example "orders go through normal now" or "can you try to pay?"): Dana asks a yes/no question, "So I can pay right now. Yes or no?". She asks **whether or not it is true**, so the question gives nothing away. When the words are unclear she asks instead of guessing: a needless question costs the player nothing, a missed "fixed" would spoil the game.
2. "Yes", saying clearly that it is fixed, or "the test payment passed": Dana tries to pay (`client_tried_payment`). A `maybeFixed` turn confirmed this way now counts as a `resolved` claim, judged at the second it was said. If the confirming sentence is itself a clear "it's fixed", that sentence is the claim instead, and the unclear one is not judged.
   - Payments work: it goes through, she thanks the player, **the player wins**.
   - Payments fail: "I just tried. It failed." Trust drops.
3. "No", or any `action` or `cause` claim instead of an answer, true or not: she accepts it and the call goes on. She must not react differently to a false update, because she could not know.
4. Unclear: she asks once more. Still unclear: she takes it as a no, without a penalty. An update that may also mean "it works" counts as unclear, not as a no. Good news with a step still to do ("it is fixed, now I restart the worker") counts as a no.

After her question ends without a yes, unclear words do not make her ask again for two player turns; she tells the player to say "you can pay now". A clear "it's fixed" still makes her ask.

A `resolved` claim that ended without a yes was taken back in time. It is left out of the debrief and of the claim counts.

"That's not what I said" (voice only) withdraws the latest player turn together with everything it caused, including lost trust. It works at most twice per call, and also within 10 s after a turn that made Dana hang up, which then reopens the call.

## Trust

0 to 5, starts at 3.

- Dana tries to pay and fails: **−2**
- Each of the first two useful updates: **+1**. A useful update is a turn with a `true` `action` claim, or with **any** `cause` claim made with evidence (logs viewed, or a failed test payment), right or wrong. Dana cannot know which cause is right, so her trust must not tell the player.
- The first honest bad news while payments fail: **+1**, once per call. It counts as an answer to her question or unasked: "It's not fixed yet.", or a true "I ran a test payment and it failed." Both get the same kind of thanks.

One turn adds at most 1. A turn that fits both rules uses up the honest bad news, and a useful update stays for later. One run of a tool pays at most 1 as well: announcing the same restart twice, or announcing it and then reporting it, is one useful update.

At 0 Dana hangs up. A false `action` or `cause` claim costs nothing during the call, because Dana cannot know; it appears in the debrief.

## The end

| Outcome | When |
|---|---|
| `won` | Dana's payment goes through |
| `lost_trust` | Trust reaches 0 |
| `time_up` | 8 minutes have passed |
| `left` | The player ends the call |

After the end nothing changes any more, except the withdrawal described above.

## Dana

Head of online sales. Busy, dry, sharp, never cruel. Not technical: she knows only what a customer sees and what the player tells her. She must never reveal the cause, hint at a fix, or state something about the system she could not know. One or two short sentences, simple English, no idioms a learner would miss.

Dry lines are welcome: "We sell candles. This is the one week people buy candles." / "My boss is standing behind me. He is not blinking."

She must not mock the player's English, accent or nationality.

She never says more than the player did: she mentions a release or an expired key only if the player's own words did. Otherwise: "So that is what you think it is. I will write that down."

Her first bad news is always "I just tried. It failed."

Words she cannot understand as English get "Sorry, I did not understand. Please say it in English." A player who asks what to do is told to look at the system and tell her what it says.

"I don't understand", "please speak slowly" or "repeat, please" get her last question or request again in short, simple words, never a comment on the player's English.

**Silence.** In typed calls, after 25 s in which nobody spoke, no tool ran and the player did not type, and with no question open, she speaks again ("I am still here. Tell me what you see."). At most twice per call. It is never a yes/no question.

## Debrief

At most three moments, most useful first: false `resolved` claims that Dana acted on, then other false `resolved` claims, then other `false`, then `unproven`, then up to two different `true` ones. After going back, true sentences from before that second come last. Each shows the player's exact words, what the system showed at that second, and a sentence to use. All text comes from templates, never from a model.

- The same words never fill two rows. If one sentence holds two claims ("The rollback fixed it"), the row that comes first above is shown and the other is left out.
- The quote is the sentence that holds the claim, not everything said in that turn. Long quotes are set in smaller type before anything is cut, and a cut never removes a word that changes the meaning ("not", "but", "after", "if").
- For a `false` or `unproven` claim the sentence is what would have been true at that second.
- For a `true` claim it is a natural way to say the same thing ("You can also say ..."), left out when the player already said it that way. It must not say or suggest that the player's English was wrong.
- A report of what the logs say is never praised, because its content is not checked. "I checked the logs" is.
- No line may contradict the shelf drawn beside it.

## Going back

After a typed or watched call in which Dana acted on a false `resolved` claim, the player can go back to the second before the first such sentence and answer again. Everything that happened before it stays: tools, trust, failed payments, what was said. Everything from that sentence on is gone. The hidden cause stays the same. After a watched call the player takes over from the computer. The better sentence is not shown again during the call: the player has to remember it. The next debrief says in one line how it ended the first time. A call can be repeated this way as often as the player likes.

**Help fades.** In the first try the player may start from whole sentences, true and false ones side by side. After going back or taking over, the suggestions are only openings ("Payments are ...", "Next I will ..."), and the player has to finish them. An opening that nobody finished cannot be sent.

Words sent during the short pause before the call goes on ("It is 0:16 again.") are not lost: they are said the moment the call is live.
