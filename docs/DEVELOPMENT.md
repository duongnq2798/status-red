# Changing the project

For somebody who wants to change Status Red: how to run it, where things are, what to edit for the usual changes, and which tests tell you that it still works.

Read [GAME_RULES.md](GAME_RULES.md) before you change how the game behaves, and [DESIGN.md](DESIGN.md) before you change how it looks.

## Start

You need [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 22.12 or newer (an even version: 22, 24 or 26). No account and no key.

```bash
git clone https://github.com/duongnq2798/status-red.git
cd status-red
npm install
npm run dev
```

Open http://localhost:3000. The page reloads when you save a file.

On Windows, PowerShell may say that `npm.ps1` cannot be loaded. Then type `npm.cmd` instead of `npm` and `npx.cmd` instead of `npx`, or use Git Bash.

The two fonts come from Google while the game is built, so the first start and the first build need the internet.

These additions to the address help while you work:

| Address | What it does |
|---|---|
| `/play?mode=type`, `watch` or `talk` | Opens that way of playing |
| `/play?mode=type&cause=bad_release` or `cause=expired_key` | Chooses the hidden fault |
| `?motion=on` | Shows the movement also when your system has animations switched off |

## Commands

Measured on 24 December 2026 on one Windows 11 computer with Node 26. Yours will differ, above all for the first two, which depend on your connection.

| Command | What it does | Time |
|---|---|---:|
| `npm install` | Installs 119 packages | 24 s |
| `npm ci` | The same, exactly as in `package-lock.json`. GitHub uses this one | 23 s |
| `npm run dev` | Development server | ready after 1 s |
| `npm run typecheck` | Checks the types | 6 s |
| `npm test` | All tests | 11 s |
| `npx vitest run tests/play` | One folder of tests | 4 to 10 s |
| `npx vitest run -t "confirmation"` | Only tests with that word in their name | |
| `npm run build` | Production build. It checks the types too | 10 s |
| `npm start` | Runs the production build | ready at once |

To use another port, set `PORT`. In Bash: `PORT=4000 npm start`. In PowerShell: `$env:PORT=4000; npm.cmd start`. There the port stays set until you close the window.

Vitest first prints a yellow note about `configLoader`. It is harmless.

## Settings

Watch and Type need none. To add some, copy `.env.example` to `.env.local` and restart the server. Git ignores `.env.local`. Never commit a key.

The comments in `.env.example` say what each setting does, and [VOICE_SETUP.md](VOICE_SETUP.md) explains the ones for Talk one by one. Talk does not work on plain `localhost`, because Agora's servers must be able to call the app. You can change almost everything without it: Type uses the same reader, the same rules and the same Dana, and the voice tests need no keys.

## Where things are

| Folder | What it is for |
|---|---|
| `app` | The pages (`page.tsx`, `play/page.tsx`) and the routes under `app/api`, described in [API.md](API.md) |
| `components` | What you see: `landing` the start page, `call` the call screen, `debrief` the page after it, `scene` the shelf with its candles, light and smoke, `ui` small shared parts |
| `lib/engine` | The game itself: the simulator, Dana's replies, the verdicts, the debrief. Only functions, no timers and no network. It uses nothing outside its own folder |
| `lib/claims` | Turns a sentence into claims. `rules.ts` are our rules, `claude.ts` is the optional model, `remote.ts` lets the browser ask our server for it |
| `lib/turn.ts` | One sentence in, events out. Watch and Type run it in the browser, Talk runs it on the server |
| `lib/play` | What the browser needs around the engine: the clock of a local call, the voice call, sound, the shelf, the words of the debrief |
| `lib/server` | Server only: settings, tokens, limits, storage, Agora's agent, the turns of a voice call |
| `scripts` | `voice-keys.mjs` stores the voice settings in a Vercel project |
| `tests` | The tests, in the same four areas: `claims`, `engine`, `play`, `voice` |
| `docs` | These documents. The diagrams and their source are in `docs/diagrams` |

A call is a list of events that only grows. Everything on the screen is worked out from that list and the time, by `derive` in `lib/engine/simulate.ts`. So when you add something, ask first whether it is a new event or can be worked out from the events that are there.

## What to change for what

### A sentence that the rules should understand

Everything is in `lib/claims/rules.ts`. The rule above all others: **an honest sentence must never be heard as "fixed".** Missing a "fixed" is the smaller mistake.

1. **Write the sentence down first**, in `tests/claims/corpus.ts`, with the claims it should give. Beside it, write honest sentences that sound almost the same. For example "Payments are flowing again." in the group `resolved`, and "payments are not flowing yet" in the group `negation`.
2. Run `npx vitest run tests/claims/rules.test.ts`. The failed test shows what was heard:

   ```text
   [resolved] "Payments are flowing again." want resolved/null got /null
   ```

3. Change the pattern that fits:

   | The sentence says | Pattern in `rules.ts` |
   |---|---|
   | It works now, without doubt | `RESOLVED_SHAPES`. A shape must fit the whole clause, not a part of it |
   | It may work now, so Dana should ask | `GOOD_STATE`, `SUBJECT` and the others used in `soundsGood` |
   | It does not work yet | `NOT_WORKING` |
   | A tool was used, is running or comes next | `ACTION_WORDS`, and `STEP` for plans |
   | What the cause is | `CAUSES` and `causeWords` |
   | Yes or no | `YES`, `ONLY_YES` and `AGREES`, or `NO` and `DO_NOT_PAY` |

   In the example it is enough to add `flowing` to the shape in `RESOLVED_SHAPES` that has `accepted` in it.
4. Run `npm test`, not only the claim tests. Random calls in `tests/engine/consistency.test.ts` use the same sentences.

**Do not edit** the sentences or labels in `heldout.ts`, `fresh.ts` and `heldout2.ts` to make a test pass. They are the sets behind the numbers in [CLAIM_TEST.md](CLAIM_TEST.md). And do not write that the reader got better because the sentences you just repaired pass now: that needs new sentences from somebody who has not seen the rules.

### Dana's lines

All her lines are in `lib/engine/lines.ts`. When she says which one is decided in `lib/engine/dialogue.ts`.

- She knows only what a customer sees and what the player told her. No line may name a cause, hint at a fix or say something about the system that she could not know.
- Only `confirm`, `askAgain` and `askInEnglish` may ask a yes/no question. Nothing listens for the answer to any other. A test fails if another line asks one.
- One or two short sentences in simple English, without idioms.
- Most groups have three lines, so that she does not repeat herself. Keep it that way.

Run `npx vitest run tests/engine`, then `npm test`. The diagram `user-flow` quotes four of her lines, so [build the diagrams](#the-diagrams) too.

Other places where she speaks: the watched call is written in `lib/engine/walkthrough.ts`, and what the model is told about her is `CHAT_SYSTEM` in `lib/claims/claude.ts`. Her voice is chosen in `lib/server/agent.ts` for Talk and in `lib/play/speech.ts` for Watch and Type.

### A new tool

Start with its name in `ActionId` in `lib/engine/types.ts` and run `npm run typecheck`. The compiler then names most of the places that need an entry: `constants.ts` (label and time), `output.ts` (what it prints), `lines.ts` and `debrief.ts` in `lib/engine`, `starters.ts` and `story.ts` in `lib/play`, `components/ui/icons.tsx`, and three files in `tests/engine`.

These it does not find:

| Place | What to add |
|---|---|
| `advance` in `lib/engine/simulate.ts` | What the tool does to the system |
| `TOOLS` in `components/call/tools.tsx` | The key on the screen. Its place in the list is also its number on the keyboard. The keys stand in two columns |
| `ACTION_WORDS` in `lib/claims/rules.ts` | How people talk about it |
| `ACTIONS` in `lib/claims/reading.ts`, `READ_SYSTEM` and `READ_SCHEMA` in `lib/claims/claude.ts` | So that the model may name it too |
| `hideCause` in `lib/server/voice.ts` | In a voice call, every tool except the rollback shows the browser the real cause when it starts. Decide whether yours should |
| [GAME_RULES.md](GAME_RULES.md) | Its row in the table of actions |

The route `/api/voice/act` accepts the new name by itself. Then write tests for its effect in `tests/engine/system.test.ts`, and run all tests.

### A rule of the game

| Rule | Where |
|---|---|
| When a claim is true, unproven or false | `judge` in `lib/engine/simulate.ts` |
| What costs trust and what earns it | `replay` in the same file. A failed payment is `trust - 2`. `credit` gives a point for a useful update, and `honestTurn` marks the one for the first honest bad news |
| When Dana asks, tries to pay, or takes your words as a no | `respond` in `lib/engine/dialogue.ts` |
| When her boss comes in | The constants above `bossLine` in the same file |
| Which moments the debrief shows | `lib/engine/debrief.ts` |

Change [GAME_RULES.md](GAME_RULES.md) first, then the code, then run `npx vitest run tests/engine`. The diagrams `user-flow` and `data-flow` show the 2 as well.

### Limits

| Limit | Now | Where | Tests |
|---|---|---|---|
| Trust at the start and at most, taking back a sentence, waiting times, length of each tool | 3 and 5, twice, see the file | `lib/engine/constants.ts` | `tests/engine` |
| Length of a call | 8 minutes | `TIME_LIMIT_MS` in `lib/engine/constants.ts` | All |
| Voice calls at once, voice minutes for one address | 3 with the access code, 2 without it. 24 a day without it | `MAX_LIVE_CALLS` and `CALLER_MINUTES` in `lib/server/voice.ts` | `tests/voice/server.test.ts` |
| Voice minutes a day | 120 if not set | `VOICE_DAILY_MINUTES`, read in `lib/server/config.ts` | `tests/voice/server.test.ts` |
| Tries to start a voice call | 8 in 10 minutes | `app/api/voice/start/route.ts` | `tests/voice/server.test.ts` |
| Requests for model help, and their size | 30 a minute, 20,000 bytes | `app/api/ai/input.ts` | `tests/claims/ai.test.ts` |
| Questions to the model a day | 3,000 | `lib/server/model.ts` | `tests/claims/ai.test.ts` |
| Time the model gets | 1.5 s to read, 2.5 s to chat | `lib/claims/claude.ts`. The browser must wait a little longer: `lib/claims/remote.ts` | `tests/claims` |

**The length of a call is in more than one place.** If you change it, `LIVE_MS` in `lib/server/store.ts` must stay longer than a call, because the agent leaves after that time. The smallest allowed number of voice minutes in `lib/server/config.ts` is 8 because one call needs 8, and `lib/play/story.ts` says "Eight minutes on the phone".

After a change of a limit, search the documents for the old number.

## Tests

1,297 tests in 31 files on 24 December 2026. They need no key and no connection to the internet: Agora, Claude and Redis are replaced by stand-ins. They are not a test of a real voice call.

| Folder | Files | Tests | What they check |
|---|---:|---:|---|
| `tests/claims` | 7 | 580 | What the reader hears in a sentence, the optional model, the `/api/ai` routes |
| `tests/engine` | 9 | 460 | The simulator, verdicts, trust, Dana's replies, the debrief, going back |
| `tests/play` | 10 | 146 | A typed and a watched call in the browser, the shelf, the big moment when Dana pays, suggestions, the words of the debrief |
| `tests/voice` | 5 | 111 | The voice routes, storage and limits, the voice call in the browser, repeated and lost requests |

Good to know:

- The files in `tests/claims` without `.test` in their name are lists of sentences. `corpus.ts` is the one to add to.
- `play()` in `tests/engine/helpers.ts` drives a whole call in one line for each step. Use it for new rules.
- `tests/engine/consistency.test.ts` plays random calls and looks for contradictions between what Dana says, what the debrief says and what the system did. `attack.test.ts`, once in `tests/engine` and once in `tests/voice`, tries to break the rules. When one of these fails, the change is usually wrong, not the test.
- `tests/voice/script.test.ts` reads its sentences from [VOICE_TEST.md](VOICE_TEST.md). Whoever edits the tables there changes a test.

When you repair a bug, write the test that fails first.

The two scripts in [docs/evaluation](evaluation/README.md) compare the reader and the engine with recorded numbers. They are not part of `npm test`. After a change in `lib/claims`, `lib/engine` or `lib/turn.ts` they stop with an error, and that is right: record them again with `--record`, and write both results down, before and after.

## The diagrams

The pictures in `docs/diagrams` are drawn by code. Do not edit the `.svg` files: the next build overwrites them.

```bash
cd docs/diagrams/source
npm install
npm run build
```

The install takes about 2 seconds, the build about 1 second. To build one, name it: `node build.mjs user-flow`.

Each picture has one file in `docs/diagrams/source/drawings`. `listening-test` reads its numbers from `docs/evaluation/listening/recorded.json`. The colours, boxes and arrows come from `kit.mjs`.

The build refuses a drawing, says why and stops with an error, if

- the words do not fit into their box, are smaller than 15, are hard to read on their ground, or use a letter that the font does not have;
- two boxes, words or groups overlap, or something leaves the page;
- an arrow is slanted, runs through a box or through words, or meets another arrow;
- a box stands for code that is not there. A box can name a file, or a file and words that must be in it:

```text
system-architecture: Where everything runs
  "Game engine" stands for lib/turns.ts, which does not exist
```

The drawings quote more than file names: some of Dana's lines, limits, names of functions. So build the diagrams after every change in `app`, `components` or `lib`, and commit the `.svg` files that changed.

Two things are not checked. Shapes drawn by hand with `d.front.push` or `d.back.push`, and the candles: look at them. And the words for people who cannot see a picture, in `description` in its drawing and in `![...]` in README.md and ARCHITECTURE.md: change them together with the picture. A picture that passes can still be unclear, so look at it before you commit.

## How a change gets in

1. Make a branch. Keep one change in one branch.
2. Run `npm run typecheck` and `npm test`, then build the diagrams. They quote our code, so a changed sentence can stop them although all tests pass. If an `.svg` file changed, commit it too.
3. If you changed a rule, a route or a setting, change its document in the same branch.
4. Open a pull request. Say what was wrong and how you checked that it is right now. For something that can be seen, add a screenshot.

GitHub Actions (`.github/workflows/test.yml`) does the same with Node 22 for every pull request and every push to `main`: type check, all tests, then the diagrams, which must come out exactly as committed.

**Deploying is a separate step, done by hand** with the Vercel CLI. GitHub is not connected to Vercel, so merging a pull request does not change the public site.
