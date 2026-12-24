# Setting up "Talk" mode

"Watch" and "Type" work without any of this. "Talk" needs an Agora project and a public https address.

**Why localhost is not enough:** Agora's servers call this app for every sentence the player says, to get Dana's answer. They cannot reach `localhost`, so there the call would start, Dana would greet you, and then she would never answer.

## 1. Agora Console (console.agora.io)

1. Create a project. New projects have Conversational AI and token authentication on.
2. On the Home page, open **Manage credentials** on the project's card. Copy the **App ID** and the **Primary certificate**.
3. Older project: open **RTC Services** and check that **Conversational AI Engine** is enabled, and that the project has a primary certificate.

You do not need a customer ID and secret, or a Deepgram or MiniMax key.

## 2. Variables

**On Vercel, the short way:** log in with `npx vercel login`, add Upstash Redis to the project, set `PUBLIC_BASE_URL`, then run this in your own terminal. It asks for the two Agora values, checks them with Agora, makes the signing secret and the access code, and stores all of them in the project.

```bash
node scripts/voice-keys.mjs <vercel-project> <vercel-team>
```

Fill these in yourself, in `.env.local` or in your host's settings. Never paste them into a chat, a ticket or a commit.

| Variable | Value |
|---|---|
| `AGORA_APP_ID`, `AGORA_APP_CERTIFICATE` | From step 1. 32 letters and digits each. |
| `PUBLIC_BASE_URL` | The https address of this app, for example `https://status-red.example.com` |
| `CALL_SIGNING_SECRET` | Long random text, at least 16 characters. Make one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `VOICE_ACCESS_CODE` | What a judge types to start a call. At least 12 characters, or voice stays off: calls spend your Agora minutes. |
| `VOICE_OPEN` | Optional. `1` lets anyone call without the code. Then one address (one home or office) gets at most 24 minutes a day, so one visitor cannot use up the day for everybody. At most two such calls run at once: the third line is kept for somebody with the code. The address is stored only as a keyed hash, for two days. Set `VOICE_DAILY_MINUTES` to what you are ready to pay for. |
| `VOICE_OPEN_MINUTES` | Optional, only with `VOICE_OPEN=1`. Calls without the code are refused once this many of the day's minutes are used, also when calls with the code used them. The rest is kept for the code. |
| `VOICE_DAILY_MINUTES` | Optional, 120 if empty. Only a number, 8 or more, or voice stays off. A call sets 8 aside and gives back what it did not use. When nobody joins within 90 seconds it frees its line, but the 8 minutes stay spent, because its agent may still be there. The count restarts at 00:00 UTC. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Upstash Redis (REST). Required on Vercel. Leave empty on one local server. |
| `VOICE_DEBUG` | `1` for the first calls, then remove it. Logs the shape of Agora's requests, never the words or keys. |

**With `ANTHROPIC_API_KEY` set**, also set a monthly spend limit for that key's workspace in the Claude Console. Anyone who can open the game can make it ask the model. The app stops at 3,000 questions a day in total and then plays on without a model. That total is only exact with Redis: without it, every server instance counts for itself.

## 3. A public address

**Vercel:** set the variables for Production, then deploy again, because a change only reaches new deployments. Use the production address. Deployment Protection on preview addresses blocks Agora.

**Your own computer:** run `npm run build`, then `npm start`, and point an https tunnel at port 3000. Put the tunnel's address in `PUBLIC_BASE_URL` and restart. Open the game at that address too.

## 4. Check before you call

1. Open `/api/voice/status`. It must say `"configured":true`. If it says `false`, the server log names the variable to fix.
2. Run `curl.exe -i -X POST https://YOUR-ADDRESS/api/voice/llm/chat/completions`

| Answer | Meaning |
|---|---|
| 401 with `{"error":"unauthorized"}` | Good. Agora can get in, strangers cannot. |
| 401 or a redirect with a web page | The host's own protection is in the way. Turn it off for this address. |
| 503 `not_configured` | A variable is missing in this deployment. |
| 404, or no answer | Wrong address, or the tunnel is down. |

## 5. The first call: five minutes

Keep the server log open. Use Chrome and headphones. Each sentence should add one `voice llm:` line.

| Do this | Should happen | If not |
|---|---|---|
| Start a call | Dana greets you within about 10 seconds | "Dana could not join the call": see the next table. "Dana's line is silent": the agent started but no sound came. Check the voice in `lib/server/agent.ts`. |
| "Hi Dana, I am looking at the logs now." | Your words on screen, then an answer in a few seconds | No `voice llm:` line: Agora cannot reach `PUBLIC_BASE_URL`. `refused, no valid key`: the key arrives in another header, and the line lists the headers. "Sorry, the line broke up.": our answer failed or was too slow, and the line shows the time. |
| "I am rolling back", wait 2 seconds, "the last release." | One sentence on screen | Two: raise `silence_duration_ms` in `lib/server/agent.ts`. |
| Talk while Dana is talking | She stops. The next line's history shows `:cut` | She talks on: look at `start_of_speech` in the same file. |
| "It is fixed now." then "No, not yet." | She asks yes or no, then waits | She tries to pay: copy the two `voice llm:` lines into the bug report. They hold no words. |
| Press "That's not what I said" | Only the last sentence is taken back | |
| Turn Wi-Fi off for 5 seconds | The call comes back and Dana does not greet you again | A second greeting: `greeting_configs` is not applied. |
| Look through the log | After `-> silent` Dana says nothing | She says "Sorry, the line broke up.": Agora treats an empty answer as a failure. |
| Hang up | Dana leaves. A new call starts at once | "All voice lines are busy": the old call was not closed. Read the log for `stopping the voice agent failed`. |
| Start again, and close the tab while it still says "Calling" | After 90 seconds three new calls can run at once | "All voice lines are busy" for 9 minutes: Redis refused a script. Read the log for `redis:`. |
| Start again, then close the tab during the call | The agent leaves within about a minute | Agora Console still shows it: it ends 9 minutes after the start at the latest, if Agora ends agents whose token has expired. That is not confirmed yet. |

When Dana cannot join, the log says `starting a voice call failed:` and one of these:

| Log | Fix |
|---|---|
| `403 ServiceNotEnabled` | Enable Conversational AI Engine for this project. |
| `401` or `403 InvalidPermission` | App ID and certificate are not from the same project, or the certificate was replaced. |
| `403 AccountSuspended` | Check the account's balance and status in the Console. |
| `400` | Agora refused a setting. The text after it names the field. |
| `429` | Too many agents at once. Wait, or ask Agora for a higher limit. |
| `503`, `504`, `AgoraTimeoutError` | Agora is busy. Try again in a minute. |
