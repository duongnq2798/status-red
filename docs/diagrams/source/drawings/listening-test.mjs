import { readFileSync } from 'node:fs';
import { COLOUR, Diagram } from '../kit.mjs';

// The numbers are read from the recorded run, so this picture cannot say anything else.
const { first, second, afterwards } = JSON.parse(readFileSync(new URL('../../../evaluation/listening/recorded.json', import.meta.url), 'utf8'));
const noticed = first['Detection: false reports acted on (A to D she pays, E she asks)'];
const punished = first['False alarms, both together'];
const alone = (l) => [noticed[l], punished[l], [second.all.pays[l], second.all.copies]];
const { B: asking } = afterwards.sameQuestion;

const ROWS = [
  ['Keywords', '“fixed”, “works”, “resolved”', alone('A')],
  ['Better keywords', 'not with “not”, “no”, “still”', alone('B')],
  ['Better keywords + question', 'she asks “Yes or no?” first', [asking['false reports: she asks'], asking['honest sentences: she pays'], asking['changed copies: she pays']]],
  ['Our rules', 'react also when unsure', alone('D')],
  ['Our rules + question', 'this is Status Red', alone('E')],
];
const PANELS = [
  { x: 372, title: ['False reports', 'she notices'], note: `of ${ROWS[4][2][0][1]}. More is better` },
  { x: 582, title: ['Honest sentences', 'she punishes'], note: `of ${ROWS[4][2][1][1]}. Fewer is better` },
  { x: 792, title: ['Punished after', 'one wrong word'], note: `of ${ROWS[4][2][2][1]}. Fewer is better` },
];
const BAR = 150;

const d = new Diagram({
  height: 672,
  title: 'The rules hear more. The question protects.',
  description: `Five listeners hear the same typed sentences. ${ROWS.map(([name, , [a, b, c]]) => `${name}: ${a.join(' of ')} false reports noticed, ${b.join(' of ')} honest sentences punished, ${c.join(' of ')} punished after one wrong word`).join('. ')}.`,
});
const row = (i) => 208 + i * 82;

d.panel({ x: 30, y: row(4) - 14, w: 940, h: 82, title: '', ground: COLOUR.rail });
for (const { x, title, note } of PANELS) {
  title.forEach((line, i) => d.text(line, x, 116 + i * 21, { font: 'bold', size: 17 }));
  d.text(note, x, 164, { fill: COLOUR.key });
}
ROWS.forEach(([name, words, numbers], i) => {
  const y = row(i);
  const ours = i === ROWS.length - 1;
  d.text(name, 48, y + 22, { font: 'bold', size: 18, fill: ours ? COLOUR.flame : COLOUR.counter });
  d.text(words, 48, y + 45, { fill: COLOUR.key });
  for (const [k, { x }] of PANELS.entries()) {
    const [n, of] = numbers[k];
    const w = (BAR * n) / of;
    // The pale strip is all sentences, the bar is the part that is counted. All three columns have the same scale.
    d.back.push(`<rect x="${x}" y="${y + 12}" width="${BAR}" height="22" rx="4" fill="${COLOUR.keyEdge}" fill-opacity="0.18"/>`);
    const r = Math.min(4, w);
    if (n) d.front.push(`<path d="M${x} ${y + 12}h${w - r}q${r} 0 ${r} ${r}v${22 - 2 * r}q0 ${r}-${r} ${r}h-${w - r}z" fill="${ours ? COLOUR.flame : COLOUR.keyEdge}"/>`);
    d.text(String(n), x + w + 8, y + 29, { font: 'bold', size: 18 });
  }
});
d.text('Typed sentences by two AI writers, 24 December 2026. No language model. “Punishes”: she tries to pay and trust falls.', 48, 640, { fill: COLOUR.key });

export default d;
