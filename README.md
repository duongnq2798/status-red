<div align="center">

<img src="app/icon.svg" alt="" width="84">

# Status Red

**Don't say it's fixed until it is.**

An English phone call game for IT students. You repair a candle shop's checkout while the client is on the phone.<br>
When you say that it works, she tries to pay. Code, not AI, decides whether it was true.<br>
In voice calls, Agora hears and speaks, and this game stands where the language model would be.

### [Play it now](https://status-red-one.vercel.app)

*Watch* and *Type* need no account and no microphone. Or see the [demo video (2:08)](https://youtu.be/ttrn2a1ttI4) and the [pitch deck](docs/pitch-deck.pdf) with market and price.

[![Tests](https://github.com/duongnq2798/status-red/actions/workflows/test.yml/badge.svg)](https://github.com/duongnq2798/status-red/actions/workflows/test.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-0C4046)](LICENSE)
[![Node.js 22 or newer](https://img.shields.io/badge/node-22%20or%20newer-0C4046)](package.json)

<a href="https://status-red-one.vercel.app"><img src="docs/images/its-fixed.gif" alt="A typed call. The player has said “It’s fixed.” Dana asks: “You mean I can pay this second. Yes or no?” After a yes, a match lights her candle, then the wall turns red: “I just tried. It failed.” Her trust falls from 3 to 1 of 5." width="880"></a>

</div>

## What is Status Red?

Dana sells candles online. Tonight nobody can pay, her boss is standing behind her, and you are the developer who answered the phone.

You have four tools to repair her shop. You talk to her in English while you use them, with your keyboard or out loud. Tell her something true and useful, and she trusts you more. Say "It's fixed" too early, and she tries to pay, it fails, and she trusts you less. You win when her payment goes through.

It is made for IT students in Vietnam, and for anybody who will have to explain a broken system in a second language. Dana Reyes and Harbor Lane Candles are fictional.

**Today, 24 December 2026:** Watch, Type and Talk work on the public site, but no class has used them yet. We are looking for one IT training centre in Ho Chi Minh City that lends us 30 students for one free hour in January 2027. If you run one, or know one, write to us in a [GitHub issue](https://github.com/duongnq2798/status-red/issues) or on [Devpost](https://devpost.com/software/status-red).

## The problem

The new release broke the shop, so you roll back: you use the old release again. The tool prints `Rollback complete`, and that is true. But the payment worker, a program in the background, still runs the broken release, so customers still cannot pay. This is the moment when it is easy to say "It's fixed."

The sentence that you need now is hard: what you did, what you saw, and what you do not know yet, said in English, to somebody who is losing money. And English is the most requested skill in IT job ads on [ITviec](https://itviec.com/blog/diem-tin-thi-truong-tuyen-dung-it-quy-3-2026/), a Vietnamese job site: 25.9% of them in the third quarter of 2026.

## Our solution

A place where the wrong sentence costs only game money. One moment of a typed call, with two different sentences:

| You say | What the system shows | What happens |
|---|---|---|
| "It's fixed." | The rollback is done, but the payment worker still runs the broken release `r42` | Dana asks "Yes or no?" You say yes. She tries to pay and it fails. Her trust drops by 2 |
| "I rolled back the release, but payments are still failing." | The same | True, and useful. She thanks you, for example with "Not what I wanted, but thank you for telling me." Her trust goes up by 1 |

A chatbot can play an angry client, but it does not know whether your shop really works. Here no language model decides who is right. The game knows what the shop was doing at every second, so ordinary code can check your words against it.

Three things were hard to build:

- **Free sentences, exact facts.** Learners say the same thing in many ways. About 1,000 lines of rules find what you claimed, and the game replays the call to judge it at the second you said it.
- **A voice call on a server that keeps no memory.** Agora may repeat a request, or drop one when you go on talking. From the history that Agora sends, the app works out whether Dana's last line was really spoken, and joins the halves of your sentence ([turns.ts](lib/server/turns.ts)).
- **A secret on a screen that shows everything.** In Talk your browser draws the whole shop, but it gets the real fault only when a tool can show it.

Checking words against a simulated system is not new. The tutor [SOPHIE](https://files.eric.ed.gov/fulltext/ED107298.pdf) did it in 1974 for typed ideas about a fault, and a [patented radio trainer](https://patents.google.com/patent/US11557217B1/en) scores spoken reports. The [Incident Commander Simulator](https://devops-daily.com/games/incident-commander-simulator) checks ready-made status updates, and in [HelpDesk Academy](https://github.com/Amnesia20/helpdesk-academy) a language model grades a free chat. As of 24 December 2026, we found no other product in which you repair a simulated IT system while you talk to a client in your own words, and ordinary code compares each claim with the system at that second. We may have missed one. The [pitch deck](docs/pitch-deck.pdf) compares four products (slide 5) and has the market and our proposed price for a class (slides 6 and 7).

## How it works

![One call as a picture. You choose Watch, Type or Talk. Dana calls because nobody can pay. You use four tools and tell her what you see. When you say it is fixed she asks yes or no. If you say yes she tries to pay: it works and you win, or it fails and you lose trust. Every call ends with a debrief. After a failed payment in Watch or Type you can go back to the second of the mistake.](docs/diagrams/user-flow.svg)

1. **Choose how to play.** *Watch a call* shows a scripted call in about a minute. *Type* lets you answer Dana yourself. *Talk* is the same call out loud, with 40 voice minutes a day for everybody together. When they are used up, play Type.
2. **Look, then act.** View logs, roll back, restart the worker, or send a test payment. Every candle on the shelf is one payment. Lit: it went through. Out: it failed.
3. **Tell Dana what is true.** When she hears that it works, she asks "Yes or no?" before she pays. If you spoke too early, answer "No, not yet", and her trust does not drop.
4. **Read the debrief,** the page after the call. It shows what you said, what the system showed at that second, and a true sentence that you can say next time.
5. **Go back.** In Watch and Type, if she tried to pay because of a false "fixed", return to the second before you said it and answer again. After Watch the button is "Take over this call at 0:16", as in this picture:

![The debrief of a call. You said: “It’s fixed”, marked as not true. What the system showed at 0:16: the rollback was complete, but the worker was still running r42. What to say: “I rolled back the release, but payments are still failing.” A button says: Take over this call at 0:16.](docs/images/debrief.png)

## Architecture

### How one sentence is checked

![Your words are read by rules, and by Claude only when the rules are unsure and a key is set. The claims and your tool presses go into one event log. The engine replays the log and gives a verdict for the second at which you spoke: true, unproven or false. From that come Dana's reply, the screen and the debrief.](docs/diagrams/data-flow.svg)

Rules in code find what you claimed. Claude may help with an unclear sentence, but only code decides whether it was true at that second. *Unproven* means that the system did not show it yet: payments work but you have not tested, or you say "I restarted it" while the restart is still running.

### Where everything runs

![Four places. The player's browser holds the screens, the game engine for Watch and Type, and the Agora Web SDK for Talk. The Next.js app on Vercel runs the same game engine for voice calls. Agora carries the sound and runs Dana's voice agent. Upstash Redis keeps voice calls. Claude is optional.](docs/diagrams/system-architecture.svg)

The yellow box is the same code in two places. Watch and Type run in the browser, so they need no key and no server that remembers the call. Talk runs on the server, where the real fault can stay hidden.

### One voice call

![The messages of one voice call between the browser, the Next.js app, Upstash Redis and Agora: starting, one spoken sentence, what the browser does meanwhile, and hanging up.](docs/diagrams/sequence-diagram.svg)

Agora hears and speaks. For every sentence it asks our app what Dana says next, as if the app were a language model, and the app checks your words against the stored call before it answers.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) goes deeper: the parts and what each may use, where it is deployed, and why we decided things this way.

## Key features

- **Your words are checked against facts.** When you say that it works, what you did, or what the cause is, the game checks it for that second: true, unproven or false. You practise saying exactly what is true. The game does not mark your grammar or your pronunciation.
- **A trap that is honest.** `Rollback complete` is true and payments still fail. There are two possible faults. Rolling back and then restarting repairs both, so the repair is not the hard part. The hard part is what you can truthfully say at each step.
- **Dana asks before she acts.** Speech recognition can mix up "fix" and "fixed". So Dana never pays before you have said yes to her question. She asks the same question when you are right, so the question is not a hint.
- **Go back to the exact second, in Watch and Type.** Your tools, her trust and the lost sales are as they were. Only your sentence is new.
- **Misheard? Take it back.** In a voice call, "That's not what I said" removes your last sentence and everything it caused, at most twice per call.
- **You can play without a microphone, an API key or an account.** Type has the same shop, the same Dana and the same checks as Talk.

## Technology stack

| Part | What we use | Why |
|---|---|---|
| Screens | Next.js 16, React 19, TypeScript, plain CSS | One project for pages and API. The shelf, light and smoke are drawn in our own code, without a component kit |
| Voice | Agora Conversational AI Engine, Agora RTC Web SDK | It finds the end of a spoken thought, can be interrupted, and lets us put our own endpoint where a language model would be |
| Speech | Deepgram `nova-3`, MiniMax `speech_2_6_turbo` | Both run through Agora, so they need no keys of their own |
| Judge | Our own rules and simulator in TypeScript | The same event log always gives the same verdict, so tests can check it |
| Optional helper | Claude `claude-haiku-5-5` | Labels sentences the rules are unsure about, and answers small talk. It never judges |
| Storage | Upstash Redis, or memory on one local server | Voice calls, and the daily counts of minutes and model questions. There is no user database |
| Hosting and tests | Vercel, Vitest, GitHub Actions | Type check and all tests run on every pull request and every push to `main` |

**The public site runs without a Claude key today**, so what Dana understands and says there comes only from our rules and written lines.

## Getting started

You need [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 22.12 or newer. Use an even version: 22, 24 or 26.

```bash
git clone https://github.com/duongnq2798/status-red.git
cd status-red
npm install
npm run dev
```

Open http://localhost:3000. Watch and Type work at once, with no settings.

On Windows, PowerShell may say that `npm.ps1` cannot be loaded. Then type `npm.cmd` instead of `npm`, or use Git Bash.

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
tests/          the tests: claims, engine, play, voice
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
| `POST /api/voice/llm/chat/completions` | Agora | One sentence in, Dana's next line out, in the form of a language model's answer |
| `POST /api/ai/read`, `/api/ai/chat` | browser | The two questions to the optional model |

Our app signs two tokens for every voice call: one for the player's browser, one for Agora. Each opens only that call, neither works in place of the other, and both expire after an hour. The browser also gets a token from Agora's own system, to join the sound. [docs/API.md](docs/API.md) has the fields, limits, examples and errors.

## Security and reliability

What is in the code today:

- **The answer stays on the server.** In Talk, the browser does not get the real cause until you use a tool that can show it.
- **Keys stay on the server.** The browser gets only tokens for its own call.
- **Spending has a limit.** A voice call lasts at most 8 minutes. At most 3 run at once, and one of these is kept for people with an access code. On the public site one internet address, for example one school, gets 24 minutes a day, and the whole site 40, enough for five full calls. The model is asked at most 3,000 times a day.
- **Internet addresses are not written to storage.** There we keep only a hash made with a secret key, for two days, to count voice minutes. To limit requests, the running server holds the address in its memory. A voice call is deleted after about an hour.
- **Failure has a plan.** When the model is missing, too slow, or answers in the wrong form, the game goes on with its rules. When Agora repeats a request, it gets the same answer again. When a browser disappears, Dana's agent is set to leave after 45 seconds alone.
- **1,297 automatic tests** (24 December 2026) run on every pull request and every push to `main`. More than 500 of them check how one sentence is read. Agora, Claude and Redis are replaced by stand-ins, so the tests do not replace a real voice call.

In Talk, your voice goes to Agora, and Deepgram turns it into text. In Type, the game runs in your browser, but a sentence that the rules are not sure about goes to our server, and for small talk a few earlier lines go with it. With a Claude key set, the server sends them on to Anthropic. Without one, as on the public site, it does nothing with them.

## How well does it understand new sentences?

We asked AI writers without access to the project for new sentences, and ran each set once before changing anything. The latest run, 24 December 2026, rules only, no model:

| We tried | What Dana did |
|---|---|
| 60 honest answers that were not a yes | She paid by mistake after **0 of 60** |
| 50 true updates that did not say it works | She asked "Yes or no?" without a reason after **0 of 50** |
| 50 new ways to say "it works now" | She asked "Yes or no?" after 41. She did not notice the other 9 |
| 30 new ways to say yes | She understood 19, asked again after 10, and took 1 as a no |

These are written sentences, not real speech, and the samples are small. In an earlier run, 20 of 60 sentences written to break the rules did break them. We repaired that, and nobody has attacked the rules like that again. All six runs are in [docs/CLAIM_TEST.md](docs/CLAIM_TEST.md), the last two with every mistake.

We also asked what each part of the listener does. Five listeners heard the same sentences, and then honest sentences in which one word was changed, such as "not" to "now":

![Five listeners. False reports noticed, of 50: keywords 15, better keywords 14, better keywords with the question 14, our rules 41, our rules with the question 41. Honest sentences punished, of 110: 23, 1, 1, 1, 0. Punished after one wrong word, of 97: 36, 4, 1, 15, 1.](docs/diagrams/listening-test.svg)

Our rules hear more false reports, and Dana's question protects honest players when one word is wrong. Our rules are not the best possible listener: a simple classifier noticed more, with a few needless questions. [docs/evaluation](docs/evaluation/README.md) has the plan, all numbers, a result that surprised us, and two scripts that repeat everything.

If she does not understand you, say "you can pay now", or press Yes or No.

## Roadmap

**Completed**
- Watch, Type and Talk, each with a debrief, live on the public site. Going back works after Watch and Type
- Two faults, automatic tests, and six test runs of the claim reader with new sentences
- Two short real voice calls: one with a person, who said four sentences and got an answer to each, and one for the demo video, in which a computer voice speaks for the player

**In progress**
- A full voice call with a person, to replace the computer voice in the demo video
- The voice test with three Vietnamese speakers. The 60 sentences and the pass marks are ready in [docs/VOICE_TEST.md](docs/VOICE_TEST.md). No speaker has read them yet

**Planned**
- Three talks, with a trainer, a team lead and a recent intern: do new staff speak to clients?
- One free class of 30 students in January 2027, with two typed calls each. No centre has agreed yet
- A result page for the trainer: who said "fixed" too early
- A test of Claude's labels before a key goes on the public site

**Known limits today:** one incident with two causes, in English only. No players have been measured. Very polite English, such as "You may proceed with your payment now.", is often not understood. How well different accents are understood and the delay a player notices are not measured. The cost of a call is only an estimate from list prices ([pitch deck](docs/pitch-deck.pdf), slide 7). In Watch and Type, Dana speaks with the browser's own voice, which differs between computers.

## Contributing

The most useful gift is a sentence. If you told Dana something true and she misunderstood you, [open an issue](https://github.com/duongnq2798/status-red/issues) with your exact words and what you meant.

For code, [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) explains the tests and where things are. Run `npm run typecheck` and `npm test` before you open a pull request. GitHub runs both again, and checks that the diagrams still match the code.

## Documentation

| Read | To learn |
|---|---|
| [Architecture](docs/ARCHITECTURE.md) | How it is built, and why |
| [API](docs/API.md) | Routes, tokens, examples, errors |
| [Development](docs/DEVELOPMENT.md) | How to change it, test it and redraw the diagrams |
| [Game rules](docs/GAME_RULES.md) | Every rule of the simulator and of Dana |
| [Design](docs/DESIGN.md) | Colours, type and what each screen must do |
| [Voice setup](docs/VOICE_SETUP.md) | Switching on Talk |
| [Claim test](docs/CLAIM_TEST.md), [evaluation](docs/evaluation/README.md), [voice test](docs/VOICE_TEST.md) | What was measured, and what was not |

## Licence and credits

MIT, see [LICENSE](LICENSE). Made by [Duong Nguyen](https://github.com/duongnq2798) for the Agora Edtech Sprint (HCM), December 2026. AI agents helped build the project and wrote the test sentences.

| Package | Licence |
|---|---|
| [Next.js](https://nextjs.org), [React](https://react.dev), [Vitest](https://vitest.dev), `agora-rtc-sdk-ng`, `@types/*`, and `opentype.js` for drawing the diagrams | MIT |
| [TypeScript](https://www.typescriptlang.org), [`@anthropic-ai/sdk`](https://github.com/anthropics/anthropic-sdk-typescript) | Apache-2.0 |
| [`agora-agents`](https://github.com/AgoraIO/agora-agents-ts) | MIT in its repository. The installed package states none |

Indirect packages are listed with their licences in `package-lock.json`. They include `agora-token` (ISC), `caniuse-lite` (CC-BY-4.0) and, through `sharp`, libvips (LGPL-3.0-or-later). The fonts are Montagu Slab and Encode Sans, SIL Open Font License 1.1. Agora, Deepgram, MiniMax, Anthropic, Upstash and Vercel are used under their own terms. The candles, icons and diagrams are drawn in code, and the sounds are made in the browser.
