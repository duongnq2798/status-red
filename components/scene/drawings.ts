/**
 * The candles, drawn from a few flat shapes, as SVG markup. Everything here is
 * constant; no outside text ever gets in.
 *
 * Three CSS variables colour a candle: --b its body, --s the shaded side, --h
 * the shine. That way the same drawing can stand in the light or in the dark.
 */
const BODY = 'style="fill:var(--b)"';
const SHADE = 'style="fill:var(--s)"';
const SHINE = 'style="fill:var(--h)"';

interface Drawn {
  svg: string;
  /** Clip paths live in one shared place, because a hidden candle would take its own away with it. */
  defs?: string;
  /** Where the wick leaves the wax. The candle stands at y = 200. */
  top: number;
}

/** A barley-twist column: slanted strands, cut off at the top and bottom. */
function twist(id: string, x: number, base: number, h: number, w: number, pitch: number, slant: number, bulge: number): Drawn {
  const l = x - w / 2;
  const r = x + w / 2;
  const top = base - h;
  let strands = '';
  let outline = '';
  for (let y = top - pitch; y < base + slant + pitch; y += pitch) {
    const d =
      `M${l} ${y}C${l + w * 0.36} ${y - slant * 0.02} ${r - w * 0.36} ${y - slant * 0.98} ${r} ${y - slant}` +
      `Q${r + bulge} ${y - slant + pitch / 2} ${r} ${y - slant + pitch}` +
      `C${r - w * 0.36} ${y + pitch - slant * 0.98} ${l + w * 0.36} ${y + pitch - slant * 0.02} ${l} ${y + pitch}` +
      `Q${l - bulge} ${y + pitch / 2} ${l} ${y}Z`;
    strands += `<path ${BODY} d="${d}"/><path d="${d}" fill="url(#scene-rope)"/>`;
    outline += `<path d="${d}"/>`;
  }
  return {
    svg:
      `<g clip-path="url(#${id}-cut)">${strands}` +
      `<rect x="${l - bulge}" y="${top}" width="${w + 2 * bulge}" height="${h}" fill="url(#scene-round)" clip-path="url(#${id}-in)"/></g>`,
    defs:
      `<clipPath id="${id}-cut"><rect x="${l - bulge - 2}" y="${top}" width="${w + 2 * bulge + 4}" height="${h}"/></clipPath>` +
      `<clipPath id="${id}-in">${outline}</clipPath>`,
    top,
  };
}

const orb = (x: number, y: number, r: number, ry = r) =>
  `<ellipse ${BODY} cx="${x}" cy="${y}" rx="${r}" ry="${ry}"/>` +
  `<path ${SHADE} d="M${x + r * 0.2} ${y - ry * 0.98}A${r} ${ry} 0 0 1 ${x - r * 0.5} ${y + ry * 0.866}A${r * 1.25} ${ry * 1.2} 0 0 0 ${x + r * 0.2} ${y - ry * 0.98}Z"/>` +
  `<ellipse ${SHINE} cx="${x - r * 0.38}" cy="${y - ry * 0.42}" rx="${r * 0.24}" ry="${ry * 0.16}" transform="rotate(-32 ${x - r * 0.38} ${y - ry * 0.42})"/>`;

const dish = (w = 30) =>
  `<path d="M${30 - w / 2} 193h${w}l-3 7h${-w + 6}z" fill="#082F34"/><rect x="${30 - w / 2 - 1}" y="190" width="${w + 2}" height="4" rx="2" fill="#2C747B"/>`;

const taper = (h: number) => (): Drawn => {
  const t = 192 - h;
  return {
    svg:
      `${dish()}<path ${BODY} d="M24 191L26.500 ${t + 3}Q30 ${t - 1} 33.500 ${t + 3}L36 191Z"/>` +
      `<path ${SHADE} d="M31.500 191V${t + 1.5}Q33 ${t + 1} 33.500 ${t + 3}L36 191Z"/>` +
      `<path ${SHINE} d="M25.600 186L27.300 ${t + 12}h1.200L28 186Z"/>`,
    top: t,
  };
};

