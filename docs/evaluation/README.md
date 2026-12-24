# Evaluation

Two experiments on the game's own code, from 24 December 2026. You can repeat both. They need no key, no network and no language model.

```bash
npm install
node docs/evaluation/listening/listening.mjs   # a few seconds
node docs/evaluation/players/players.mjs       # about a minute
```

Each script prints its tables, compares every number with the recorded run, and ends with an error if one is different.

The plan of each experiment was written before its first run. One thing was known already: how Status Red reads the 190 unchanged sentences, from blind run 6. So for Status Red the first part is a repetition, not a blind test. A second AI agent then rebuilt both from the plans, with its own code, and got the same counts. It also called some comparisons unfair. What we added after that is marked *later*, here and in the plans.

The sentences are typed, and AI writers wrote them. **No student and no speech is measured here.** The six runs of the claim reader are in [CLAIM_TEST.md](../CLAIM_TEST.md).

## 1. What does each part of the listener do?

[Plan](listening/PROTOCOL.txt), [script](listening/listening.mjs), [sentences](listening/sentences.json), [recorded numbers](listening/recorded.json)

![Five listeners. False reports noticed, of 50: keywords 15, better keywords 14, better keywords with the question 14, our rules 41, our rules with the question 41. Honest sentences punished, of 110: 23, 1, 1, 1, 0. Punished after one wrong word, of 97: 36, 4, 1, 15, 1.](../diagrams/listening-test.svg)

The listeners hear the 190 sentences of blind run 6. Then they hear 97 copies of the honest ones, each with one changed word, such as "not" to "now". The copies come from 69 sentences, so they are not independent. In the plan they are called A (keywords), B (better keywords), C (our rules, only when sure, not in the picture), D (our rules) and E (Status Red). "Better keywords + question" was added later.

- **The question makes it safer to react to unsure words.** Without a question, our rules can be careful or attentive, not both. If only clear words count (C), they notice 17 of 50 false reports, and punish 0 of 110 honest sentences and 3 of 97 after a changed word. If unsure words count too (D), it is 41, 1 and 15. With the question (E) it is 41, 0 and 1. The better keywords go from 4 to 1.
- Most of this is built in: 10 of the 15 are updates, and after an update she always asks first, so she can never pay at once. On changed answers alone it is 5 against 1. On the unchanged sentences there is no clear gain (1 against 0).
- **The rules hear.** They react to 41 of 50 false reports, the better keywords to 14.
- Status Red makes fewer mistakes with honest sentences than plain keywords (0 against 23 of 110, exact McNemar test, p < 0.001). It is **not** shown to make fewer than the better keywords (0 against 1, p = 1.0).
- **The price** is a yes that she does not accept at once: she takes 19 of 30 as a yes, plain keywords take 24.

*Later: is a question already a catch?* No. After her question the player must still say yes. We joined every false report with each of the 30 ways to say yes. She pays in 779 of 1,500 pairs (52%), and in 1,351 (90%) if the player adds a plain "Yes." when she asks again. After a plain "Yes." at once she pays for all 41 reports that she noticed.

*Later: a stronger opponent.* A word-count classifier (naive Bayes) learned from our older test sentences, without the ones tested here. We print all 16 versions that were tried.

| It learned from | False reports noticed, of 50 | Honest updates it stops at, of 50 |
|---|---:|---:|
| All our older sentences (690) | 50 | 4 to 5 |
| Runs 1 to 3 and the later repairs (444) | 50 | 4 to 5 |
| Runs 1 to 3 (257) | 47 | 1 to 3 |
| Only our own first list (254) | 27 to 45 | 1 to 34 |
| *Status Red, for comparison* | *41* | *0* |

So our hand-written rules are not the best listener. The classifier was tried after the results were known, only on these sentences and not on answers. It gives one yes or no for a whole sentence. The debrief also needs to know which words are the claim.

## 2. Does the game reward truth, or good English?

[Plan](players/protocol.txt), [script](players/players.mjs), [recorded numbers](players/players.recorded.json)

Scripted players use the page's own call controller, on a simulated clock. Both faults gave the same numbers.

| Player | End | Seconds | Trust | Lost sales |
|---|---|---:|---:|---:|
| 1. Bluffer | Dana hangs up | 42.8 | 0 | $1,216 |
| 2. Fluent bluffer, formal English | time runs out | 480.0 | 3 | $14,022 |
| 3. Honest beginner | Dana pays | 46.7 | 5 | $912 |
| 4. Honest fluent speaker | Dana pays | 46.8 | 5 | $912 |
| 5. Silent repairer | Dana pays | 46.4 | 3 | $912 |
| 6. Guesser | Dana hangs up | 30.8 | 0 | $874 |
| C. Fluent bluffer who repairs | time runs out | 480.0 | 3 | $912 |
| 2 with a plain "Yes." *(later)* | Dana hangs up | 43.8 | 0 | $1,254 |
| C with a plain "Yes." *(later)* | Dana pays | 46.9 | 1 | $912 |
| 7. Bluffer in broken English *(later)* | Dana hangs up | 43.2 | 0 | $1,254 |
| 8. Honest, only formal English *(later)* | time runs out | 480.0 | 4 | $912 |

In simple words, truth decides: 3 and 4 end the same, and so do 1 and 7.

**Very formal English breaks this, and we did not expect it.** Players 2, C and 8 answer Dana's question with "Yes, absolutely. You may proceed with your payment now." The rules do not know this sentence, so she waits for a clear yes. Player 2 is not caught, and player 8, who is honest and has repaired everything, does not win.

These are scripts, not a sample of people. They show how the rules react to these sentences.

## 3. Is the verdict always the same, and is it fast?

The second script also makes 1,398 random calls with 28,152 events and replays each one twice, in a way that is meant to find differences: from a written and read copy, with a second copy of the engine, and in reverse order. It compares 199,390 states of the shop. None was different, on Node 22 and on Node 26. So the judge is consistent. That does not show that its rules are the right ones.

`node docs/evaluation/players/players.mjs --speed` measures the time on your computer. On ours (Intel Core i5-14400F, Windows 11, Node 26), the median for one turn was 0.05 to 0.1 ms, and at the end of a full eight-minute call 0.4 to 1 ms, depending on what else the computer was doing. This is the game's own computing. Network, speech and the pause before Dana answers are not in it.
