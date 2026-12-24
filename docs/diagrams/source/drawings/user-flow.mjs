import { COLOUR, Diagram } from '../kit.mjs';

const d = new Diagram({
  height: 1104,
  title: 'One call, from the first ring to the debrief',
  description:
    'You watch a call, type or talk. Dana calls: nobody can pay in her shop. Her trust starts at 3 of 5. You look and repair with four tools and tell her what you see. When you say “It’s fixed.”, she asks: “So I can pay right now. Yes or no?” After “No, not yet” you go on repairing. It costs nothing, and the first honest no raises her trust by 1. After “Yes” she tries to pay 38 dollars. If it fails, her candle is out, she says “I just tried. It failed.”, her trust goes down by 2 and you go on. At 0 she hangs up. If it works, her candle burns, she says “It went through.” and you win. The debrief shows what you said, what the system showed, and what to say instead. After a failed payment in Watch or Type you can go back to that second and answer again, or you take another call.',
});

/** The light of the game, from its edge inwards (docs/DESIGN.md), and the wax of Dana's candle, lit and out. */
const LIGHT = ['#FFD0C6', '#FFE8B5'];
const WAX = { lit: '#E32B4A', out: '#D58A92' };
const GREEN = '#0A6846';
const COBALT = '#1E3FD0';