const twisted = (h: number) => (id: string): Drawn => {
  const column = twist(id, 30, 191, h - 1, 12, 9, 8, 1.6);
  return { ...column, svg: dish(28) + column.svg, top: 192 - h };
};

const pillar = (h: number, w = 40) => (): Drawn => {
  const t = 200 - h;
  const l = 30 - w / 2;
  const r = 30 + w / 2;
  return {
    svg:
      `<path ${BODY} d="M${l} ${t}V197q0 3 3 3H${r - 3}q3 0 3-3V${t}Z"/><path ${SHADE} d="M${r - w * 0.3} ${t}V200H${r - 3}q3 0 3-3V${t}Z"/>` +
      `<rect ${SHINE} x="${l + 4}" y="${t + 12}" width="3.500" height="${h - 26}" rx="1.700"/>` +
      `<ellipse ${SHINE} cx="30" cy="${t}" rx="${w / 2}" ry="5"/><ellipse ${SHADE} cx="30" cy="${t + 0.6}" rx="${w / 2 - 4}" ry="3.200"/>` +
      `<path ${SHINE} d="M${l + 9} ${t + 3}v${h * 0.2}a3 3 0 0 0 6 0V${t + 4}ZM${l + 17} ${t + 4}v${h * 0.09}a2.600 2.600 0 0 0 5.200 0V${t + 4}Z"/>`,
    top: t + 1,
  };
};

const ribbed = (h: number, w = 36) => (): Drawn => {
  const t = 200 - h;
  const rib = w / 6;
  const svg = Array.from({ length: 6 }, (_, i) => {
    const x = 30 - w / 2 + i * rib;
    return (
      `<rect ${BODY} x="${x}" y="${t}" width="${rib + 0.2}" height="${h}" rx="${rib / 2}"/>` +
      `<rect ${SHADE} x="${x + rib * 0.58}" y="${t + 2}" width="${rib * 0.42}" height="${h - 2}" rx="${rib * 0.2}"/>` +
      `<rect ${SHINE} x="${x + rib * 0.18}" y="${t + 5}" width="${rib * 0.2}" height="${h - 12}" rx="${rib * 0.1}"/>`
    );
  }).join('');
  return { svg, top: t + 1 };
};

const bobbin = (n: number, r: number) => (): Drawn => {
  const step = r * 1.5;
  const svg = Array.from({ length: n }, (_, i) => orb(30, 200 - r * 0.92 - i * step, r, r * 0.92)).join('');
  return { svg, top: 200 - r * 1.84 - (n - 1) * step + 1 };
};

const ball = (r: number) => (): Drawn => ({ svg: orb(30, 200 - r, r), top: 200 - 2 * r + 1 });

const bubble = () => (): Drawn => ({
  svg: [190, 173, 156].flatMap((y) => [13, 30, 47].map((x) => orb(x, y, 9.4))).join(''),
  top: 147,
});

const spindle = (h: number) => (id: string): Drawn => {
  const t = 200 - h;
  const m = t + h * 0.5;
  const d =
    `M14 200q-1-9 8-12 4-1.500 4-7Q26 ${m + 18} 17 ${m}Q24 ${m - 14} 25 ${t + 22}Q25 ${t + 17} 19 ${t + 12}Q19 ${t} 30 ${t}` +
    `T41 ${t + 12}Q35 ${t + 17} 35 ${t + 22}Q36 ${m - 14} 43 ${m}Q34 ${m + 18} 34 181q0 5.500 4 7 9 3 8 12Z`;
  return {
    svg:
      `<path ${BODY} d="${d}"/><g clip-path="url(#${id}-in)">` +
      `<path ${SHADE} d="M33 ${t - 4}Q35 ${t + 14} 31 ${t + 20}Q31 ${m - 12} 36 ${m}Q30 ${m + 18} 30 184q0 6 5 16H60V${t - 4}Z"/>` +
      `<path ${SHINE} d="M22 ${t + 5}q-1 5 2 8l1-1q-1-4 0-8ZM21 ${m - 1}q5-9 6-18l1 .5q0 10-4 18Z"/></g>`,
    defs: `<clipPath id="${id}-in"><path d="${d}"/></clipPath>`,
    top: t + 1,
  };
};

