# API

Every route under `app/api`. They exist for two callers: the game in the browser, and Agora's servers. They are not a public service, and they change together with the game.

"Watch" uses no route at all. "Type" uses the two `/api/ai` routes, and plays on when they give no answer. "Talk" uses the rest.

| Route | Who calls it | Key |
|---|---|---|
| [`POST /api/ai/read`](#post-apiairead) | The browser, in Type | None |
| [`POST /api/ai/chat`](#post-apiaichat) | The browser, in Type | None |
| [`GET /api/voice/status`](#get-apivoicestatus) | The start page and the Talk screen | None |
| [`POST /api/voice/start`](#post-apivoicestart) | The browser | The access code, or none when voice is open to everybody |
| [`GET /api/voice/call`](#get-apivoicecall) | The browser, every 0.7 s | Player token, in a header |
| [`POST /api/voice/act`](#post-apivoiceact) | The browser | Player token, in the body |
| [`POST /api/voice/withdraw`](#post-apivoicewithdraw) | The browser | Player token, in the body |
| [`POST /api/voice/end`](#post-apivoiceend) | The browser | Player token, in the body |
| [`POST /api/voice/llm/chat/completions`](#post-apivoicellmchatcompletions) | Agora | Llm token, in a header |

**Where the examples come from.** All were recorded on 24 December 2026. The answers of a site without keys are from a local production build, and two are from the public site, where the text says so. The answers that need a voice call or a Claude key are from the same route code with stand-ins for Agora and Claude, as in `tests/voice/server.test.ts`. They are not from a real call. `...` marks where a long value was cut.

**Before you try it on a site with voice switched on:** a successful `POST /api/voice/start` starts a real agent and uses up at least one voice minute.

## Rules for all routes

### Answers

- Requests and answers are JSON. Only the llm endpoint answers with a stream. The `Content-Type` of a request is not checked, and fields that we do not know are ignored.
- `/api/ai` always answers `{"result": ...}`. When something is wrong, `result` is `null` and the status code says why.
- `/api/voice` answers an error with `{"error": "<word>"}`. For the words that a player may see, the browser has a sentence (`MESSAGES` in `lib/play/use-voice-call.ts`). These answers carry `Cache-Control: no-store`.
- The wrong method gets `405` with an empty body.
- We send no CORS headers, so a script on another website cannot read any answer.

### Two kinds of token

`POST /api/voice/start` makes two tokens for the new call (`lib/server/tokens.ts`):

| Kind | Who holds it | What it opens |
|---|---|---|
| `player` | The browser | `call`, `act`, `withdraw`, `end` |
| `llm` | Agora. We hand it over as the "API key" of our own endpoint. The browser never sees it | `llm/chat/completions` |

A token is one line of text with four parts:

```text
player.call-my19u680-f4bipx.1798102800000.R1cPMYOT6sJX...
kind   call id              expiry        signature
```

- The expiry is in Unix milliseconds: one hour after the call started.
- The signature is an HMAC-SHA256 of the first three parts, made with `CALL_SIGNING_SECRET`.
- A token opens one call only. A token of the wrong kind, a changed one and an expired one all get `401`.
- `GET /api/voice/call` and the llm endpoint read it from `Authorization: Bearer <token>`. The other routes read it from the field `token` in the body, because the request that a browser sends while the page closes cannot set headers.

### Requests from other websites

Browsers add the header `Sec-Fetch-Site` to a request. If its value is `cross-site`, the two `/api/ai` routes and `/api/voice/start` answer `403`. So another website cannot spend our model questions or voice minutes through its visitors. A request without the header is let in: a script need not send it, and the limits below still hold for a script.

### Size of a request

We stop reading at the limit, so a huge body is never held in memory.

| Routes | At most | Above it |
|---|---:|---|
| `/api/ai/read`, `/api/ai/chat` | 20,000 bytes | `400` |
| `/api/voice/start` | 2,000 bytes | Read as an empty body, so as a call without a code |
| `/api/voice/act`, `withdraw`, `end` | 2,000 bytes | `401`, because the token could not be read |
| `/api/voice/llm/chat/completions` | 100,000 bytes | `200` and silence |

### How often

| Routes | Limit for one address | Above it |
|---|---|---|
| `/api/ai/read` and `/api/ai/chat` together | 30 requests in 60 seconds | `429` |
| `/api/voice/start` | 8 requests in 10 minutes, wrong codes included | `429` with `rate_limited` |

The time starts with the first request and does not slide. Requests that get `403` are not counted, bad input is.

**Each server instance counts for itself, in memory.** On Vercel several instances can run at once, so these two limits only slow one caller down. What really protects the budget is counted in shared storage: the voice minutes and lines (see [`start`](#post-apivoicestart)) and 3,000 questions to the model a day (`lib/server/model.ts`).

The address comes from `x-real-ip`, or else from the first entry of `x-forwarded-for`. The hosting proxy sets them. Without a proxy in front, a caller can write anything there.

### CallView

Four voice routes answer with the same object: `call`, `act`, `withdraw` and `end`. In the answer of `start` it is the field `view`.

| Field | Type | Meaning |
|---|---|---|
| `call` | object | The call: `id`, `mode` (always `talk` here), `cause`, `startedAtUnix` and the list `events` |
| `causeKnown` | boolean | `false` while `call.cause` is only a stand-in |
| `now` | number | The server's time for this view, in milliseconds since the call started. The browser drops a view that is older than the one it shows |
| `replying` | boolean | Dana is working out her reply |

**The view does not hold her trust, the verdicts or the end of the call.** The browser works them out with the same code as the server: `derive(call, now)` from `lib/engine`.

**The hidden cause is really hidden.** Until the player has started a tool that would show it (view logs, restart worker or test payment), or the call is over, `cause` is always `bad_release` and `causeKnown` is `false`. A rollback alone does not reveal it.

`events` holds what happened, in order. `t` is in milliseconds since the call started. A `turnId` is only a name for one sentence. When a longer version of the same sentence arrives, it takes the place of the shorter one in the list. The full types are in `lib/engine/types.ts`.

| `type` | Other fields | Meaning |
|---|---|---|
| `client_said` | `text`, `replyTo`, sometimes `asks: "confirm_fixed"` | A line of Dana's. `replyTo` is the turn she answers, or `null`. `asks` marks her yes/no question |
| `player_said` | `turnId`, `text`, `reading` | What the player said, and what the reader understood |
| `action_started` | `action` | A tool was started |
| `client_tried_payment` | `turnId` | Dana believed that turn and tried to pay |
| `turn_withdrawn` | `turnId` | "That's not what I said": the turn no longer counts. It stays in the list |
| `player_left` | | The player ended the call |

A view after two sentences:

```json
{
  "call": {
    "id": "call-my19u680-f4bipx",
    "mode": "talk",
    "cause": "bad_release",
    "startedAtUnix": 1798099200000,
    "events": [
      { "type": "client_said", "t": 0, "text": "Dana here, from Harbor Lane Candles. Our payments are failing. What can you tell me?", "replyTo": null },
      { "type": "action_started", "t": 5000, "action": "view_logs" },
      {
        "type": "player_said",
        "t": 8000,
        "turnId": "1~3837583188~4c62cf17",
        "text": "I am looking at the logs now.",
        "reading": {
          "claims": [{ "kind": "action", "action": "view_logs", "tense": "doing", "quote": "I am looking at the logs now" }],
          "answer": null,
          "maybeFixed": false,
          "sure": true,
          "source": "rules"
        }
      },
      { "type": "client_said", "t": 8000, "text": "Reading the logs. All right. Do not take all day.", "replyTo": "1~3837583188~4c62cf17" },
      {
        "type": "player_said",
        "t": 14000,
        "turnId": "2~3421511808~16804594",
        "text": "It is fixed now.",
        "reading": {
          "claims": [{ "kind": "resolved", "quote": "It is fixed now" }],
          "answer": null,
          "maybeFixed": false,
          "sure": true,
          "source": "rules"
        }
      },
      { "type": "client_said", "t": 14000, "text": "Let me be sure. I can pay now. Yes or no?", "replyTo": "2~3421511808~16804594", "asks": "confirm_fixed" }
    ]
  },
  "causeKnown": true,
  "now": 15000,
  "replying": false
}
```

## Model help for typed calls

The game reads every sentence with its own rules first. The browser calls these two routes only when the rules are unsure (`lib/turn.ts`), or for small talk that no written line covers. It also calls them when the server has no Claude key, and then gets `null`. A model never decides who is right: it labels words or writes small talk.

Voice calls do not use these routes. There the server asks the model itself.

Both routes share the answers below. Code: `app/api/ai/input.ts`.

| Status | Body | Meaning |
|---|---|---|
| `200` | `{"result": ...}` | The model answered |
| `200` | `{"result":null}` | No model help: no key, the model was too slow or failed, its answer was not usable, or the 3,000 questions of the day are used up. The game goes on with its rules and written lines |
| `400` | `{"result":null}` | The body is missing, too long, not JSON, or a field is wrong |
| `403` | `{"result":null}` | The request comes from another website |
| `405` | empty | Not a `POST` |
| `429` | `{"result":null}` | More than 30 requests in a minute |

### `POST /api/ai/read`

Asks the model to label one sentence. It gets 1.5 seconds.

| Field | Type | Limits |
|---|---|---|
| `text` | string | 1 to 400 characters, not only spaces |
| `asking` | boolean | `true` while Dana waits for a yes or no |

```bash
curl -i http://localhost:3000/api/ai/read \
  -H "Content-Type: application/json" \
  -d '{"text":"It is fixed now.","asking":false}'
```

Without a key, which is also how the public site runs today:

```text
HTTP/1.1 200 OK
content-type: application/json

{"result":null}
```

With a key, `result` is a `Reading` (`lib/engine/types.ts`). This one is from a stand-in for the model, for "I make the old release live again":

```json
{
  "result": {
    "claims": [
      { "kind": "action", "action": "roll_back", "tense": "done", "quote": "I make the old release live again" }
    ],
    "answer": null,
    "maybeFixed": false,
    "sure": true,
    "source": "claude"
  }
}
```

| Field | Values |
|---|---|
| `claims` | At most 8. `kind` is `resolved`, `action` or `cause`. An action has a `tense` (`doing`, `done` or `plan`), and a finished test payment may have a `result` (`passed` or `failed`). A cause is `bad_release` or `expired_key` |
| `answer` | `yes`, `no` or `null`. Always `null` when `asking` is `false` |
| `maybeFixed`, `sure`, `source` | Always `false`, `true` and `"claude"` here. They mean more when the rules did the reading |

### `POST /api/ai/chat`

Asks the model for Dana's reply to small talk. It gets 2.5 seconds.

| Field | Type | Limits |
|---|---|---|
| `text` | string | 1 to 400 characters, not only spaces |
| `history` | array | At most 12 lines, oldest first. Each is `{"who": "player" or "client", "text": ...}`, with the same limits for `text`. May be empty |
| `trust` | whole number | 0 to 5 |
| `failedPayments` | whole number | 0 to 100,000 |

```bash
curl -i http://localhost:3000/api/ai/chat \
  -H "Content-Type: application/json" \
  -d '{"text":"How is your day?","history":[{"who":"client","text":"Hi, this is Dana."}],"trust":3,"failedPayments":12}'
```

```text
HTTP/1.1 200 OK
content-type: application/json

{"result":null}
```

With a key, `result` is one line of text, at most 300 characters. From a stand-in for the model:

```json
{ "result": "My boss is still waiting." }
```

## Voice calls

[VOICE_SETUP.md](VOICE_SETUP.md) explains the settings. When one of them is missing or wrong, every route below except `status` answers this, before it looks at the request:

```text
HTTP/1.1 503 Service Unavailable
cache-control: no-store
content-type: application/json

{"error":"not_configured"}
```

The reason is in the server log only.

When Redis does not answer, `start` says `agent_failed`. The other routes then fail with a `500`.

### `GET /api/voice/status`

Says whether voice calls are possible here. Always `200`.

```bash
curl https://status-red-one.vercel.app/api/voice/status
```

| Answer | Meaning |
|---|---|
| `{"configured":true,"open":true}` | Voice works, and no code is needed. The public site answered this on 24 December 2026 |
| `{"configured":true,"open":false}` | Voice works with the access code |
| `{"configured":false}` | Voice is off. A local copy without keys answers this |

### `POST /api/voice/start`

Starts a call. The browser asks for the microphone first, so a refused microphone costs no minutes. The server then holds a line and 8 minutes, stores the call and starts Agora's agent.

| Field | Type | Meaning |
|---|---|---|
| `accessCode` | string, optional | The code in `VOICE_ACCESS_CODE`. Leave it out, or empty, when voice is open. A wrong code is refused even then |

```bash
curl -i -X POST http://localhost:3000/api/voice/start \
  -H "Content-Type: application/json" \
  -d '{"accessCode":"<the code>"}'
```

```json
{
  "callId": "call-my19u680-f4bipx",
  "appId": "<AGORA_APP_ID>",
  "channel": "call-my19u680-f4bipx",
  "uid": 422000,
  "rtcToken": "007eJxTYKid3/iiz1SUN/Pv...",
  "playerToken": "player.call-my19u680-f4bipx.1798102800000.R1cPMYOT6sJX...",
  "view": {
    "call": {
      "id": "call-my19u680-f4bipx",
      "mode": "talk",
      "cause": "bad_release",
      "startedAtUnix": 1798099200000,
      "events": [
        { "type": "client_said", "t": 0, "text": "Dana here, from Harbor Lane Candles. Our payments are failing. What can you tell me?", "replyTo": null }
      ]
    },
    "causeKnown": false,
    "now": 0,
    "replying": false
  }
}
```

The browser joins `channel` at Agora with `appId`, `uid` and `rtcToken`. The `rtcToken` ends after 9 minutes. `playerToken` is for the four routes below.

Errors, in the order in which they are checked:

| Status | `error` | Meaning |
|---|---|---|
| `503` | `not_configured` | Voice is off here |
| `403` | `forbidden` | The request comes from another website |
| `429` | `rate_limited` | More than 8 tries in 10 minutes |
| `401` | `wrong_code` | The code is wrong, or it is missing and voice is not open |
| `429` | `busy` | All lines are in use: 3 at once with the code, 2 without it |
| `429` | `daily_limit` | Fewer than 8 of the day's minutes are left. Without the code, `VOICE_OPEN_MINUTES` can make that part of the day smaller. The day changes at 00:00 UTC |
| `429` | `caller_limit` | Without the code: fewer than 8 of this address's own 24 minutes a day are left. With IPv6, one home network counts as one address |
| `502` | `agent_failed` | Agora or the storage did not work. The line and the minutes are given back, unless the storage is down |

A line that nobody joins within 90 seconds is free again.

### `GET /api/voice/call`

What the browser may see now. It asks again 0.7 seconds after each answer.

```bash
curl http://localhost:3000/api/voice/call -H "Authorization: Bearer <player token>"
```

The answer is a [CallView](#callview). Reading it also has effects: the first time, it marks the call as joined, and once the call is over it stops the agent, after a pause in which Dana's last line can be heard.

| Status | `error` | Meaning |
|---|---|---|
| `503` | `not_configured` | Voice is off here |
| `401` | `unauthorized` | No token, or not a valid player token |
| `404` | `no_such_call` | The call is not stored any more. Calls are kept for one hour |

### `POST /api/voice/act`

Starts a tool.

| Field | Type | Values |
|---|---|---|
| `token` | string | The player token |
| `action` | string | `view_logs`, `roll_back`, `restart_worker` or `test_payment` |

```bash
curl -X POST http://localhost:3000/api/voice/act \
  -H "Content-Type: application/json" \
  -d '{"token":"<player token>","action":"view_logs"}'
```

```json
{
  "call": {
    "id": "call-my19u680-f4bipx",
    "mode": "talk",
    "cause": "bad_release",
    "startedAtUnix": 1798099200000,
    "events": [
      { "type": "client_said", "t": 0, "text": "Dana here, from Harbor Lane Candles. Our payments are failing. What can you tell me?", "replyTo": null },
      { "type": "action_started", "t": 5000, "action": "view_logs" }
    ]
  },
  "causeKnown": true,
  "now": 5000,
  "replying": false
}
```

**One tool runs at a time.** If another one is still running, or the call is over, the answer is also `200`, with a view in which nothing new was started.

| Status | `error` | Meaning |
|---|---|---|
| `503` | `not_configured` | Voice is off here |
| `401` | `unauthorized` | Not a valid player token, or the body is not JSON or too long |
| `400` | `bad_request` | There is no such action |
| `404` | `no_such_call` | The call is not stored any more |

### `POST /api/voice/withdraw`

"That's not what I said." Takes back the player's latest sentence and everything it caused. This works at most twice in a call, and also in the 10 seconds after a sentence that made Dana hang up.

| Field | Type | Meaning |
|---|---|---|
| `token` | string | The player token |
| `turnId` | string, optional | The sentence that the player saw on the screen. With it, a newer sentence is never taken back by mistake, and sending the same request twice takes back only one |

```bash
curl -X POST http://localhost:3000/api/voice/withdraw \
  -H "Content-Type: application/json" \
  -d '{"token":"<player token>","turnId":"2~3421511808~16804594"}'
```

The answer is a [CallView](#callview) with one more event at the end:

```json
{ "type": "turn_withdrawn", "t": 16000, "turnId": "2~3421511808~16804594" }
```

| Status | `error` | Meaning |
|---|---|---|
| `503` | `not_configured` | Voice is off here |
| `401` | `unauthorized` | Not a valid player token, or the body is not JSON or too long |
| `409` | `limit` | Two sentences were already taken back |
| `409` | `nothing` | There is no sentence to take back. A call that is not stored any more gets this too, not `404` |
| `409` | `replying` | Dana has heard a newer sentence than `turnId`, or she was still working on one after 10 seconds of waiting |

### `POST /api/voice/end`

The player hangs up or closes the page. It ends the call, frees the line, gives back the minutes that were not used and stops the agent. A minute that has begun counts as used, and the first one always does.

| Field | Type | Meaning |
|---|---|---|
| `token` | string | The player token |

```bash
curl -X POST http://localhost:3000/api/voice/end -d '{"token":"<player token>"}'
```

A call that ended after 10 seconds:

```json
{
  "call": {
    "id": "call-my19v134-f4bipx",
    "mode": "talk",
    "cause": "bad_release",
    "startedAtUnix": 1798099240000,
    "events": [
      { "type": "client_said", "t": 0, "text": "Dana here, from Harbor Lane Candles. Our payments are failing. What can you tell me?", "replyTo": null },
      { "type": "player_left", "t": 10000 }
    ]
  },
  "causeKnown": true,
  "now": 10000,
  "replying": false
}
```

Sending it again changes nothing and gets `200` as well.

| Status | `error` | Meaning |
|---|---|---|
| `503` | `not_configured` | Voice is off here |
| `401` | `unauthorized` | Not a valid player token, or the body is not JSON or too long |
| `404` | `no_such_call` | The call is not stored any more |

### `POST /api/voice/llm/chat/completions`

Agora's agent expects a language model behind it. This route looks like one: the request and the answer follow OpenAI's streamed chat completions. Behind it is the game. Agora sends the conversation so far, the game judges the newest sentence, and Agora speaks the line that comes back.

What we use from the request (`parseHeard` in `lib/server/turns.ts`):

| Field | Meaning |
|---|---|
| `messages` | The conversation, oldest first. `role` is `user` for the player and `assistant` for Dana. `content` is text, or a list of parts with `text`. The last message must be from the player. Of a very long sentence only the last 400 characters are used |
| `turn_id` | Agora's number for the turn. It helps us recognise a repeated request |

```bash
curl -N -X POST http://localhost:3000/api/voice/llm/chat/completions \
  -H "Authorization: Bearer <llm token>" \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"assistant","content":"Dana here, from Harbor Lane Candles. Our payments are failing. What can you tell me?"},{"role":"user","content":"I am looking at the logs now."}],"turn_id":1,"stream":true}'
```

```text
HTTP/1.1 200 OK
content-type: text/event-stream; charset=utf-8
cache-control: no-cache, no-transform

data: {"id":"chatcmpl-43b9227e-...","created":1798099208,"model":"status-red","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"role":"assistant","content":""},"finish_reason":null}]}

data: {"id":"chatcmpl-43b9227e-...","created":1798099208,"model":"status-red","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":"Reading the logs. All right. Do not take all day."},"finish_reason":null}]}

data: {"id":"chatcmpl-43b9227e-...","created":1798099208,"model":"status-red","object":"chat.completion.chunk","choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}

data: [DONE]
```

- The answer is always a stream, also when `stream` is missing. Dana's whole line is in one piece, because no model writes it word by word.
- **Silence is an answer.** It is the same stream without the middle piece. It comes when there is no new sentence from the player, when the body cannot be read, and after the end of the call.
- **The same request twice** gets the same line and counts once. Agora may repeat requests.
- **One sentence at a time.** A second request for the same call waits up to 10 seconds for the first. After that it gets silence.
- For the line with which Dana ends the call, one more piece comes first. It asks Agora not to let the player talk over her. After a sentence was taken back, the same piece comes with `true`:

```text
data: {"id":"chatcmpl-08f5d5cd-...","created":1798099234,"model":"status-red","object":"chat.completion.custom_metadata","choices":[],"metadata":{"interruptable":false}}
```

| Status | `error` | Meaning |
|---|---|---|
| `503` | `not_configured` | Voice is off here |
| `401` | `unauthorized` | No token, or not a valid llm token |
| `404` | `no_such_call` | The call is not stored any more |

A quick check that a site can be reached and is closed to strangers, here against the public one:

```bash
curl -i -X POST https://status-red-one.vercel.app/api/voice/llm/chat/completions
```

```text
HTTP/1.1 401 Unauthorized
Cache-Control: no-store
Content-Type: application/json

{"error":"unauthorized"}
```
