/**
 * Draws a diagram as SVG in the colours and typefaces of the game.
 *
 * - Letters become outlines, because GitHub shows an SVG as a picture and loads no fonts for it.
 * - `finish()` refuses a drawing in which a text does not fit, two things overlap, an arrow runs
 *   through a box, or a box names code that is not in this repository.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import opentype from 'opentype.js';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/** The names are those of docs/DESIGN.md. */
export const COLOUR = {
  petrol: '#0C4046',
  rail: '#072C31',
  counter: '#F1F5F4',
  key: '#D9E4E2',
  keyEdge: '#A9BFBB',
  ink: '#0B2A2E',
  muted: '#45605F',
  flame: '#FFE07A',
  flameEdge: '#D9A93B',
  rose: '#FFB3BF',
  red: '#B00F2E',
  sky: '#7CCBEA',
  leaf: '#A9CF5E',
};

const require = createRequire(import.meta.url);
function font(file) {
  const bytes = readFileSync(require.resolve(`@fontsource/${file}`));
  return opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}
/** Montagu Slab is Dana's voice and the headlines, Encode Sans is everything else. */
const FONTS = {
  shop: font('montagu-slab/files/montagu-slab-latin-700-normal.woff'),
  regular: font('encode-sans/files/encode-sans-latin-400-normal.woff'),
  medium: font('encode-sans/files/encode-sans-latin-500-normal.woff'),
  bold: font('encode-sans/files/encode-sans-latin-700-normal.woff'),
};

/** At the width of a README this is about 12 px on screen. */
const SMALLEST_TEXT = 15;
const LINE = 1.32;

const n = (value) => String(Math.round(value * 10) / 10);
const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};

const overlap = (a, b, gap = 0) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
/** Every line is horizontal or vertical, so its own rectangle is exact. */
const segments = (points) =>
  points.slice(1).map(([x2, y2], i) => {
    const [x1, y1] = points[i];
    return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
  });

export class Diagram {
  /** `title` stands on the drawing. `description` is for people who cannot see it. */
  constructor({ width = 1000, height, title, description }) {
    Object.assign(this, { width, height, title, description });
    this.back = [];
    this.lines = [];
    this.front = [];
    this.glyphs = new Map();
    this.zones = [];
    this.boxes = [];
    this.arrows = [];
    this.texts = [];
    this.problems = [];
    this.text(title, 36, 58, { font: 'shop', size: 30, fill: COLOUR.counter });
  }

  measure(text, { font = 'regular', size = SMALLEST_TEXT } = {}) {
    return FONTS[font].getAdvanceWidth(text, size, { kerning: true });
  }

  /** The colour of the group at this place. */
  groundAt(x, y) {
    return this.zones.findLast((z) => inside({ x, y: y - 12, w: 1, h: 12 }, z))?.ground ?? COLOUR.petrol;
  }

  /** `y` is the baseline. `on` is the colour behind the letters. */
  text(text, x, y, options = {}) {
    const { font = 'regular', size = SMALLEST_TEXT, fill = COLOUR.counter, on = this.groundAt(x, y), anchor = 'start', owner } = options;
    const face = FONTS[font];
    const width = this.measure(text, { font, size });
    const left = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x;
    if (size < SMALLEST_TEXT) this.problems.push(`"${text}" is smaller than ${SMALLEST_TEXT}`);
    if (contrast(fill, on) < 4.5) this.problems.push(`"${text}" is hard to read: ${fill} on ${on}`);
    const scale = size / face.unitsPerEm;
    const uses = [];
    face.forEachGlyph(text, 0, 0, size, { kerning: true }, (glyph, gx) => {
      if (glyph.index === 0) this.problems.push(`"${text}" has a letter that the font lacks`);
      if (!glyph.path.commands.length) return;
      const id = `${font[0]}${glyph.index}`;
      if (!this.glyphs.has(id)) this.glyphs.set(id, glyph.getPath(0, 0, face.unitsPerEm).toPathData(0));
      uses.push(`<use href="#${id}" x="${n(gx / scale)}"/>`);
    });
    this.front.push(`<g fill="${fill}" transform="translate(${n(left)} ${n(y)}) scale(${scale.toFixed(5)})">${uses.join('')}</g>`);
    this.texts.push({ text, owner, x: left, y: y - size * 0.76, w: width, h: size * 0.98 });
    return width;
  }

