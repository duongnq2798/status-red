# Architecture

How Status Red is built, and why. For a developer or a technical judge with ten minutes. The rules of the game are in [GAME_RULES.md](GAME_RULES.md), the routes in [API.md](API.md).

## The whole system

![One call. You watch, type or talk. Dana calls because nobody can pay. You repair with four tools and tell her what you see. When you say “It’s fixed.” she asks yes or no. After a yes she tries to pay: you win, or it fails and her trust falls by 2. Every call ends in a debrief.](diagrams/user-flow.svg)

Most of the design follows from one step here: Dana acts on what you say. So the game must know, for any second, whether your sentence was true.

![Where everything runs. The browser holds the screens, the engine for Watch and Type, and the Agora Web SDK. The Next.js app runs the same engine for Talk. Agora carries the sound and runs Dana’s agent, which asks the app for her next line. Redis keeps voice calls. Claude is optional.](diagrams/system-architecture.svg)

The yellow engine is the same code in both places ([`lib/engine`](../lib/engine/index.ts)). In Watch and Type the call lives in the browser ([`use-local-call.ts`](../lib/play/use-local-call.ts)). In Talk it lives on the server ([`voice.ts`](../lib/server/voice.ts)). The server sends the browser the event log, not her trust or the verdicts: the browser replays the log to draw them.

## How one sentence is checked

![How one sentence is checked. Rules read your words, and Claude labels them only when the rules are unsure and there is a key. Claims and tool presses go into one event log. The engine replays it and gives the verdict: true, unproven or false. Example: “It’s fixed.” at 0:16 is false, because payments were still failing.](diagrams/data-flow.svg)

**One log, and the rest is worked out.** A call is a list of events, each with its time: a tool was started, the player said this, Dana said that ([`types.ts`](../lib/engine/types.ts)). Trust, verdicts, lost sales and the end of the call are not stored. [`simulate.ts`](../lib/engine/simulate.ts) replays the list up to a given second and never looks at a clock itself. So the screen, Dana and the debrief work from the same facts, and the same log always gives the same result. “That’s not what I said” is one more event. Going back to an earlier second is a replay of a shorter list.

**Rules first.** [`takeTurn`](../lib/turn.ts) takes one sentence and returns new events. The [rules](../lib/claims/rules.ts) look for three claims: it works, I did this, this is the cause. When words only may mean “it works”, no model is asked, because Dana’s own yes/no question settles it.

**A model never judges.** Claude may label a sentence that the rules are unsure about, or write a line of small talk. Its label decides which claim is checked, never the result. Without a key, or when it is slow, the game goes on.

**The verdict belongs to the second you spoke.** A repair that finishes later does not make an early “It’s fixed” true. A claim about a tool may wait up to 20 seconds, so you can say “I’m restarting it now” and then press the button. Dana’s payment is different: it follows the system at the second she pays.

## The parts, and what each may use

![Which part uses which. Pages use components, components use lib/play, and app/api uses lib/server. Both sides use lib/turn and lib/claims. Everything except the pages uses lib/engine, which imports nothing outside itself. Two Agora packages and one Anthropic package each enter in one place.](diagrams/component-architecture.svg)

- `lib/engine` imports nothing from outside its folder and starts no timers. So it runs in the browser, on the server and in tests without a change.
- `lib/claims` has two versions of the model helper. [`claude.ts`](../lib/claims/claude.ts) reads the key and is only for the server. [`remote.ts`](../lib/claims/remote.ts) asks our own route from the browser. `takeTurn` does not know which one it got.
- `lib/server` is used only by `app/api` and the tests.

No tool checks these borders. Whoever adds an import has to keep them.

## A voice call

![One voice call. Start: microphone first, then the app holds a line and 8 minutes and starts Dana’s agent. Every sentence: Agora sends your words as text, the app locks the call, decides, stores the events and answers with Dana’s line. Meanwhile the browser asks for news every 0.7 seconds. At the end the line and unused minutes go back.](diagrams/sequence-diagram.svg)

**Our endpoint stands where a language model would be.** [`agent.ts`](../lib/server/agent.ts) gives Agora our own address as a “custom LLM”. For each sentence Agora calls [that route](../app/api/voice/llm/chat/completions/route.ts), and the answer has the form of a streamed chat completion. The whole line comes in one piece.

