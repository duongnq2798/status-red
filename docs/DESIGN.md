# Status Red: design

Chosen 2026-12-23 from four working prototypes. **Her shop is the graph.** The client sells candles. Each candle on her shelf is one of the last 24 payments: lit means paid, out and smoking means failed. The wall behind them is dark when nobody can pay and glows when they can. Take the words away and the picture still tells the story.

## What must land

"It's fixed." then "I just tried. It failed.", understood by someone who sees a muted 640 x 360 clip once.

1. The player's sentence stands on the wall, large, in flame yellow, labelled "You, 0:37".
2. Dana: "So I can pay right now. Yes or no?" Two big keys, Yes and No, not yet. Typing works too.
3. On yes, the tools slide down. The label on Dana's own candle reads "Paying $38". A match lights it.
4. Rose light opens across the wall. For about a second you believe it.
5. The light collapses and the wall turns **red** for one to two seconds. This is the only time the wall is red; it earns the name.
6. "I just tried. It failed." lands at nearly full width and knocks the yellow sentence, which dims. The label on the candle reads "Payment failed" with a cross. Two matches of trust burn out: "Dana's trust 2 of 5, down 2".
7. After about three seconds the wall is petrol again and the tools come back **by themselves**. The shelf, with its markers, stays visible throughout, because it is the evidence.

The winning call is the same shot with the other ending: the flame holds, the shelf relights in a wave, the wall turns rose, "It went through."

## Colour

| Name | Hex | Use |
|---|---|---|
| Petrol | `#0C4046` | the wall when payments fail |
| Rail | `#072C31` | shelf edge |
| Red | `#B00F2E` | the wall in the failure beat, and "failed" on light surfaces |
| Rose | `#FFB3BF` | the wall when payments work |
| Counter / key | `#F1F5F4` / `#D9E4E2` | the tools' surface |
| Ink | `#0B2A2E` | text on light |
| Cobalt | `#1E3FD0` | the main action; the better sentence |
| Flame | `#FFE07A` | what the player says, on the dark wall only |
| Leaf | `#0A6846` | "passed" on light surfaces |

Light rings from the edge inwards: `#3C2F55 #7E2F62 #C64B7B #F58AA3 #FFB3BF #FFD0C6 #FFE8B5`. Candle wax: `#A9CF5E #FFD04F #2B50E6 #F2452F #7CCBEA #FBF3E6 #12795A #EF4F93`.

A state is always shown by shape and word too: flame or smoke, tick or cross, "went through" or "failed".

## Type

- **Montagu Slab** 700: Dana's words, headlines, the ways in.
- **Encode Sans** 400 to 750, tabular figures: everything else. The player's own sentences use it at 750, so two voices look like two people.
- No all-caps labels, no monospace. Nothing needed for play is under 16 px. No light weights in tool output.
- Unit `u = min(1vw, 1.6vh)` holds the composition from 1280 x 720 upwards. Below 941 px wide or 461 px high: a stacked layout with fixed sizes, and 12 candles on a phone.

## Screens

**Landing.** Headline "Don't say it's fixed until it is." Under it: "English practice for IT students. Repair a candle shop's checkout while the client is on the phone. When you say it works, she tries to pay." The shelf, half lit and going out, is labelled "Each candle is one of the last 24 payments." Three ways in, each with its own shape: Watch a call (one minute, no microphone), Type, Talk. If voice is not set up, Talk says so and offers Type.

**Call.** Wall with the last exchange in large words; shelf; counter. Beside the shelf, large: "0 of the last 24 payments went through". On the shelf edge, small flags travel left with their candle: "Rollback complete 0:36", "Worker restarted", "You: it's fixed". Failures keep coming after "Rollback complete"; that is the trap, shown and never explained. Counter: four tool keys with real depth, an icon, one plain line saying what each does without hinting at the fix, and a progress fill while running; the newest tool output is the largest; then failed payments, lost sales, five matches for trust; then the answer area. A Transcript button shows every line so far.

- The yellow flag on the shelf uses the player's own words, cut with an ellipsis when long.
- Words on the wall turn dark where the light passes behind them.
- In low windows Dana's last line is repeated above the answer box.
- On a phone, after going back, the answer box comes first.
- On a phone, Dana's candle shrinks at once when the tools return, so it does not cross the words.

**Debrief.** Three columns with headings: "You said", "What the system showed", "Say this instead". The strip above shows the shelf **as it was when the first false "fixed" was said**, if there was one. One line prices it: "Sales lost after 'It's fixed': $874". Then Take another call.

- When going back is offered, it is the main button and the third button is quiet: underlined words only.

## Movement and sound

- Motion answers an action or shows a change of state. Nothing else moves except flames and the next customer.
- Smoke never crosses words.
- Without motion (system setting), every state has a still version and changes are instant. `?motion=on` forces motion, for recording on a computer whose animation effects are off.
- Sounds are synthesised: ring, key, match, decline, success. In Watch and Type, Dana speaks through the browser's own voice. Sound has a clear on/off switch, and nothing depends on it.
- The light and smoke must hold 50 frames per second on an ordinary laptop. Redraw the light only when a candle changes; smoke only for the two newest candles and Dana's.

## Not used

The near-black page, centred headline, pill badge and white button that most current UI kits share. No component kit and no chart library: the shelf is ours. Browser features do the motion.