  /** A part of the system that runs in one place. Its candle carries the colour of that place. */
  zone({ x, y, w, h, title, note, colour, titleAt = x + 18 }) {
    const zone = { x, y, w, h, title, ground: COLOUR.rail };
    this.zones.push(zone);
    this.back.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" fill="${COLOUR.rail}"/>`);
    this.candle(titleAt + 8, y + 44, colour);
    const width = this.text(title, titleAt + 28, y + 41, { font: 'shop', size: 21, fill: colour, on: COLOUR.rail, owner: zone });
    if (note) this.text(note, titleAt + 38 + width, y + 41, { fill: COLOUR.keyEdge, on: COLOUR.rail, owner: zone });
    return zone;
  }

  /** A group inside a zone. An arrow that starts at its edge stands for everything in it. */
  panel({ x, y, w, h, title, ground = COLOUR.petrol }) {
    const panel = { x, y, w, h, title, ground };
    this.zones.push(panel);
    this.back.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${ground}"/>`);
    this.text(title, x + 14, y + 25, { font: 'bold', size: 16, fill: COLOUR.key, on: ground, owner: panel });
    return panel;
  }

  /** Standing on `y`. Lit, or out with smoke. */
  candle(x, y, wax, { lit = true, scale = 1 } = {}) {
    const top = lit
      ? `<path d="M0-18c-5-1-5-6-2-10 1-2 2-4 2-7 3 4 6 7 5 12-1 3-2 5-5 5z" fill="#FFC93C"/><path d="M0-19c-2 0-2-3 0-6 2 3 2 6 0 6z" fill="#FFF7DC"/>`
      : `<path d="M0-18c-5-5 5-7 0-13 -3-4 3-6 1-10" fill="none" stroke="${COLOUR.keyEdge}" stroke-width="2" stroke-linecap="round"/>`;
    this.front.push(`<g transform="translate(${n(x)} ${n(y)}) scale(${scale})"><path d="M-6-14q0-2 2-2h8q2 0 2 2v14h-12z" fill="${wax}"/>${top}</g>`);
  }

  /**
   * A key like the four tools of the game. `code` names what it stands for: a path, or `path#words`
   * that must be in that file. Name code, not a comment. `kind`: `key`, `flame` (what decides) or `outside` (not our code).
   */
  box({ x, y, w, h, title, lines = [], kind = 'key', code = [], size = 18, align = 'start' }) {
    const box = { x, y, w, h, title };
    const [face, edge] = { key: [COLOUR.counter, COLOUR.keyEdge], flame: [COLOUR.flame, COLOUR.flameEdge], outside: [COLOUR.key, COLOUR.key] }[kind];
    if (kind !== 'outside') this.back.push(`<rect x="${x}" y="${y + 5}" width="${w}" height="${h}" rx="10" fill="${edge}"/>`);
    this.back.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${face}"/>`);
    const titles = [title].flat();
    const tall = titles.length * size * LINE + lines.length * SMALLEST_TEXT * LINE;
    let baseline = y + (h - tall) / 2 + size * 0.98;
    const at = align === 'middle' ? x + w / 2 : x + 16;
    const write = (text, options) => {
      if (this.measure(text, options) > w - 28) this.problems.push(`"${text}" is too wide for its box`);
      this.text(text, at, baseline, { ...options, on: face, anchor: align, owner: box });
    };
    for (const text of titles) {
      write(text, { font: 'bold', size, fill: COLOUR.ink });
      baseline += size * LINE;
    }
    baseline -= size * LINE - SMALLEST_TEXT * LINE - 1;
    for (const text of lines) {
      write(text, { fill: kind === 'key' || kind === 'outside' ? COLOUR.muted : COLOUR.ink });
      baseline += SMALLEST_TEXT * LINE;
    }
    if (tall > h - 12) this.problems.push(`the words of "${titles.join(' ')}" are too tall for its box`);
    for (const reference of [code].flat()) this.checkCode(titles.join(' '), reference);
    this.boxes.push(box);
    return Object.assign(box, {
      left: (at = 0.5) => [x, y + h * at],
      right: (at = 0.5) => [x + w, y + h * at],
      top: (at = 0.5) => [x + w * at, y],
      bottom: (at = 0.5) => [x + w * at, y + h + (kind === 'outside' ? 0 : 5)],
    });
  }

