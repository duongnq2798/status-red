# Status Red

A game in which you repair a candle shop's checkout while the client is on the phone, in English, and code checks what you tell her against what the system shows.

**Play it now, no account, no microphone: [status-red-one.vercel.app](https://status-red-one.vercel.app)**

![The start screen: the heading "Don't say it's fixed until it is" above a shelf of 24 candles, half lit for paid orders and half out for failed ones, with three buttons: Watch a call, Type and Talk](docs/images/landing.png)

## Why it exists

Fixing something is one job. Telling a worried client the truth about it, in a second language, while it is still broken, is another. "It's fixed" is easy to say when a tool has just printed "Rollback complete". This game lets you practise that moment where a wrong sentence costs only game money: you learn to say what you did, what you saw, and what you do not know yet.

Dana Reyes and Harbor Lane Candles are fictional.

## Play it in two minutes

The shelf shows the last 24 payments: a lit candle went through, a smoking one failed. You have four tools: view logs, roll back, restart worker and test payment (keys 1 to 4; press Esc first if you are typing). When you say that it works, Dana asks "Yes or no?" and, on yes, tries to pay. Her trust starts at 3 of 5 and a failed payment costs 2.

1. **Watch a call** (about a minute, no microphone). A scripted call walks into the trap and gets out of it honestly.
2. **Type.** Answer Dana yourself. The cause is chosen at random from two, so what worked last time may not work now.
3. **Go back.** If Dana tried to pay because of a false "fixed", the debrief offers to return to the second before you said it. After a watched call, the button "Take over this call" puts you in the computer's place at that second.

![A red screen: the player's sentence "It's fixed." above Dana's answer "I just tried. It failed.", a candle marked "Payment failed" and her trust down to 1 of 5](docs/images/failed.png)

![The debrief after Dana hung up: the player's words, the shelf at that second, a better sentence ("I rolled back the release, but payments are still failing"), and a button "Go back to 0:08"](docs/images/debrief.png)

## Run it

You need Node.js 22 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000.

| Mode | What it needs |
|---|---|
| Watch | Nothing |
| Type | Nothing. A Claude API key is optional and improves how unclear sentences are read |
| Talk | An Agora project, a public https address, a signing secret and an access code. A Claude API key is optional here too |

To add keys, copy `.env.example` to `.env.local` and fill it in yourself. [docs/VOICE_SETUP.md](docs/VOICE_SETUP.md) explains Talk mode step by step. Talk cannot work on plain localhost, because Agora's servers must be able to call the app. Never commit keys.

## How the truth check works

```mermaid
flowchart TD
    A["Speech or typing"] --> B["Reader rules (code)"]
    B -- "clear, or Dana can simply ask" --> D["Claims and yes/no answer"]
    B -- "unsure, and a key is set" --> C["Claude labels the sentence"]
    C --> D
    D --> E["Event log with timestamps"]
    T["The four tools"] --> E
    E --> F["Simulator: system state at any second"]
    F --> G["Verdict: true, unproven or false"]
    G --> H["Dana's reaction and the debrief"]
```

**Code judges. The model never decides who is right.** Claude may turn an unclear sentence into a label such as "says it is resolved" or "says the worker was restarted". The verdict comes from the event log and the simulator, at the second the sentence was said.

Three kinds of claim are checked: it works now, what you did or are doing, and the cause. Everything else is conversation and is never judged. Speech recognition can mix up "fix" and "fixed", so a single hearing never costs anything: Dana asks her yes/no question first, whether or not the claim is true. The full rules are in [docs/GAME_RULES.md](docs/GAME_RULES.md); the code is in `lib/claims` and `lib/engine`.

## Where Agora and Claude are used

**Agora Conversational AI Engine** carries Talk mode (`lib/server/agent.ts`):

- It joins the call as Dana and detects when the player has finished a thought or interrupts her.
- Speech to text is Deepgram `nova-3` and Dana's voice is MiniMax `speech_2_6_turbo`, both through Agora.
- Its "custom LLM" is our own endpoint, `app/api/voice/llm/chat/completions`. The game answers there; Agora speaks the answer.
- The browser joins with the Agora RTC Web SDK. A player who was misheard can press "That's not what I said" to withdraw a sentence, at most twice per call.

**Claude** (`claude-haiku-5-5`, in `lib/claims/claude.ts`) has two small jobs in Type and Talk, and none in Watch:

- labelling a sentence that the rules are unsure about;
- writing Dana's reply to small talk that no written line covers.

Without a key, or when the model is slow or fails, the game goes on with its rules and written lines. The debrief comes from templates. With a key set, the sentences for these two jobs go to Anthropic. For small talk, some recent lines of the call, Dana's trust and the number of failed payments go with them.

Limits on spending: a voice call lasts at most 8 minutes, at most 3 run at once, there is a daily minute cap (120 by default) and an access code, and the app asks the model at most 3,000 times a day.

## Measured results

From [docs/CLAIM_TEST.md](docs/CLAIM_TEST.md), dated 2026-12-23. These are **written sentences made by AI agents, not real speech**, and no model was involved in any number.

**Independent first runs** (sentences written by an agent other than the one that wrote the rules, run before any change made for them):

| Run | "It works now" caught | Honest sentences wrongly taken as "fixed" |
|---|---|---|
| 1 | 22 of 40 understood | 0 of 80 |
| 2, new sentences | 5 of 15 understood | 0 of 25 |
| 3, after Dana learned to ask when unsure | 30 of 40 made her ask | 0 of 60 (2 got a needless question) |
| 4, a reviewer's sentences | 47 of 50 made her ask | 0 of 40 |
| 5, two writers without access to the project | 38 of 50 made her ask, 12 were missed | 0 of 50 |

Run 5 also tested answers to her yes/no question. None of 60 honest answers made her pay. Of 30 ways to say yes, only 20 were taken as a yes: 7 made her ask once more, and 3 were wrongly taken as a no.

The limits of these numbers:

- Run 5 was measured before the last repair. The rules were changed after it for the sentences it got wrong, and they have not been measured independently again.
- In run 4 the same reviewer also wrote 60 honest sentences meant to break the rules. **Said as the answer to her yes/no question, 20 of them made Dana pay.**
- The writers for runs 1 to 3 were not fully blind: each had read a summary that quoted some phrases. Runs 1 and 2 had the same writer.
- The samples are small. 38 of 50 is compatible with a true rate of about 62% to 87%.
- Claims about actions and causes are still often missed with new wording.

**Not independent:** after fixes, the same sentences score much better (for example 0 of the 60 make her pay). Those rules were changed with the sentences in view, so we do not quote such numbers as accuracy.

## Tests

```bash
npm test
npm run typecheck
```

On 2026-12-24, `npm test` ran 990 tests in 29 files, all passing, with no keys set, and the type check reported no errors. The tests cover the game rules, the claim reader, the local call and the voice server code. They are not a test of a real voice call. `npx vitest run tests/claims` runs the claim sentences alone.

## Known limits

- **Voice:** one short real call so far, on 2026-12-24, with one speaker. The server log shows four spoken sentences and an answer to each, and the speaker reported that every step of a short list worked, "Yes or no?" after "It is fixed now." included. That is a first check, not a measurement. The test with three speakers is written down in [docs/VOICE_TEST.md](docs/VOICE_TEST.md) and has not been run: recognition of different accents, the delay a player notices and the cost per call are unknown.
- No real players have been measured, and whether Claude labels unsure sentences correctly is untested.
- Without a key you may have to say things more plainly.
- One incident with two possible causes, in English only.
- In Watch and Type, Dana uses the browser's own voice, which differs between computers. Nothing depends on sound.
- If your system turns animations off, the game shows still states. Add `?motion=on` to the address to force motion.
- For testing Type mode, `?cause=bad_release` or `?cause=expired_key` in the address chooses the hidden cause.

## Credits

| Package | Licence |
|---|---|
| [Next.js](https://nextjs.org) (`next`) | MIT |
| [React](https://react.dev) (`react`, `react-dom`) | MIT |
| [`@anthropic-ai/sdk`](https://github.com/anthropics/anthropic-sdk-typescript) | Apache-2.0 |
| [`agora-agents`](https://github.com/AgoraIO/agora-agents-ts) | No licence stated in the installed package |
| `agora-rtc-sdk-ng` | MIT |
| [TypeScript](https://www.typescriptlang.org) | Apache-2.0 |
| [Vitest](https://vitest.dev) | MIT |
| `@types/node`, `@types/react`, `@types/react-dom` | MIT |

Indirect packages are listed with their licences in `package-lock.json`. They include `agora-token` (ISC), `caniuse-lite` (CC-BY-4.0) and, through `sharp`, libvips (LGPL-3.0-or-later).

- **Fonts:** Montagu Slab and Encode Sans, SIL Open Font License 1.1, loaded from Google Fonts by `next/font`.
- **Services:** Agora (Conversational AI Engine and real-time audio), Deepgram and MiniMax through Agora, the Anthropic Claude API, and optionally Upstash Redis for shared storage and Vercel for hosting. Each is used under its provider's terms.
- **Pictures and sounds:** the candles, shelf and icons are drawn in code, and the sounds are synthesised in the browser.
- **AI assistance:** AI agents helped build the project and wrote the test sentences described above.
