import { COLOUR, Diagram } from '../kit.mjs';

const d = new Diagram({
  height: 1204,
  title: 'One voice call, message by message',
  description:
    'Start: the player’s browser gets the microphone, then asks the Next.js app for a call. The app reserves a line and 8 minutes in Redis in one step, saves the call and the real fault, and starts Dana’s agent at Agora with a key for this call only. The browser gets the channel, a token to join the sound and a token for our app, joins, and Dana says hello. Every sentence: the player speaks to Agora, and Agora sends the words as text to the app. The app locks the call in Redis, reads it, lets the game decide, stores all events in one write and unlocks. It sends Dana’s line to Agora in the form of a language model’s answer, and Agora speaks it. Meanwhile: tools add events to the call, and the browser asks for news every 0.7 seconds. The app reads the call from Redis and keeps the real fault secret until a tool can show it. The end: the app frees the line, gives back unused minutes, stops the agent, and sends the call with the real fault.',
});

const sound = COLOUR.rose;
// In this order one sentence runs from left to right, and her answer comes back.
const browser = 200;
const agora = 428;
const app = 656;
const redis = 884;

const VOICE = 'lib/server/voice.ts';
const TURNS = 'lib/server/turns.ts';
const HOOK = 'lib/play/use-voice-call.ts';

for (const { y, h, title } of [
  { y: 142, h: 304, title: 'Start' },
  { y: 456, h: 352, title: 'Every sentence' },
  { y: 818, h: 178, title: 'Meanwhile' },
  { y: 1006, h: 146, title: 'The end' },
]) d.panel({ x: 30, y, w: 940, h, title, ground: COLOUR.rail });
for (const x of [browser, agora, app, redis]) d.lifeline(x, 134, 1144);

const head = (x, title, kind, code) => d.box({ x: x - 86, y: 84, w: 172, h: 42, title, kind, code, align: 'middle' });
head(browser, 'Your browser', 'key', HOOK);
head(agora, 'Agora', 'outside', 'lib/server/agent.ts#AgoraClient');
head(app, 'Next.js app', 'key', 'app/api/voice/start/route.ts');
head(redis, 'Upstash Redis', 'outside', 'lib/server/store.ts#createRedisStore');

/** The words stand above the line, in the middle between the two. */
function message(from, to, y, words, { colour, code } = {}) {
  const lines = [words].flat();
  const side = Math.sign(to - from);
  // The ground behind the words must not cut the arrowhead.
  for (const line of lines) if (d.measure(line, { font: 'medium' }) > Math.abs(to - from) - 46) d.problems.push(`"${line}" is too wide for its arrow`);
  d.arrow([[from + 5 * side, y], [to - 5 * side, y]], {
    colour,
    code,
    label: lines,
    at: [(from + to) / 2, y - 9 - (lines.length - 1) * 19.8],
    anchor: 'middle',
  });
}

d.box({ x: browser - 103, y: 153, w: 206, h: 58, title: 'Microphone first', lines: ['no minutes are used yet'], align: 'middle', code: `${HOOK}#createMicrophoneAudioTrack` });
message(browser, app, 240, 'start a call', { code: ['app/api/voice/start/route.ts', `${HOOK}#post('start'`] });
message(app, redis, 274, ['reserve a line and', '8 minutes, in one step'], { code: ['lib/server/store.ts#const RESERVE', `${VOICE}#store.reserve(`] });
message(app, redis, 306, 'save the call and its fault', { code: `${VOICE}#store.create(record)` });
message(app, agora, 338, ['start Dana’s agent, with', 'a key for this call only'], { code: [`${VOICE}#createToken('llm', call.id`, 'lib/server/agent.ts#apiKey: input.llmToken'] });
message(app, browser, 370, 'the channel, a sound token, a player token', { code: [`${VOICE}#rtcToken: generateRtcToken`, `${VOICE}#playerToken: createToken`] });
message(browser, agora, 402, 'join with the microphone', { colour: sound, code: [`${HOOK}#client.join(`, `${HOOK}#client.publish(`] });
message(agora, browser, 434, 'Dana says hello', { colour: sound, code: 'lib/server/agent.ts#greetingMessage' });

// The call is locked for as long as this bar is.
d.back.push(`<rect x="${redis - 4}" y="554" width="8" height="180" rx="4" fill="${COLOUR.keyEdge}"/>`);
d.text('locked', redis + 14, 649, { font: 'medium', fill: COLOUR.keyEdge, on: COLOUR.rail });
message(browser, agora, 490, 'you speak', { colour: sound });
message(agora, app, 522, ['your words as text,', 'with that key'], { code: ["app/api/voice/llm/chat/completions/route.ts#readToken('llm'", `${TURNS}#parseHeard`] });
message(app, redis, 554, 'lock the call', { code: `${TURNS}#withCallLock` });
message(redis, app, 586, 'the call so far', { code: `${TURNS}#store.read(callId)` });
d.box({ x: app - 110, y: 598, w: 220, h: 98, title: 'The game decides', lines: ['rules read your words,', 'the engine checks them', 'and writes Dana’s line'], kind: 'flame', align: 'middle', code: [`${TURNS}#takeTurn(base`, 'lib/turn.ts#readByRules', 'lib/turn.ts#respond('] });
message(app, redis, 730, 'all events in one write', { code: `${TURNS}#store.append(callId, [...superseded, ...events])` });
message(app, agora, 764, ['Dana’s line, as if from', 'a language model'], { code: 'app/api/voice/llm/chat/completions/route.ts#chat.completion.chunk' });
message(agora, browser, 796, 'Dana’s voice', { colour: sound, code: 'lib/server/agent.ts#withTts' });

message(browser, app, 852, 'you press a tool', { code: ['app/api/voice/act/route.ts', `${HOOK}#post('act'`] });
message(app, redis, 884, 'add it to the call', { code: `${VOICE}#store.append(callId, [event])` });
message(browser, app, 916, 'anything new? every 0.7 s', { code: [`${HOOK}#POLL_MS = 700`, 'app/api/voice/call/route.ts'] });
message(redis, app, 948, 'the call so far', { code: `${VOICE}#const stored = await store.read(callId)` });
message(app, browser, 982, ['the call so far, but the real fault', 'is secret until a tool can show it'], { code: `${VOICE}#function hideCause` });

message(browser, app, 1040, 'the call is over, or the page closes', { code: ['app/api/voice/end/route.ts', `${HOOK}#sendBeacon('/api/voice/end'`] });
message(app, redis, 1074, ['free the line, give back', 'unused minutes'], { code: ['lib/server/store.ts#const RELEASE', `${VOICE}#CALL_MINUTES - used`] });
message(app, agora, 1106, 'stop Dana’s agent', { code: `${VOICE}#stopAgent(config, record.agentId)` });
message(app, browser, 1138, 'the call and the real fault', { code: `${VOICE}#return viewCall(store, config, callId)` });

d.legend(
  [
    { label: 'live sound', colour: sound, line: true },
    { label: 'a request or its answer', colour: COLOUR.counter, line: true },
    { label: 'the game engine', colour: COLOUR.flame },
    { label: 'not our code', colour: COLOUR.key },
  ],
  44,
  1178,
);

export default d;
