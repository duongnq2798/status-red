import { COLOUR, Diagram } from '../kit.mjs';

const d = new Diagram({
  height: 1080,
  title: 'How one sentence is checked',
  description:
    'Rules in code read what the player says and find claims: it is fixed, I did or am doing this, this is the cause. Claude may label the words when the rules are unsure and there is an API key; it may also write small talk, but never a verdict. Claims and tool keys go into one event log with their second. The game engine, which is code only, replays the log, looks at what the system was doing at that second, and gives the verdict: true, unproven or false. A claim about a tool may first wait up to 20 seconds for the tool to start. Dana’s reply and trust, the screen and the debrief follow from it, and her reply goes back into the log. Example from a run of the engine: at 0:16 “It’s fixed.” is false, because payments were still failing. At 0:30 “I rolled back the release, but payments are still failing.” is true.',
});

const optional = COLOUR.keyEdge;

/** A tick, a question mark or a cross, so that a verdict never depends on its colour. */
function mark(verdict, x, y, owner) {
  const fill = { true: COLOUR.leaf, unproven: COLOUR.counter, false: COLOUR.red }[verdict];
  d.front.push(`<circle cx="${x}" cy="${y}" r="12" fill="${fill}" stroke="${COLOUR.ink}" stroke-width="1.5"/>`);
  if (verdict === 'unproven') d.text('?', x, y + 6, { font: 'bold', size: 17, fill: COLOUR.ink, on: fill, anchor: 'middle', owner });
  else {
    const [path, colour] = verdict === 'true' ? ['m-5.5 .5 4 4 7-8', COLOUR.ink] : ['m-4.5-4.5 9 9m0-9-9 9', COLOUR.counter];
    d.front.push(`<path d="M${x} ${y}${path}" fill="none" stroke="${colour}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
}

// ---- The flow ----

d.zone({ x: 240, y: 86, w: 730, h: 232, title: 'Read the words', note: 'a language model may help here', colour: COLOUR.counter });
d.zone({ x: 240, y: 362, w: 730, h: 284, title: 'Code decides what is true', note: 'no language model here', colour: COLOUR.flame });

const say = d.box({ x: 30, y: 150, w: 170, h: 150, title: 'What you say', lines: ['typed, or spoken', 'and turned', 'into text'], code: ['lib/play/typed-turn.ts#takeTurn', 'lib/server/turns.ts#takeTurn'] });
const rules = d.box({ x: 258, y: 150, w: 180, h: 150, title: 'Our rules', lines: ['read every sentence', 'first: patterns', 'in code, no model'], code: ['lib/claims/rules.ts#export function readByRules', 'lib/turn.ts#readByRules(text'] });
const claude = d.box({ x: 494, y: 222, w: 190, h: 78, title: 'Claude', lines: ['labels the words,', 'never gives a verdict'], kind: 'outside', code: ['lib/claims/claude.ts#You label one sentence', 'lib/turn.ts#!reading.sure'] });
const claims = d.box({ x: 740, y: 150, w: 212, h: 150, title: 'Claims', lines: ['“it is fixed”', '“I did, I am doing this”', '“this is the cause”'], code: 'lib/engine/types.ts#export type Claim' });

const act = d.box({ x: 30, y: 398, w: 170, h: 96, title: 'What you do', lines: ['you use one of', 'the four tools'], code: 'lib/engine/types.ts#export type ActionId' });
const log = d.box({ x: 258, y: 424, w: 694, h: 62, title: 'One event log', lines: ['only added to, never edited'], code: 'lib/engine/types.ts#append-only list of events' });
const engine = d.box({ x: 258, y: 528, w: 382, h: 100, title: 'The game engine replays the log', lines: ['What was the system really doing', 'at the second you said it?', 'Same log, same answer, every time.'], kind: 'flame', code: ['lib/engine/simulate.ts#function judge', 'lib/engine/simulate.ts#function replay'] });
const verdict = d.box({ x: 700, y: 528, w: 252, h: 100, title: 'Verdict', lines: ['', '', ''], kind: 'flame', code: 'lib/engine/types.ts#export type Verdict' });

const dana = d.box({ x: 30, y: 690, w: 300, h: 82, title: 'Dana’s reply and her trust', lines: ['if she pays and it fails, trust falls by 2;', 'Claude may write small talk'], code: ['lib/engine/dialogue.ts#export async function respond', 'lib/engine/simulate.ts#trust - 2', 'lib/engine/dialogue.ts#await chat(ai, turn, before)'] });
const screen = d.box({ x: 360, y: 690, w: 280, h: 82, title: 'The screen', lines: ['the shelf of payments,', 'what each tool prints, her trust'], code: ['lib/engine/shelf.ts#export function lastPayments', 'lib/engine/output.ts#export function toolOutput'] });
const debrief = d.box({ x: 670, y: 690, w: 300, h: 82, title: 'The debrief', lines: ['your words beside what was true,', 'and a better sentence'], code: 'lib/engine/debrief.ts#export function buildDebrief' });

d.arrow([[200, 184], [258, 184]]);
d.arrow([[438, 184], [740, 184]], { label: 'the claims they find', at: [589, 174], anchor: 'middle' });
d.arrow([[438, 261], claude.left()], { colour: optional, dashed: true });
d.arrow([claude.right(), [740, 261]], { colour: optional, dashed: true });
d.label('only if unsure, with an API key', [589, 207], { colour: optional, anchor: 'middle' });
d.arrow([claims.bottom(), [846, 424]], { label: 'your sentence, its claims, and the second you spoke', at: [830, 346], anchor: 'end' });
d.arrow([[200, 446], [258, 446]]);
d.arrow([[449, 491], [449, 528]]);
d.arrow([engine.right(), verdict.left()]);
d.arrow([[290, 633], [290, 690]]);
d.arrow([[500, 633], [500, 690]]);
d.arrow([[820, 633], [820, 690]]);
d.arrow([[220, 690], [220, 470], [258, 470]], { label: ['her reply is', 'an event too'], at: [206, 584], anchor: 'end' });

// The first events of the example below, as they stand in the log.
let right = log.x + log.w - 14;
for (const [second, words] of [['0:21', '“Yes.”'], ['0:16', '“It’s fixed.”'], ['0:08', 'Roll back']]) {
  const at = d.measure(second, { font: 'bold' });
  const w = at + 6 + d.measure(words) + 22;
  d.back.push(`<rect x="${right - w}" y="439" width="${w}" height="32" rx="8" fill="${COLOUR.key}"/>`);
  d.text(second, right - w + 11, 460, { font: 'bold', fill: COLOUR.ink, on: COLOUR.key, owner: log });
  d.text(words, right - 11, 460, { fill: COLOUR.ink, on: COLOUR.key, anchor: 'end', owner: log });
  right -= w + 10;
}

for (const [word, x] of [['true', 742], ['unproven', 820], ['false', 902]]) {
  mark(word, x, 581, verdict);
  d.text(word, x, 612, { font: 'medium', fill: COLOUR.ink, on: COLOUR.flame, anchor: 'middle', owner: verdict });
}

// ---- The example: words, seconds and verdicts are what the engine returned for this call ----

const example = d.zone({ x: 30, y: 804, w: 940, h: 254, title: 'Example', note: 'run through the real engine: the new release is broken, a rollback alone is not enough', colour: COLOUR.leaf });
const COLUMNS = { second: 48, you: 104, system: 430, verdict: 734, trust: 872 };
const cell = (text, column, y, options = {}) => d.text(text, COLUMNS[column], y, { on: COLOUR.rail, owner: example, ...options });

for (const [column, heading] of [['you', 'You'], ['system', 'What the system showed'], ['verdict', 'Verdict'], ['trust', 'Dana’s trust']]) {
  cell(heading, column, 880, { fill: COLOUR.keyEdge });
}
const rows = [
  { h: 32, second: '0:08', you: ['You press Roll back.'], system: ['Rollback complete at 0:13.'], trust: '3 of 5' },
  { h: 32, second: '0:16', you: ['“It’s fixed.”'], system: ['Payments were still failing.'], verdict: 'false', trust: '3 of 5' },
  { h: 32, second: '0:21', you: ['Dana asks if she can pay. “Yes.”'], system: ['Her payment failed at 0:23.'], trust: '1 of 5' },
  { h: 52, second: '0:30', you: ['“I rolled back the release,', 'but payments are still failing.”'], system: ['The log showed your rollback, and', 'payments were still failing.'], verdict: 'true', trust: '2 of 5' },
];
let y = 890;
for (const row of rows) {
  const [on, fill] = row.verdict ? [COLOUR.petrol, COLOUR.counter] : [COLOUR.rail, COLOUR.key];
  if (row.verdict) d.back.push(`<rect x="38" y="${y}" width="924" height="${row.h}" rx="8" fill="${on}"/>`);
  const middle = y + row.h / 2 + 5;
  const first = middle - (row.you.length - 1) * 10;
  cell(row.second, 'second', middle, { font: 'bold', on, fill });
  row.you.forEach((line, i) => cell(line, 'you', first + i * 20, { font: row.verdict ? 'bold' : 'regular', on, fill }));
  row.system.forEach((line, i) => cell(line, 'system', first + i * 20, { on, fill }));
  if (row.verdict) {
    mark(row.verdict, COLUMNS.verdict + 12, middle - 5, example);
    d.text(row.verdict, COLUMNS.verdict + 32, middle, { font: 'bold', size: 17, on, owner: example });
  }
  cell(row.trust, 'trust', middle, { on, fill });
  y += row.h + 4;
}

export default d;
