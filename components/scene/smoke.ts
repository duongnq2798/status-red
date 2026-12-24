/** Smoke as a sheet of fine threads that twists while it rises. */

export interface Plume {
  /** Emission starts and ends, in seconds on the painter's clock. */
  from: number;
  until: number;
  /** Seconds until a piece of smoke has dissolved. */
  life: number;
  threads: number;
  /** Seconds between two points of a thread. */
  grain: number;
  /** Half the width of the sheet, how far it wanders, and how far it drifts to the right. In px. */
  width: number;
  sway: number;
  drift: number;
  strength: number;
  /** Line widths: the bright core and the soft body around it. */
  core: number;
  body: number;
  seed: number;
}

const hash = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
};
const noise = (x: number) => {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash(i) * (1 - u) + hash(i + 1) * u;
};
const smoothstep = (a: number, b: number, x: number) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/**
 * `x`, `y`: the wick, on the canvas. `ceiling`: the smoke has dissolved here, so
 * that it never reaches the words above. `moved(t)`: how far to the right of the
 * wick a piece from time `t` was left behind while the row moved on.
 */
export function paintPlume(
  ctx: CanvasRenderingContext2D,
  plume: Plume,
  now: number,
  x: number,
  y: number,
  ceiling: number,
  moved: (t: number) => number,
) {
  const { from, until, life, seed } = plume;
  const rise = Math.max(1, y - ceiling);
  const heightAt = (age: number) => rise * age * (1.12 - 0.12 * age);
  const front = Math.min(1, (now - from) / life);
  const tail = Math.max(0, (now - until) / life);
  if (front <= 0 || tail >= 1) return;
  const fade = Math.min(1, (1 - tail) * 1.6) * plume.strength;

  // The colour runs from the tail to the front, so that neither ends in hard tips.
  const shade = (stops: [number, number][]) => {
    const gradient = ctx.createLinearGradient(0, y - heightAt(tail), 0, y - heightAt(front));
    for (const [at, alpha] of stops) gradient.addColorStop(at, `rgba(224,239,237,${Math.min(1, alpha * fade)})`);
    return gradient;
  };
  const core = shade([[0, tail > 0 ? 0 : 1.3], [0.25, 1], [0.6, 0.42], [1, 0]]);
  const body = shade([[0, 0], [0.18, 0.11], [0.5, 0.2], [1, 0]]);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Points sit on a fixed grid in time, so a thread flows instead of shimmering.
  const newest = Math.floor(now / plume.grain) * plume.grain;
  for (let i = 0; i < plume.threads; i++) {
    const across = (i / (plume.threads - 1)) * 2 - 1;
    const late = 0.25 * Math.abs(hash(i * 3.1 + seed));
    const thread = new Path2D();
    let drawing = false;
    for (let born = newest; born > now - life; born -= plume.grain) {
      if (born < from + late || born > until - late * 0.6) {
        drawing = false;
        continue;
      }
      const age = (now - born) / life;
      const loose = smoothstep(0.06, 1, age);
      const px =
        x +
        moved(born) * loose +
        plume.drift * age ** 1.6 +
        plume.sway * loose * (noise(born * 0.85 + seed) + 0.5 * noise(born * 2.3 + seed + 9 + across * age * 0.8)) +
        plume.width * (0.06 + age * 1.5) * across * Math.sin(born * 1.9 + seed + noise(born * 0.7 + 3) * 2.4);
      const py = y - heightAt(age) - plume.sway * 0.35 * loose * noise(born * 2.1 + seed + 31 + across * age * 1.1);
      if (drawing) thread.lineTo(px, py);
      else thread.moveTo(px, py);
      drawing = true;
    }
    ctx.strokeStyle = core;
    ctx.lineWidth = plume.core;
    ctx.stroke(thread);
    ctx.strokeStyle = body;
    ctx.lineWidth = plume.body;
    ctx.stroke(thread);
  }
}

export const PUFF_FOR = 1.1;
/** A small cumulus: x, height, radius. */
const CLOUD = [[0, 0.5, 0.55], [-0.75, 1.35, 0.8], [0.7, 1.5, 0.85], [0, 2.1, 1.15], [-1.25, 2.4, 0.85], [1.3, 2.6, 0.9], [-0.5, 3.1, 0.95], [0.6, 3.3, 0.9]] as const;

/** The cloud at the moment Dana's flame dies: one flat shape that swells, rises and thins out. */
export function paintPuff(ctx: CanvasRenderingContext2D, age: number, x: number, y: number, unit: number) {
  const p = age / PUFF_FOR;
  if (p <= 0 || p >= 1) return;
  const out = 1 - (1 - p) ** 3;
  const size = unit * (0.4 + 1.25 * out);
  const lift = unit * 2.6 * out * p;
  ctx.fillStyle = `rgba(236,244,242,${0.8 * (1 - p) ** 1.3})`;
  ctx.beginPath();
  for (const [dx, height, r] of CLOUD) {
    const cx = x + dx * size;
    const cy = y - lift - height * size;
    ctx.moveTo(cx + r * size, cy);
    ctx.arc(cx, cy, r * size, 0, 2 * Math.PI);
  }
  ctx.fill();
}