const jar = (h: number) => (): Drawn => {
  const t = 200 - h;
  const wax = t + h * 0.36;
  return {
    svg:
      `<rect x="7" y="${t}" width="46" height="${h}" rx="5" fill="#CFE9E6" opacity=".3"/>` +
      `<path ${BODY} d="M10 ${wax}h40V194q0 3-3 3H13q-3 0-3-3Z"/><path ${SHADE} d="M39 ${wax}h11V194q0 3-3 3h-8Z"/>` +
      `<ellipse ${SHINE} cx="30" cy="${wax}" rx="20" ry="3.600"/>` +
      `<rect x="16" y="${t + h * 0.52}" width="28" height="${h * 0.3}" rx="1" fill="#fff" opacity=".94"/>` +
      `<rect x="20" y="${t + h * 0.6}" width="20" height="2.600" fill="#0B2A2E"/><rect x="23" y="${t + h * 0.68}" width="14" height="2" fill="#0B2A2E" opacity=".7"/>` +
      `<rect x="7" y="${t}" width="46" height="4" rx="2" fill="#E6F6F4" opacity=".7"/><rect x="10" y="${t + 6}" width="2.600" height="${h - 16}" rx="1.300" fill="#fff" opacity=".55"/>`,
    top: wax,
  };
};

const cone = (h: number) => (): Drawn => {
  const t = 200 - h;
  return {
    svg:
      `<path ${BODY} d="M8 197Q8 200 11 200H49Q52 200 52 197L33 ${t + 2}Q30 ${t - 2} 27 ${t + 2}Z"/>` +
      `<path ${SHADE} d="M34 200H49Q52 200 52 197L33 ${t + 2}Q31.500 ${t} 30 ${t}Z"/><path ${SHINE} d="M14 192L27 ${t + 16}l1.400.4L17.500 192Z"/>`,
    top: t + 1,
  };
};

const arch = (h: number) => (): Drawn => {
  const t = 200 - h;
  return {
    svg:
      `<path ${BODY} d="M6 200V${t + 24}a24 24 0 0 1 48 0V200H39V${t + 25}a9 9 0 0 0-18 0V200Z"/>` +
      `<path ${SHADE} d="M39 200V${t + 25}a9 9 0 0 0-9-9V${t}a24 24 0 0 1 24 24V200Z" opacity=".8"/>` +
      `<path ${SHINE} d="M10 194V${t + 25}a20 20 0 0 1 9-16l1 1.600a18 18 0 0 0-7.500 14.400V194Z"/>`,
    top: t + 1,
  };
};

const WAX = {
  pistachio: '#A9CF5E',
  butter: '#FFD04F',
  cobalt: '#2B50E6',
  tomato: '#F2452F',
  sky: '#7CCBEA',
  bone: '#FBF3E6',
  pine: '#12795A',
  pink: '#EF4F93',
};

const RANGE: [(id: string) => Drawn, keyof typeof WAX][] = [
  [taper(142), 'butter'],
  [taper(122), 'pink'],
  [ball(23), 'cobalt'],
  [ribbed(96), 'pistachio'],
  [bobbin(4, 15), 'tomato'],
  [jar(66), 'bone'],
  [twisted(150), 'sky'],
  [twisted(130), 'butter'],
  [bubble(), 'pink'],
  [spindle(124), 'pine'],
  [pillar(82), 'cobalt'],
  [cone(104), 'bone'],
  [taper(152), 'tomato'],
  [taper(134), 'pistachio'],
  [taper(116), 'sky'],
  [arch(88), 'butter'],
  [bobbin(3, 19), 'pine'],
  [jar(60), 'pink'],
  [pillar(122, 34), 'tomato'],
  [twisted(140), 'bone'],
  [ball(21), 'pistachio'],
  [spindle(112), 'cobalt'],
  [ribbed(74, 42), 'pink'],
  [taper(148), 'butter'],
];