  checkCode(what, reference) {
    const [path, words] = reference.split('#');
    if (!existsSync(ROOT + path)) this.problems.push(`"${what}" stands for ${path}, which does not exist`);
    else if (words && !readFileSync(ROOT + path, 'utf8').includes(words)) this.problems.push(`"${what}": ${path} does not contain "${words}"`);
  }

  /** Through `points`, only straight up, down or sideways. `both`: an arrowhead at each end. */
  arrow(points, { colour = COLOUR.counter, both = false, dashed = false, label, at, anchor = 'start', code = [] } = {}) {
    for (const { w, h } of segments(points)) if (w > 0.01 && h > 0.01) this.problems.push(`an arrow at ${points[0]} is slanted`);
    const direction = ([x1, y1], [x2, y2]) => [Math.sign(Math.round(x2 - x1)), Math.sign(Math.round(y2 - y1))];
    const ends = points.map((point) => [...point]);
    const head = (tip, from) => {
      const [dx, dy] = direction(from, tip);
      const [x, y] = tip;
      this.lines.push(`<path d="M${n(x)} ${n(y)}l${n(-12 * dx - 6.5 * dy)} ${n(-12 * dy - 6.5 * dx)}l${n(13 * dy)} ${n(13 * dx)}z" fill="${colour}"/>`);
      return [x - 9 * dx, y - 9 * dy];
    };
    ends[ends.length - 1] = head(points.at(-1), points.at(-2));
    if (both) ends[0] = head(points[0], points[1]);
    let path = `M${ends[0].map(n).join(' ')}`;
    for (let i = 1; i < ends.length - 1; i++) {
      const [x, y] = ends[i];
      const [ax, ay] = direction(ends[i - 1], ends[i]);
      const [bx, by] = direction(ends[i], ends[i + 1]);
      path += `L${n(x - 12 * ax)} ${n(y - 12 * ay)}Q${n(x)} ${n(y)} ${n(x + 12 * bx)} ${n(y + 12 * by)}`;
    }
    path += `L${ends.at(-1).map(n).join(' ')}`;
    this.lines.push(`<path d="${path}" fill="none" stroke="${colour}" stroke-width="2.6"${dashed ? ' stroke-dasharray="7 6"' : ''}/>`);
    const arrow = { points, label };
    this.arrows.push(arrow);
    if (label) this.label(label, at, { colour, anchor });
    for (const reference of [code].flat()) this.checkCode([label].flat().join(' ') || `the arrow at ${points[0]}`, reference);
    return arrow;
  }

  /** Words beside an arrow. `at` is the baseline of the first line. */
  label(lines, [x, y], { colour = COLOUR.counter, anchor = 'start' } = {}) {
    [lines].flat().forEach((line, i) => {
      const ground = this.groundAt(x, y);
      const width = this.measure(line, { font: 'medium' });
      const left = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x;
      const baseline = y + i * SMALLEST_TEXT * LINE;
      // So that a lifeline behind the words does not cross the letters.
      if (this.lifelines) this.front.push(`<rect x="${n(left - 5)}" y="${n(baseline - 14)}" width="${n(width + 10)}" height="19" fill="${ground}"/>`);
      this.text(line, x, baseline, { font: 'medium', fill: colour, anchor, on: ground });
    });
  }