**One sentence at a time.** A turn takes a lock on the call and stores all its events in one write. Another request waits up to 10 seconds, then gets silence. A tool press needs no lock: it is one event, and the replay ignores a tool that starts while another is running.

**Agora may repeat or drop a request** ([`turns.ts`](../lib/server/turns.ts)). A repeated one gets the same line, without a second turn. A hosted function is not told that its request was dropped, so we look at the history Agora sends. If Dana never spoke her last reply, the new words continue the old sentence, and a marker in the log hides the half-heard version.

**Two tokens.** One is for the browser, one for Agora. Each opens one call only, and neither works in place of the other ([API.md](API.md#two-kinds-of-token)).

**The hidden fault.** The browser gets a stand-in until the player starts any tool except Roll back, or the call ends. A rollback looks the same with both faults, so it reveals nothing.

**Minutes.** Eight are set aside before the agent starts, and unused ones come back at the end. If nobody joins within 90 seconds the line is free again, but the minutes stay spent, because the agent may still be there. No timer on the server ends a call. The next request, from the browser or from Agora, finds that it is over and stops the agent. If no request comes, the agent is set to leave after 45 seconds alone.

## Where it runs, and what each setting switches on

![How the game goes online. A git push goes to GitHub, where Actions runs the type check, the tests and a check of these drawings. It does not deploy: somebody types vercel deploy --prod. Watch and Type need no settings, help with unclear words needs a Claude key, and Talk needs all its settings.](diagrams/deployment-architecture.svg)

Because a push does not deploy, the public site can be older than `main`.

[`config.ts`](../lib/server/config.ts) checks the Talk settings at every voice request. If one is wrong, Talk is off, Watch and Type go on, and the server log names the setting without its value. On Vercel, Talk also stays off without Redis, because each server instance has its own memory. [VOICE_SETUP.md](VOICE_SETUP.md) explains every setting, also the limits on minutes that are not in the picture.

## Decisions and their price

| Decision | What we get | What it costs us |
|---|---|---|
| Rules read first, a model only helps | The game works without a key, and tests can check every verdict | About 1,000 lines of patterns, and they miss sentences: 9 of 50 new ways to say “it works now” in the last blind run ([CLAIM_TEST.md](CLAIM_TEST.md)) |
| Events instead of stored state | Taking a sentence back, going back in time and the debrief share one replay | Every update replays the log from the start, so calls must stay short |
| Our endpoint instead of a language model | Agora listens and speaks, the game chooses the words | Agora must reach us over https, so Talk does not work on `localhost`. Our time to answer is part of Dana’s pause |
| Watch and Type run in the browser | No server has to keep these calls | A player who opens the developer tools could find the fault. Only Talk hides it |
| The browser asks every 700 ms, no socket | Each answer holds the whole call, so the next one repairs a lost one. Dana’s voice does not wait for it | The screen runs a little behind, and a full call makes up to about 680 requests |
| Memory or Redis behind [one interface](../lib/server/store.ts) | The voice code runs on one computer without a database | Two versions to keep equal |
| No accounts, no user database | Nothing to sign up for, little to protect | No progress on a second computer, no results for a teacher |

## What is protected, and how

- **Keys** stay on the server. The browser gets tokens for its own call.
- **Money.** A call lasts at most 8 minutes, and at most 3 run at once. Minutes are limited per day, and per address for callers without the code. The model gets at most 3,000 questions a day. If that count cannot be read, it is not asked.
- **Other websites** cannot start calls or ask the model through their visitors. Requests that the browser marks as `cross-site` are refused.
- **Input.** We stop reading a request at its size limit. Every field of a model’s label is checked before use ([`reading.ts`](../lib/claims/reading.ts)).
- **Privacy.** Storage holds an address only as a keyed hash, for two days, and a voice call for about an hour. Our code never writes the player’s words to the server log.

## Known limits

- One incident with two possible faults, in English only.
- In Talk, “the second you spoke” is the second our server starts on the sentence. That is a little after your voice, so a repair that finishes in between counts for you.
- The limit on requests per address is counted in each server instance. Only the daily totals and the voice lines are shared.
- Tests replace Agora, Claude and Redis by stand-ins, so they do not run the Redis scripts.
- Agents start through Agora’s US gateway (`Area.US`). The pause before Dana answers and the cost of a call are not measured.
