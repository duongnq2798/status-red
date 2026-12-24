import { COLOUR, Diagram } from '../kit.mjs';

const d = new Diagram({
  height: 1030,
  title: 'How the game goes online',
  description:
    'On your computer, npm run dev runs Watch and Type with no key, and npm test runs the same tests as GitHub. A git push goes to GitHub, where Actions runs the typecheck, all tests and a check of these drawings. GitHub is not linked to Vercel, so a push does not deploy: somebody types vercel deploy --prod, which sends the code from the computer to Vercel. There the start page is made once, at the build, and /play and /api run as functions in Singapore. Settings switch on more. Nothing set gives Watch and Type. ANTHROPIC_API_KEY adds help with unclear words, which is off on the public site today. The Agora, address, secret, access and Redis settings together give Talk, which is on.',
});

const soft = COLOUR.key;

d.zone({ x: 30, y: 86, w: 282, h: 406, title: 'Your computer', colour: COLOUR.leaf });
d.zone({ x: 440, y: 86, w: 530, h: 166, title: 'GitHub', colour: COLOUR.counter });
d.zone({ x: 440, y: 326, w: 530, h: 166, title: 'Vercel', note: 'status-red-one.vercel.app', colour: COLOUR.counter });

// Four commands. The last two have an arrow to the place they change.
const command = (y, title, line, code) => d.box({ x: 48, y, w: 246, h: 66, title, lines: [line], code });
command(150, 'npm run dev', 'Watch and Type, with no key', 'package.json#"dev": "next dev"');
command(236, 'npm test', 'the same tests as Actions', 'package.json#"test": "vitest run"');
const push = command(322, 'git push', 'sends the code to GitHub');
const deploy = command(408, 'vercel deploy --prod', 'sends the code to Vercel', '.vercelignore');

const source = d.box({ x: 458, y: 150, w: 188, h: 78, title: 'Source code', lines: ['public,', 'branch main'], code: '.github/workflows/test.yml#branches: [main]' });
const actions = d.box({ x: 746, y: 150, w: 206, h: 78, title: 'Actions', lines: ['typecheck, all tests,', 'and these drawings'], code: ['.github/workflows/test.yml#npm run typecheck', '.github/workflows/test.yml#npm test', '.github/workflows/test.yml#docs/diagrams/source'] });
d.box({ x: 458, y: 390, w: 238, h: 78, title: 'Start page', lines: ['made once, at the build'], code: 'app/page.tsx' });
d.box({ x: 714, y: 390, w: 238, h: 78, title: '/play and /api', lines: ['functions in Singapore'], code: ['app/play/page.tsx#await searchParams', 'app/api/voice/status/route.ts#force-dynamic'] });

d.arrow([push.right(), [376, 355], [376, 189], source.left()]);
d.arrow([source.right(), actions.left()], { label: ['push', 'to main'], at: [692, 158], anchor: 'middle' });
d.arrow([deploy.right(), [440, 441]]);
d.candle(466, 303, COLOUR.keyEdge, { lit: false });
d.text('Not linked: a push does not deploy. Somebody types the command.', 486, 297);

d.zone({ x: 30, y: 526, w: 940, h: 474, title: 'What each setting switches on', note: 'in .env.local at home, or in the Vercel project, then deploy again', colour: COLOUR.counter });

/** A group of settings. Its candle burns when the public site has them. */
function card({ x, y, w, h, title, wax, lit = true }) {
  d.panel({ x, y, w, h, title: '' });
  d.candle(x + 26, y + 46, wax, { lit });
  d.text(title, x + 46, y + 42, { font: 'bold', size: 18 });
}
/** Its key, and beside it what it is for. */
function setting(names, y, words, code = names.map((name) => `.env.example#${name}=`)) {
  const h = 16 + names.length * 20;
  d.box({ x: 414, y, w: 248, h, title: names, size: 15, code });
  words.forEach((line, i) => d.text(line, 680, y + h / 2 + 5 + (i - (words.length - 1) / 2) * 20, { fill: soft }));
}

card({ x: 48, y: 590, w: 330, h: 122, title: 'Watch and Type', wax: COLOUR.flame });
d.text('Nothing to set. The game itself runs', 66, 666, { fill: soft });
d.text('in the player’s browser.', 66, 686, { fill: soft });

card({ x: 48, y: 730, w: 330, h: 168, title: 'Help with unclear words', wax: COLOUR.keyEdge, lit: false });
d.box({ x: 66, y: 792, w: 206, h: 36, title: 'ANTHROPIC_API_KEY', size: 15, code: ['.env.example#ANTHROPIC_API_KEY=', 'lib/claims/claude.ts#if (!apiKey) return null'] });
d.text('Claude labels them. Without the key', 66, 858, { fill: soft });
d.text('our rules work alone.', 66, 878, { fill: soft });

card({ x: 396, y: 590, w: 556, h: 392, title: 'Talk, only with all of these', wax: COLOUR.rose });
setting(['AGORA_APP_ID', 'AGORA_APP_CERTIFICATE'], 654, ['the Agora project that', 'carries the calls']);
setting(['PUBLIC_BASE_URL'], 728, ['where Agora asks for Dana’s next', 'line; at home, an https tunnel'], ['.env.example#PUBLIC_BASE_URL=', 'docs/VOICE_SETUP.md#https tunnel']);
setting(['CALL_SIGNING_SECRET'], 782, ['signs the tokens of each call']);
setting(['VOICE_ACCESS_CODE', 'or VOICE_OPEN=1'], 836, ['a code to start a call,', 'or open to everybody'], ['.env.example#VOICE_ACCESS_CODE=', '.env.example#VOICE_OPEN=']);
setting(['KV_REST_API_URL', 'KV_REST_API_TOKEN'], 910, ['only on Vercel: Upstash Redis', 'keeps calls; at home, memory'], ['.env.example#KV_REST_API_URL=', '.env.example#KV_REST_API_TOKEN=', 'lib/server/store.ts#createMemoryStore()']);

d.candle(74, 956, COLOUR.counter);
d.text('on at the public site today', 94, 951, { fill: soft, on: COLOUR.rail });
d.candle(300, 956, COLOUR.keyEdge, { lit: false });
d.text('off today', 320, 951, { fill: soft, on: COLOUR.rail });

export default d;