  /** The thin line below somebody in a sequence. Draw panels first: they lie behind it. */
  lifeline(x, from, to) {
    this.lifelines = true;
    this.back.push(`<path d="M${x} ${from}V${to}" stroke="${COLOUR.keyEdge}" stroke-width="1.5" stroke-dasharray="2 6" stroke-linecap="round"/>`);
  }

  /** What the colours of the arrows and boxes mean. */
  legend(items, x, y) {
    for (const { label, colour, line = false, dashed = false } of items) {
      this.front.push(
        line
          ? `<path d="M${x} ${y - 5}h30" stroke="${colour}" stroke-width="2.6"${dashed ? ' stroke-dasharray="7 6"' : ''}/>`
          : `<rect x="${x}" y="${y - 13}" width="24" height="16" rx="4" fill="${colour}"/>`,
      );
      x += (line ? 38 : 32) + this.text(label, x + (line ? 38 : 32), y, { fill: COLOUR.key }) + 28;
    }
  }

  check() {
    const page = { x: 20, y: 20, w: this.width - 40, h: this.height - 40 };
    const say = (problem) => this.problems.push(problem);
    const name = ({ title, text }) => `"${[title ?? text].flat().join(' ')}"`;
    for (const thing of [...this.zones, ...this.boxes, ...this.texts]) if (!inside(thing, page)) say(`${name(thing)} leaves the page`);
    this.zones.forEach((a, i) => {
      for (const b of this.zones.slice(i + 1)) if (overlap(a, b) && !inside(a, b) && !inside(b, a)) say(`${name(b)} sticks out of ${name(a)}`);
    });
    this.boxes.forEach((a, i) => {
      for (const b of this.boxes.slice(i + 1)) if (overlap(a, b, 10)) say(`${name(a)} is too close to ${name(b)}`);
      for (const z of this.zones) if (overlap(a, z) && !inside(a, z)) say(`${name(a)} sticks out of ${name(z)}`);
    });
    this.texts.forEach((a, i) => {
      for (const b of this.texts.slice(i + 1)) if (overlap(a, b)) say(`${name(a)} covers ${name(b)}`);
      for (const b of this.boxes) if (a.owner !== b && overlap(a, b, 3)) say(`${name(a)} touches the box ${name(b)}`);
      for (const z of this.zones) if (overlap(a, z, 2) && !inside(a, z)) say(`${name(a)} lies on the edge of ${name(z)}`);
      for (const { points, label } of this.arrows) if (segments(points).some((s) => overlap(a, s, 3))) say(`the arrow ${label ? name({ text: label }) : `from ${points[0]}`} runs through ${name(a)}`);
    });
    this.arrows.forEach(({ points, label }, i) => {
      const own = `the arrow ${label ? name({ text: label }) : `from ${points[0]}`}`;
      if (!segments(points).every((s) => inside(s, page))) say(`${own} leaves the page`);
      for (const b of this.boxes) {
        const core = { x: b.x + 1, y: b.y + 1, w: b.w - 2, h: b.h - 2 };
        if (segments(points).some((s) => overlap(core, s))) say(`${own} runs through ${name(b)}`);
      }
      for (const other of this.arrows.slice(i + 1)) {
        if (segments(points).some((s) => segments(other.points).some((o) => overlap(s, o, 4)))) say(`${own} meets another arrow, ${name({ text: other.label ?? 'without words' })}`);
      }
    });
  }

  finish() {
    this.check();
    if (this.problems.length) throw Object.assign(new Error(`${this.title}\n  ${this.problems.join('\n  ')}`), { name: 'Refused' });
    const { width, height } = this;
    const glyphs = [...this.glyphs].map(([id, path]) => `<path id="${id}" d="${path}"/>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="title description">
<title id="title">${escape(this.title)}</title>
<desc id="description">${escape(this.description)}</desc>
<defs>${glyphs}</defs>
<rect width="${width}" height="${height}" rx="24" fill="${COLOUR.petrol}"/>
${[...this.back, ...this.lines, ...this.front].join('\n')}
</svg>
`;
  }
}