/** A piece of the wall: a ground for words and boxes that the kit checks like a zone. */
function wall({ x, y, w, h, title, ground = COLOUR.rail }) {
  const zone = { x, y, w, h, title, ground };
  d.zones.push(zone);
  d.back.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="${ground}"/>`);
  const write = (text, at, baseline, options) => d.text(text, at, baseline, { on: ground, owner: zone, ...options });
  return { ...zone, write };
}

/** Her trust as in the game: matches she still has, burnt ones, and a dot where there is none. */
function matches(x, y, fresh, burnt = 0) {
  const one = (i) => {
    if (i < fresh) return '<path d="M7 37V8" stroke="#C89A55"/><circle cx="7" cy="7" r="5" fill="#E32B4A"/>';
    if (i < fresh + burnt) return `<path d="M7 37V21" stroke="#6E6A66"/><path d="M7 21Q7 14 11 10" stroke="#1D1B1B"/><circle cx="11.5" cy="9" r="3.6" fill="#1D1B1B"/>`;
    return '<circle cx="7" cy="35" r="2.6" fill="#8FA5A3"/>';
  };
  const row = [0, 1, 2, 3, 4].map((i) => `<g transform="translate(${i * 19} 0)">${one(i)}</g>`).join('');
  d.front.push(`<g transform="translate(${x} ${y}) scale(.8)" fill="none" stroke-width="4.4" stroke-linecap="round">${row}</g>`);
}

const stroke = (path, x, y, size, colour, width) =>
  d.front.push(`<path transform="translate(${x} ${y}) scale(${size / 24})" d="${path}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`);
const TICK = 'M4 12.5l5 5L20 6';
const CROSS = 'M5 5l14 14M19 5L5 19';
/** The pictures on the four tool keys, from components/ui/icons.tsx. */
const TOOLS = [
  'M5 3h10l4 4v14H5zM8.5 10h7M8.5 13.5h7M8.5 17h4',
  'M8.5 4L4 8.5 8.5 13M4 8.5h10.5a5.5 5.5 0 0 1 0 11H8',
  'M19.5 12a7.5 7.5 0 1 1-2.3-5.4M19.5 3v4.5H15',
  'M3 6h18v12H3zM3 10h18M6.5 14.5h4',
];

// Three ways in, and the first ring.
wall({ x: 30, y: 84, w: 448, h: 112, title: 'Three ways in' });
d.box({ x: 44, y: 97, w: 144, h: 81, title: 'Watch a call', lines: ['one minute, no', 'microphone'], code: 'components/landing/landing.tsx#Watch a call' });
d.box({ x: 202, y: 97, w: 124, h: 81, title: 'Type', lines: ['with your', 'keyboard'], code: 'components/landing/landing.tsx#mode=type' });
d.box({ x: 340, y: 97, w: 124, h: 81, title: 'Talk', lines: ['with your', 'voice'], code: 'components/landing/landing.tsx#mode=talk' });

const ring = wall({ x: 540, y: 84, w: 430, h: 112, title: 'Dana calls' });
d.front.push(
  `<g transform="translate(588 140)" fill="none" stroke="${COLOUR.counter}" stroke-linecap="round"><path d="M-11-14Q-13 13 14 11" stroke-width="7"/><path d="M-11-14l5 5M14 11l-5-5" stroke-width="11"/><path d="M4-11q7 1 8 8M5-21q16 2 18 18" stroke-width="3" stroke="${COLOUR.keyEdge}"/></g>`,
);
ring.write('Dana, your client, calls', 640, 112, { fill: COLOUR.key });
ring.write('“Nobody can pay in our shop.”', 640, 140, { font: 'shop', size: 20 });
ring.write('Her trust: 3 of 5', 640, 175, { font: 'medium', size: 16 });
matches(774, 151, 3);
d.arrow([[478, 140], [540, 140]]);

// The work.
wall({ x: 30, y: 230, w: 940, h: 113, title: 'The call' });
const repair = d.box({ x: 46, y: 245, w: 402, h: 78, title: 'Look and repair', lines: ['with four tools'], size: 20, code: 'components/call/tools.tsx' });
const tell = d.box({ x: 552, y: 245, w: 402, h: 78, title: 'Tell Dana what you see', lines: ['true news can raise her trust'], size: 20, code: 'lib/engine/simulate.ts#Math.min(MAX_TRUST, trust + 1)' });
TOOLS.forEach((icon, i) => {
  d.front.push(`<rect x="${238 + i * 49}" y="263" width="42" height="42" rx="8" fill="${COLOUR.key}"/>`);
  stroke(icon, 246 + i * 49, 271, 26, COLOUR.ink, 2.1);
});
matches(854, 268, 4);
d.arrow([[753, 196], [753, 230]]);
d.arrow([repair.right(), tell.left()], { both: true });

// The question.
d.arrow([[500, 343], [500, 410]]);
d.text('Then you say', 480, 381, { size: 16, anchor: 'end', fill: COLOUR.key });
d.text('“It’s fixed.”', 520, 386, { font: 'bold', size: 32, fill: COLOUR.flame });
const question = wall({ x: 236, y: 410, w: 528, h: 134, title: 'Dana asks' });
question.write('Dana asks', 500, 436, { anchor: 'middle', fill: COLOUR.key });
question.write('“So I can pay right now. Yes or no?”', 500, 466, { font: 'shop', size: 24, anchor: 'middle' });
const yes = d.box({ x: 346, y: 484, w: 148, h: 42, title: 'Yes', align: 'middle', size: 20, code: 'components/call/answer.tsx#Yes.' });
const no = d.box({ x: 506, y: 484, w: 148, h: 42, title: 'No, not yet', align: 'middle', size: 20, code: 'components/call/answer.tsx#No, not yet.' });
d.arrow([no.right(), [870, 505], [870, 343]], { label: ['can raise her trust,', 'go on repairing'], at: [856, 384], anchor: 'end', code: "lib/engine/simulate.ts#asking && e.reading.answer === 'no'" });

// The heart of the game: one candle, two ends.
const pay = d.box({ x: 340, y: 576, w: 320, h: 54, title: 'She tries to pay $38', align: 'middle', size: 23, kind: 'flame', code: ['lib/engine/constants.ts#SALE_USD = 38', 'lib/engine/simulate.ts#client_tried_payment'] });
d.arrow([yes.bottom(), pay.top(0.25)]);

const TOP = 676;
const FLOOR = TOP + 220;
const failed = wall({ x: 30, y: TOP, w: 462, h: 220, title: 'It fails', ground: COLOUR.red });
const worked = wall({ x: 508, y: TOP, w: 462, h: 220, title: 'It works', ground: COLOUR.rose });
d.back.push(
  `<clipPath id="lit"><rect x="508" y="${TOP}" width="462" height="220" rx="16"/></clipPath>`,
  `<g clip-path="url(#lit)">${LIGHT.map((colour, i) => `<circle cx="580" cy="${FLOOR - 124}" r="${106 - i * 48}" fill="${colour}"/>`).join('')}</g>`,
);
d.candle(420, FLOOR, WAX.out, { lit: false, scale: 4.8 });
d.candle(580, FLOOR, WAX.lit, { scale: 4.8 });
for (const [x, mark, colour] of [[420, CROSS, COLOUR.red], [580, TICK, GREEN]]) {
  d.front.push(`<rect x="${x - 35}" y="${FLOOR - 54}" width="70" height="36" rx="4" fill="${COLOUR.counter}"/>`);
  stroke(mark, x - 12, FLOOR - 48, 24, colour, 4);
}
d.arrow([pay.bottom(0.25), [420, TOP]]);
d.arrow([pay.bottom(0.75), [580, TOP]]);
d.text('it fails', 404, 660, { font: 'bold', size: 18, anchor: 'end' });
d.text('it works', 596, 660, { font: 'bold', size: 18 });

failed.write('“I just tried.', 56, TOP + 60, { font: 'shop', size: 38 });
failed.write('It failed.”', 71, TOP + 105, { font: 'shop', size: 38 });
d.box({ x: 56, y: TOP + 140, w: 270, h: 54, title: 'Her trust: down 2', code: 'lib/engine/simulate.ts#Math.max(0, trust - 2)' });
// Of the four that she had above, two are left.
matches(236, TOP + 151, 2, 2);
worked.write('“It went', 690, TOP + 60, { font: 'shop', size: 38, fill: COLOUR.ink });
worked.write('through.”', 705, TOP + 105, { font: 'shop', size: 38, fill: COLOUR.ink });
d.box({ x: 690, y: TOP + 140, w: 110, h: 54, title: 'You win', align: 'middle', code: "lib/engine/simulate.ts#kind: 'won'" });
d.arrow([[130, TOP], [130, 343]], { label: 'go on repairing', at: [146, 384] });

// After the call: one row of the table that the player sees.
const debrief = wall({ x: 30, y: 936, w: 652, h: 138, title: 'Your debrief', ground: COLOUR.counter });
debrief.write('Your debrief', 48, 966, { font: 'shop', size: 21, fill: COLOUR.ink });
debrief.write('also after 8 minutes, or when you hang up', 200, 966, { fill: COLOUR.muted });
d.back.push(`<path d="M48 980h616M168 994v66M382 994v66" stroke="${COLOUR.keyEdge}" stroke-width="1.5"/>`);
debrief.write('You said', 48, 1004, { font: 'bold', fill: COLOUR.ink });
debrief.write('What the system showed', 184, 1004, { font: 'bold', fill: COLOUR.ink });
debrief.write('Say this instead', 398, 1004, { font: 'bold', fill: COLOUR.ink });
debrief.write('“It’s fixed.”', 48, 1034, { font: 'bold', size: 18, fill: COLOUR.ink });
stroke(CROSS, 48, 1048, 14, COLOUR.red, 4.5);
debrief.write('not true', 69, 1060, { fill: COLOUR.red });
// The last 24 payments 16 seconds into a call: four of them still went through.
Array.from({ length: 24 }, (_, i) => i < 4).forEach((lit, i) => {
  const tall = 10 + ((i * 5) % 7);
  const x = 184 + i * 7.8;
  d.front.push(`<rect x="${x.toFixed(1)}" y="${1040 - tall}" width="5" height="${tall}" rx="1" fill="${lit ? COLOUR.ink : '#7C9694'}"/>`);
  if (lit) d.front.push(`<path d="M${(x + 2.5).toFixed(1)} ${1038 - tall}c-2.8 0-3.3-3.4 0-8 3.3 4.6 2.8 8 0 8z" fill="#D98300"/>`);
});
debrief.write('payments still failing', 184, 1060, { fill: COLOUR.muted });
debrief.write('“I checked the logs.', 398, 1034, { font: 'shop', size: 17, fill: COBALT });
debrief.write('Payments are still failing.”', 405, 1058, { font: 'shop', size: 17, fill: COBALT });
d.arrow([[130, 896], [130, 936]], { label: 'at trust 0 she hangs up', at: [146, 920] });
d.arrow([[580, 896], [580, 936]]);

const again = d.box({ x: 734, y: 936, w: 236, h: 78, title: 'Go back to that second', lines: ['after a failed payment,', 'in Watch and Type only'], code: 'lib/engine/go-back.ts#export function goBack' });
const next = d.box({ x: 734, y: 1029, w: 236, h: 40, title: 'Take another call', code: 'components/debrief/debrief.tsx#Take another call' });
d.arrow([[682, 975], again.left()]);
d.arrow([[682, 1049], next.left()]);

d.checkCode('Dana calls', 'lib/engine/lines.ts#Nobody can pay in our shop.');
d.checkCode('Dana asks', 'lib/engine/lines.ts#So I can pay right now. Yes or no?');
d.checkCode('it fails', 'lib/engine/lines.ts#I just tried. It failed.');
d.checkCode('it works', 'lib/engine/lines.ts#It went through.');
d.checkCode('8 minutes', 'lib/engine/constants.ts#TIME_LIMIT_MS = 8 * 60 * 1000');
d.checkCode('the debrief', 'components/debrief/debrief.tsx#What the system showed');
d.checkCode('the debrief', 'components/debrief/debrief.tsx#Say this instead');
d.checkCode('the debrief', 'lib/engine/debrief.ts#I checked the logs. Payments are still failing.');
d.checkCode('trust 3', 'lib/engine/constants.ts#START_TRUST = 3');

export default d;
