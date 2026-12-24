import { COLOUR, Diagram } from '../kit.mjs';

const d = new Diagram({
  height: 930,
  title: 'Where everything runs',
  description:
    "The player's browser holds the screens, the game engine for Watch and Type, and the Agora Web SDK for Talk. The Next.js app on Vercel runs the same game engine for voice calls. There the real fault stays secret. Agora carries the sound and runs Dana's voice agent, which asks the app for every line she says. Upstash Redis keeps voice calls and counts minutes and questions to the model. Claude is optional and never judges.",
});

const typed = COLOUR.flame;
const voice = COLOUR.rose;
const optional = COLOUR.keyEdge;

d.zone({ x: 30, y: 86, w: 620, h: 192, title: 'Player’s browser', colour: COLOUR.leaf });
d.zone({ x: 30, y: 352, w: 620, h: 334, title: 'Next.js app on Vercel', titleAt: 248, colour: COLOUR.counter });
d.zone({ x: 768, y: 86, w: 202, h: 600, title: 'Agora', colour: COLOUR.sky });

const engine = d.box({ x: 48, y: 150, w: 156, h: 104, title: 'Game engine', lines: ['runs Watch', 'and Type here'], kind: 'flame', code: ['lib/engine/simulate.ts', 'lib/play/use-local-call.ts#remoteAi'] });
const screens = d.box({ x: 248, y: 150, w: 156, h: 104, title: 'Screens', lines: ['the candle shop,', 'tools, debrief'], code: ['components/call/call-screen.tsx', 'components/debrief/debrief.tsx'] });
const sdk = d.box({ x: 448, y: 150, w: 184, h: 104, title: 'Agora Web SDK', lines: ['your microphone,', 'Dana’s voice'], code: 'lib/play/use-voice-call.ts#agora-rtc-sdk-ng' });

const ai = d.box({ x: 48, y: 416, w: 156, h: 96, title: '/api/ai', lines: ['two questions', 'to a model'], code: ['app/api/ai/read/route.ts', 'app/api/ai/chat/route.ts'] });
const model = d.box({ x: 48, y: 564, w: 156, h: 96, title: 'Model gate', lines: ['3,000 questions', 'a day, no more'], code: 'lib/server/model.ts#DAILY_MODEL_CALLS = 3000' });
const same = d.box({ x: 248, y: 416, w: 156, h: 244, title: 'Game engine', lines: ['runs Talk here,', 'so the real fault', 'stays secret'], kind: 'flame', code: ['lib/server/turns.ts#takeTurn', 'lib/turn.ts', 'lib/server/voice.ts#function hideCause'] });
d.panel({ x: 440, y: 402, w: 196, h: 270, title: 'Voice calls' });
const routes = d.box({ x: 452, y: 440, w: 172, h: 98, title: '/api/voice', lines: ['start, press a tool,', 'take back, hang up'], code: ['app/api/voice/start/route.ts', 'app/api/voice/act/route.ts', 'app/api/voice/withdraw/route.ts', 'app/api/voice/end/route.ts'] });
const llm = d.box({ x: 452, y: 558, w: 172, h: 98, title: '/api/voice/llm', lines: ['answers in place of', 'a language model'], code: 'app/api/voice/llm/chat/completions/route.ts' });

const channel = d.box({ x: 784, y: 150, w: 170, h: 104, title: 'Voice channel', lines: ['you and Dana', 'meet here'], kind: 'outside' });
const agent = d.box({ x: 784, y: 434, w: 170, h: 222, title: 'Dana’s agent', lines: ['Deepgram turns', 'speech into text,', 'MiniMax turns text', 'into speech'], kind: 'outside', code: ['lib/server/agent.ts#DeepgramSTT', 'lib/server/agent.ts#MiniMaxTTS'] });

const claude = d.box({ x: 48, y: 762, w: 156, h: 92, title: 'Claude', lines: ['optional,', 'never judges'], kind: 'outside', code: 'lib/claims/claude.ts#claude-haiku-5-5' });
const redis = d.box({ x: 452, y: 762, w: 172, h: 92, title: 'Upstash Redis', lines: ['keeps voice calls', 'and the limits'], kind: 'outside', code: 'lib/server/store.ts#createRedisStore' });

d.arrow([screens.left(), engine.right()], { colour: typed, both: true });
d.arrow([screens.right(), sdk.left()], { colour: voice, both: true });
d.arrow([sdk.right(), channel.left()], { colour: voice, both: true, label: 'live sound', at: [709, 190], anchor: 'middle' });
d.arrow([channel.bottom(), agent.top()], { colour: voice, both: true });
d.arrow([engine.bottom(), ai.top()], { colour: optional, dashed: true, label: ['unclear words,', 'small talk'], at: [140, 310] });
d.arrow([screens.bottom(), [326, 304], [596, 304], [596, 440]], { colour: voice, both: true, label: 'your buttons, the call so far', at: [342, 330] });
d.arrow([ai.bottom(), model.top()], { colour: optional, dashed: true });
d.arrow([[248, 612], model.right()], { colour: optional, dashed: true });
d.arrow([[440, 538], same.right()], { colour: voice, both: true });
d.arrow([routes.right(), [784, 489]], { colour: voice, label: 'start, stop', at: [709, 478], anchor: 'middle' });
d.arrow([llm.right(), [784, 607]], { colour: voice, both: true, label: 'your words', at: [709, 596], anchor: 'middle' });
d.label('her next line', [709, 630], { colour: voice, anchor: 'middle' });
d.arrow([model.bottom(), claude.top()], { colour: optional, dashed: true });
d.arrow([[182, 665], [182, 724], [488, 724], [488, 762]], { colour: optional, dashed: true, label: 'counts the questions', at: [335, 714], anchor: 'middle', code: 'lib/server/model.ts#countModelCall' });
d.arrow([[556, 672], [556, 762]], { colour: voice, both: true });

d.legend(
  [
    { label: 'the same code in both places', colour: COLOUR.flame },
    { label: 'not our code', colour: COLOUR.key },
    { label: 'Watch and Type', colour: typed, line: true },
    { label: 'Talk', colour: voice, line: true },
    { label: 'works only with a Claude key', colour: optional, line: true, dashed: true },
  ],
  48,
  896,
);

export default d;
