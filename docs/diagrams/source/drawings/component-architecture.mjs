import { COLOUR, Diagram } from '../kit.mjs';

const d = new Diagram({
  height: 1084,
  title: 'Which part uses which',
  description:
    'Two sides that meet in the same code. Front end: the pages use components, and components use lib/play. Back end: app/api uses lib/server. Both sides use lib/turn, which takes one sentence in and gives new events out, and lib/claims, which reads the sentence. Everything except the pages uses lib/engine at the bottom, and lib/engine imports nothing outside itself. Three outside packages enter in one place each: agora-rtc-sdk-ng in lib/play, agora-agents in lib/server, @anthropic-ai/sdk in lib/claims.',
});

const talk = COLOUR.rose;
const optional = COLOUR.keyEdge;

d.zone({ x: 30, y: 86, w: 300, h: 432, title: 'Front end', colour: COLOUR.leaf });
d.zone({ x: 670, y: 86, w: 300, h: 432, title: 'Back end', colour: COLOUR.counter });
const shared = d.panel({ x: 360, y: 550, w: 280, h: 292, title: 'Used by both sides', ground: COLOUR.rail });

const pages = d.box({ x: 74, y: 150, w: 238, h: 84, title: 'app/page, app/play', lines: ['start page and game'], code: ['app/page.tsx', 'app/play/page.tsx'] });
const components = d.box({ x: 74, y: 274, w: 238, h: 84, title: 'components', lines: ['the candle shop,', 'the tools, the debrief'], code: ['components/scene/scene.tsx', 'components/call/tools.tsx', 'components/debrief/debrief.tsx'] });
const play = d.box({ x: 74, y: 398, w: 238, h: 96, title: 'lib/play', lines: ['runs Watch and Type,', 'joins the Talk call'], code: ['lib/play/use-local-call.ts', 'lib/play/use-voice-call.ts'] });
const api = d.box({ x: 688, y: 150, w: 238, h: 84, title: 'app/api', lines: ['answers the browser', 'and Agora’s agent'], code: ['app/api/ai/read/route.ts', 'app/api/voice/llm/chat/completions/route.ts'] });
const server = d.box({ x: 688, y: 274, w: 238, h: 220, title: 'lib/server', lines: ['keeps the voice calls,', 'counts the minutes,', 'starts Dana’s agent'], code: ['lib/server/store.ts#createRedisStore', 'lib/server/store.ts#dailyMinutes', 'lib/server/agent.ts#new Agent'] });

const turn = d.box({ x: 380, y: 590, w: 240, h: 84, title: 'lib/turn', lines: ['one sentence in,', 'new events out'], code: 'lib/turn.ts#export async function takeTurn(' });
const claims = d.box({ x: 380, y: 714, w: 240, h: 106, title: 'lib/claims', lines: ['rules read the sentence,', 'Claude helps if unsure'], code: ['lib/claims/rules.ts#readByRules', 'lib/claims/claude.ts'] });
const engine = d.box({
  x: 30, y: 894, w: 940, h: 92, title: 'lib/engine', align: 'middle', kind: 'flame',
  lines: ['the rules of the game: event log, verdicts, Dana’s lines, debrief', 'imports nothing outside itself'],
  code: ['lib/engine/simulate.ts', 'lib/engine/dialogue.ts', 'lib/engine/debrief.ts', 'lib/engine/index.ts'],
});

const agents = d.box({ x: 412, y: 284, w: 176, h: 72, title: 'agora-agents', lines: ['Dana’s voice agent'], kind: 'outside', code: 'package.json#agora-agents' });
const rtc = d.box({ x: 412, y: 410, w: 176, h: 72, title: 'agora-rtc-sdk-ng', lines: ['the live sound'], kind: 'outside', size: 17, code: 'package.json#agora-rtc-sdk-ng' });
const claude = d.box({ x: 682, y: 766, w: 188, h: 64, title: '@anthropic-ai/sdk', lines: ['optional helper'], kind: 'outside', size: 17, code: 'package.json#@anthropic-ai/sdk' });

d.text('An arrow means “uses”', 500, 166, { font: 'bold', size: 18, anchor: 'middle' });
d.text('It points down to the engine,', 500, 192, { fill: COLOUR.key, anchor: 'middle' });
d.text('or out to a package.', 500, 212, { fill: COLOUR.key, anchor: 'middle' });

const engineImport = "from '@/lib/engine";
d.arrow([pages.bottom(), components.top()], { code: ['app/page.tsx#@/components/landing/landing', 'app/play/page.tsx#@/components/call/play'] });
d.arrow([components.bottom(), play.top()], { code: ['components/call/play.tsx#@/lib/play/use-local-call', 'components/call/talk-call.tsx#@/lib/play/use-voice-call'] });
d.arrow([api.bottom(), server.top()], { code: ['app/api/voice/start/route.ts#@/lib/server/voice', 'app/api/ai/input.ts#@/lib/server/model'] });

d.arrow([play.right(), rtc.left()], { colour: talk, code: "lib/play/use-voice-call.ts#import('agora-rtc-sdk-ng')" });
d.arrow([server.left(46 / 220), agents.right()], { colour: talk, code: ["lib/server/agent.ts#from 'agora-agents'", "lib/server/voice.ts#from 'agora-agents'"] });
d.arrow([claims.right(84 / 106), claude.left()], { colour: optional, dashed: true, code: "lib/claims/claude.ts#from '@anthropic-ai/sdk'" });

d.arrow([[276, 499], [276, 632], [380, 632]], { label: ['a typed', 'sentence'], at: [288, 602], code: "lib/play/typed-turn.ts#import { takeTurn } from '@/lib/turn'" });
d.arrow([[724, 499], [724, 632], [620, 632]], { label: ['a spoken', 'sentence'], at: [712, 602], anchor: 'end', code: "lib/server/turns.ts#import { takeTurn } from '@/lib/turn'" });
d.arrow([[192, 499], [192, 742], [380, 742]], { label: 'to ask /api/ai', at: [206, 731], code: "lib/play/use-local-call.ts#import { remoteAi } from '@/lib/claims/remote'" });
d.arrow([[808, 499], [808, 742], [620, 742]], { label: 'to ask Claude', at: [794, 731], anchor: 'end', code: "lib/server/model.ts#import { createClaudeAi } from '@/lib/claims/claude'" });
d.arrow([turn.bottom(), claims.top()], { code: "lib/turn.ts#import { readByRules } from '@/lib/claims/rules'" });

d.arrow([components.left(), [50, 316], [50, 894]], { code: `components/debrief/debrief.tsx#${engineImport}` });
d.arrow([[108, 499], [108, 894]], { code: `lib/play/moment.ts#${engineImport}` });
d.arrow([[500, 842], [500, 894]], { code: [`lib/turn.ts#${engineImport}`, `lib/claims/rules.ts#import { asksToRepeat } ${engineImport}`] });
d.arrow([[892, 499], [892, 894]], { code: `lib/server/voice.ts#${engineImport}` });
d.arrow([api.right(), [950, 192], [950, 894]], { code: `app/api/voice/act/route.ts#import { ACTIONS } ${engineImport}` });

d.legend(
  [
    { label: 'outside package', colour: COLOUR.key },
    { label: 'needed only for Talk', colour: talk, line: true },
    { label: 'does something only with a Claude key', colour: optional, line: true, dashed: true },
  ],
  48,
  1030,
);
d.checkCode('the note', 'app/api/ai/input.ts#@/lib/claims/reading');
d.text('Not drawn: Next.js and React, imports of types only, and one small helper that app/api takes from lib/claims.', 48, 1057, { fill: COLOUR.key });

export default d;