export interface CandleDrawing {
  svg: string;
  wick: string;
  color: string;
  /** Height of the wick's end above the shelf, where a candle is 60 wide. */
  tip: number;
}

const drawn = RANGE.map(([draw, wax], i) => ({ ...draw(`scene-c${i}`), color: WAX[wax] }));

/** A payment keeps its shape while the row moves; the range repeats after 24. */
export const CANDLES: CandleDrawing[] = drawn.map(({ svg, top, color }) => ({
  svg,
  wick: `M30 ${top + 1}q-.8-4 .6-9`,
  color,
  tip: 206 - top,
}));

const danaColumn = twist('scene-dana', 100, 474, 372, 118, 46, 58, 7);

/** Dana's own candle, 200 by 480. */
export const DANA_CANDLE =
  danaColumn.svg +
  `<ellipse ${SHADE} cx="100" cy="474" rx="61" ry="6"/>` +
  `<path ${BODY} d="M37 104Q36 88 60 85Q100 78 140 85Q164 88 163 104Q163 121 157 131Q152 138 147 129Q144 121 137 124Q131 128 131 150Q130 178 122 178Q113 178 113 152Q112 128 104 126Q95 125 93 138Q91 148 85 147Q79 146 78 134Q76 123 68 126Q61 129 61 158Q60 196 51 196Q42 196 41 158Q41 122 37 104Z"/>` +
  `<path ${SHINE} d="M47 118q-1 30 1 58q1 10 3 10q3 0 2-12q-2-30 0-52ZM118 128q-1 22 1 38q3 6 4-2q-1-20 0-36ZM84 128q0 8 2 11q3 0 2-11Z"/>` +
  `<path ${SHADE} d="M150 92Q162 96 161 106Q160 122 155 128Q151 124 152 112Q154 100 150 92Z"/>` +
  `<ellipse ${SHINE} cx="100" cy="94" rx="60" ry="13"/><ellipse ${SHADE} cx="100" cy="96" rx="48" ry="8.500"/><ellipse ${BODY} cx="96" cy="97" rx="38" ry="5.500"/>`;

/** Gradients and clip paths shared by all candles. */
export const DEFS =
  '<linearGradient id="scene-rope" x1=".38" y1=".12" x2=".62" y2=".88"><stop offset="0" stop-color="#fff" stop-opacity=".12"/><stop offset=".24" stop-color="#fff" stop-opacity=".42"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset=".72" stop-color="#1b0010" stop-opacity=".12"/><stop offset="1" stop-color="#1b0010" stop-opacity=".5"/></linearGradient>' +
  '<linearGradient id="scene-round"><stop offset="0" stop-color="#041c20" stop-opacity=".34"/><stop offset=".2" stop-color="#041c20" stop-opacity="0"/><stop offset=".34" stop-color="#fff" stop-opacity=".16"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#041c20" stop-opacity=".55"/></linearGradient>' +
  (danaColumn.defs ?? '') +
  drawn.map((d) => d.defs ?? '').join('');

/** One flame, 40 by 80, burning from (20, 76). */
export const FLAME = {
  outer: 'M20 79C3 74 2 50 14 31 18 23 20 15 21 2 27 19 38 35 37 54 36 70 29 79 20 79Z',
  inner: 'M20 76C12 74 11 60 17 49 19 44 21 40 21 33 25 43 30 52 29 64 28 73 25 76 20 76Z',
};
