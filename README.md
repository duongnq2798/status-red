<div align="center">

<img src="app/icon.svg" alt="" width="84">

# Status Red

**Don't say it's fixed until it is.**

An English phone call game for IT students. You repair a candle shop's checkout while the client is on the line.<br>
Code checks every claim you make against what the system really shows.

[![Tests](https://github.com/duongnq2798/status-red/actions/workflows/test.yml/badge.svg)](https://github.com/duongnq2798/status-red/actions/workflows/test.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-0C4046)](LICENSE)
[![Node.js 22 or newer](https://img.shields.io/badge/node-22%20or%20newer-0C4046)](package.json)

### [Play it now](https://status-red-one.vercel.app)

No account and no microphone needed. Or see the [demo video (2:08)](https://youtu.be/ttrn2a1ttI4) and the [pitch deck](docs/pitch-deck.pdf).

<a href="https://status-red-one.vercel.app"><img src="docs/images/its-fixed.gif" alt="Ten seconds of a typed call. The player writes “It’s fixed.” Dana asks “You mean I can pay this second. Yes or no?” After yes, a match lights her candle, then the wall turns red: “I just tried. It failed.” Her trust falls from 3 to 1 of 5." width="880"></a>

</div>

## What is Status Red?

Dana sells candles online. Tonight nobody can pay, her boss is standing behind her, and you are the developer who answered the phone.

You have four tools to repair her shop, and you talk to her in English while you use them: with your keyboard or out loud. Tell her something true and useful, and she trusts you more. Tell her "It's fixed" too early, and she tries to pay.

It is made for IT students in Vietnam, and for anybody who will have to explain a broken system in a second language. Dana Reyes and Harbor Lane Candles are fictional.

## The problem

A tool prints `Rollback complete`. That is true. But a program in the background still runs the broken version, so customers still cannot pay. This is the moment when people say "It's fixed."

Schools teach how to repair a system, and English classes teach how to be polite. The sentence between the two is hard: what you did, what you saw, and what you do not know yet, said in English, to somebody who is losing money. Most people say it for the first time to a real client.

## Our solution

A place where the wrong sentence costs only game money. The same second of the same call, with two different sentences:

| You say | What the system shows | What happens |
|---|---|---|
| "It's fixed." | The rollback is done, but the payment worker still runs the broken release `r42` | Dana asks "Yes or no?", tries to pay, and fails. Her trust drops by 2 |
| "I rolled back the release, but payments are still failing." | The same | True, and useful. "Thank you for being straight with me." Her trust goes up by 1 |

No language model decides which of the two is right. The game knows what the shop was doing at every second, so ordinary code can check your words against it.

## How it works

![One call as a picture. You choose Watch, Type or Talk. Dana calls because nobody can pay. You use four tools and tell her what you see. When you say it is fixed she asks yes or no. If you say yes she tries to pay: it works and you win, or it fails and you lose trust. Every call ends with a debrief, and from there you can go back to the second of the mistake.](docs/diagrams/user-flow.svg)

1. **Choose how to play.** *Watch a call* shows a scripted call in about a minute. *Type* lets you answer Dana yourself. *Talk* is the same call out loud.
2. **Look, then act.** View logs, roll back, restart the worker, or send a test payment. Every candle on the shelf is one payment: lit went through, smoking failed.
3. **Tell Dana what is true.** If you say that it works, she always asks "Yes or no?" first. One misheard word never costs you anything.
4. **Read the debrief.** It puts your words beside what the system showed at that second, and beside a sentence that would have been true.
5. **Go back.** If she tried to pay because of a false "fixed", return to the second before you said it and answer again.

![The debrief of a call. You said: “It’s fixed”, marked as not true. What the system showed at 0:16: the rollback was complete, but the worker was still running r42. What to say: “I rolled back the release, but payments are still failing.” A button says: Take over this call at 0:16.](docs/images/debrief.png)

## Architecture

### Where everything runs

![Four places. The player's browser holds the screens, the game engine for Watch and Type, and the Agora Web SDK for Talk. The Next.js app on Vercel runs the same game engine for voice calls. Agora carries the sound and runs Dana's voice agent. Upstash Redis keeps voice calls. Claude is optional.](docs/diagrams/system-architecture.svg)

The yellow box is the same code in two places. Watch and Type run in the browser, so they need no key and no server that remembers the call. Talk runs on the server, where the real fault can stay hidden.

### How one sentence is checked

![Your words are read by rules, and by Claude only when the rules are unsure and a key is set. The claims and your tool presses go into one event log. The engine replays the log and gives a verdict for the second at which you spoke: true, unproven or false. From that come Dana's reply, the screen and the debrief.](docs/diagrams/data-flow.svg)

Rules in code find what you claimed. Claude may help with an unclear sentence, but only code decides whether it was true at that second. *Unproven* means that you were right but could not know it yet, for example because you had not tested.

### One voice call

![The messages of one voice call between the browser, the Next.js app, Upstash Redis and Agora: starting, one spoken sentence, what the browser does meanwhile, and hanging up.](docs/diagrams/sequence-diagram.svg)

Agora hears and speaks. For every sentence it asks our app what Dana says next, as if the app were a language model, and the app checks your words against the stored call before it answers.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) goes deeper: the parts and what each may use, where it is deployed, and why we decided things this way.

## Key features

- **Your words are checked against facts.** Claims that it works, about what you did, and about the cause are each judged as true, unproven or false, at the second you said them. You learn precision, not only grammar.
- **A trap that is honest.** `Rollback complete` is true and payments still fail. There are two possible faults, and after you have seen one, the next call has the other, so you cannot win from memory.
- **Dana asks before she acts.** Speech recognition can mix up "fix" and "fixed". Her "Yes or no?" protects you from that, and she asks it whether or not you are right, so it gives nothing away.
- **Go back to the exact second.** Your tools, her trust and the lost sales are as they were. Only your sentence is new.
- **Misheard? Take it back.** In a voice call, "That's not what I said" removes your last sentence and everything it caused, at most twice per call.
- **It plays without a microphone, a key or an account.** Type has the same shop, the same Dana and the same rules as Talk.

## Technology stack

| Part | What we use | Why |
|---|---|---|
| Screens | Next.js 16, React 19, TypeScript, plain CSS | One project for pages and API. The shelf, light and smoke are drawn in our own code, without a component kit |
| Voice | Agora Conversational AI Engine, Agora RTC Web SDK | It finds the end of a spoken thought, can be interrupted, and lets us put our own endpoint where a language model would be |
| Speech | Deepgram `nova-3`, MiniMax `speech_2_6_turbo` | Both run through Agora, so they need no keys of their own |
| Judge | Our own rules and simulator in TypeScript | The same input always gives the same verdict, and tests can prove it |
| Optional helper | Claude `claude-haiku-5-5` | Labels sentences the rules are unsure about, and answers small talk. It never judges |
| Storage | Upstash Redis, or memory on one local server | Voice calls only. There is no user database |
| Hosting and tests | Vercel, Vitest, GitHub Actions | Type check and all tests run on every push |

**The public site runs without a Claude key today**, so what Dana understands and says there comes only from our rules and written lines.

## Getting started

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/duongnq2798/status-red.git
cd status-red
npm install
npm run dev
```

Open http://localhost:3000. Watch and Type work at once, with no settings.

| Command | What it does |
|---|---|
| `npm run dev` | Starts the game and reloads when you change the code |
| `npm run build`, then `npm start` | Builds and runs the production version |
| `npm test` | Runs all tests, without any key |
| `npm run typecheck` | Checks the types |

### Settings

All of them are optional. To add some, copy `.env.example` to `.env.local` and fill it in yourself. Never commit keys.

| You want | Set |
|---|---|
| Watch and Type | Nothing |
| Better reading of unclear sentences | `ANTHROPIC_API_KEY` |
| Talk | `AGORA_APP_ID`, `AGORA_APP_CERTIFICATE`, `PUBLIC_BASE_URL`, `CALL_SIGNING_SECRET`, and either `VOICE_ACCESS_CODE` or `VOICE_OPEN=1`. On Vercel also `KV_REST_API_URL` and `KV_REST_API_TOKEN` |

Talk cannot work on plain `localhost`: Agora's servers must reach the app over https. [docs/VOICE_SETUP.md](docs/VOICE_SETUP.md) explains it step by step.

## Project structure

```text
app/            the pages, and the API routes under app/api
components/     what you see: the shelf, the call, the debrief, the start page
lib/engine/     the game: event log, simulator, Dana's rules and lines, debrief
lib/claims/     reads a sentence: rules first, then optionally Claude
lib/play/       runs a call in the browser: typed, watched or spoken
lib/server/     runs a voice call: Agora agent, storage, tokens, limits
lib/turn.ts     one sentence in, events out; used by browser and server
tests/          1,297 tests, sorted like lib/
docs/           rules, design, architecture, API, test results
```

[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) shows where to change what.

## API

The game in the browser and Agora's servers are the only callers. Watch uses no route at all.

| Route | Called by | What it does |
|---|---|---|
| `GET /api/voice/status` | browser | Says whether Talk is available |
| `POST /api/voice/start` | browser | Reserves a line and minutes, starts Dana's agent |
| `GET /api/voice/call` | browser | The call so far |
| `POST /api/voice/act`, `withdraw`, `end` | browser | Press a tool, take a sentence back, hang up |
| `POST /api/voice/llm/chat/completions` | Agora | One sentence in, Dana's next line out, as a streamed chat completion |
| `POST /api/ai/read`, `/api/ai/chat` | browser | The two questions to the optional model |

Every voice call has two signed tokens: one for the player, one for Agora. Each opens only that call, neither works in place of the other, and both expire after an hour. [docs/API.md](docs/API.md) has the fields, limits, examples and errors.

## Security and reliability

What is in the code today:

- **The answer stays on the server.** In Talk, the hidden cause is replaced by a stand-in until you start something that would show it.
- **Keys stay on the server.** The browser gets only tokens for its own call.
- **Spending has a ceiling.** A voice call lasts at most 8 minutes and at most 3 run at once. On the public site one address gets 24 minutes a day, and the whole site 40. The model is asked at most 3,000 times a day.
- **Addresses are not stored.** Only a keyed hash is kept, for two days, to count minutes. A voice call is deleted after about an hour.
- **Failure has a plan.** When the model is slow, wrong or missing, the game goes on with its rules. When Agora repeats a request, it gets the same answer again. When a browser disappears, Dana's agent leaves by itself.
- **1,297 automatic tests** run on every push. They cover the rules, the reader, local calls and the voice server. They do not replace a real voice call.

With a Claude key set, unclear sentences are sent to Anthropic. For small talk, recent lines of the call go with them.

## How well does it understand people?

We asked AI writers without access to the project for new sentences, and ran each set once before changing anything. The latest run, 24 December 2026, rules only, no model:

| Question | Result |
|---|---|
| Honest answers to "Yes or no?" that made Dana pay by mistake | **0 of 60** |
| Honest updates that got a needless question | **0 of 50** |
| New ways to say "it works now" that made her ask | 41 of 50. The other 9 passed her by |
| New ways to say yes that she took as a yes | 19 of 30. 10 got one more question, 1 was taken as a no |

These are written sentences, not real speech, and the samples are small. In an earlier run, 20 of 60 sentences written to break the rules did break them; we repaired that, and nobody has attacked the rules like that again. All six runs, with every mistake listed, are in [docs/CLAIM_TEST.md](docs/CLAIM_TEST.md).

## Roadmap

**Completed**
- Watch, Type and Talk, with debrief and going back, live on the public site
- Two faults, 1,297 tests, a blind test of the claim reader
- Two short real voice calls: one with a person, who said four sentences and got an answer to each, and one for the demo video, in which a computer voice speaks for the player

**In progress**
- A full voice call with a person, recorded for the demo video
- The test with three Vietnamese speakers and 60 sentences. The pass marks are fixed in [docs/VOICE_TEST.md](docs/VOICE_TEST.md); it has not been run

**Planned**
- One free class of 30 students, January 2027
- A result page for the trainer: who said "fixed" too early
- A test of Claude's labels before a key goes on the public site

**Known limits today:** one incident with two causes, in English only. No players have been measured. How well different accents are understood, the delay a player notices and the cost of a call are unknown. In Watch and Type, Dana speaks with the browser's own voice, which differs between computers.

## Contributing

The most useful gift is a sentence. If you told Dana something true and she misunderstood you, [open an issue](https://github.com/duongnq2798/status-red/issues) with your exact words and what you meant.

For code, [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) explains the tests and where things are. Run `npm run typecheck` and `npm test` before you open a pull request; GitHub runs both again, and checks that the diagrams still match the code.

## Documentation

| Read | To learn |
|---|---|
| [Architecture](docs/ARCHITECTURE.md) | How it is built, and why |
| [API](docs/API.md) | Routes, tokens, examples, errors |
| [Development](docs/DEVELOPMENT.md) | How to change it, test it and redraw the diagrams |
| [Game rules](docs/GAME_RULES.md) | Every rule of the simulator and of Dana |
| [Design](docs/DESIGN.md) | Colours, type and what each screen must do |
| [Voice setup](docs/VOICE_SETUP.md) | Switching on Talk |
| [Claim test](docs/CLAIM_TEST.md), [voice test](docs/VOICE_TEST.md) | What was measured, and what was not |

## Licence and credits

MIT, see [LICENSE](LICENSE). Made by [Duong Nguyen](https://github.com/duongnq2798) for the Agora Edtech Sprint (HCM), December 2026. AI agents helped build the project and wrote the test sentences.

| Package | Licence |
|---|---|
| [Next.js](https://nextjs.org), [React](https://react.dev), [Vitest](https://vitest.dev), `agora-rtc-sdk-ng`, `@types/*` | MIT |
| [TypeScript](https://www.typescriptlang.org), [`@anthropic-ai/sdk`](https://github.com/anthropics/anthropic-sdk-typescript) | Apache-2.0 |
| [`agora-agents`](https://github.com/AgoraIO/agora-agents-ts) | None stated in the installed package |

Indirect packages are listed with their licences in `package-lock.json`. They include `agora-token` (ISC), `caniuse-lite` (CC-BY-4.0) and, through `sharp`, libvips (LGPL-3.0-or-later). The fonts are Montagu Slab and Encode Sans, SIL Open Font License 1.1. Agora, Deepgram, MiniMax, Anthropic, Upstash and Vercel are used under their own terms. The candles, icons and diagrams are drawn in code, and the sounds are made in the browser.
