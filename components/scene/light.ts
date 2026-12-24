/**
 * The light on the wall: seven flat colours. Each colour is the union of one
 * shape per flame, so the edge of the light follows the candles.
 *
 * Coordinates start at the left end of the shelf's top edge; y grows upwards.
 */
const RINGS = ['#3C2F55', '#7E2F62', '#C64B7B', '#F58AA3', '#FFB3BF', '#FFD0C6', '#FFE8B5'];
/** From here on the rings are too light for white words; they stay close to the flames. */
const ROSE = 4;
/** On this ring, and inwards from it, words are read in ink; on the darker ones outside it in white or yellow. */
const PALE = 3;
/** The two innermost rings are a halo around the flame; the others stand on the shelf like hills. */
const HALO = 5;

export interface Lamp {
  x: number;
  /** Height of the flame. */
  y: number;
  /** 0 is out, 1 is burning. */
  level: number;
  /** A match held to the wick for a moment: only a small light around it. */
  spark: number;
}

export interface LightState {
  lamps: Lamp[];
  /** Dana's candle. `bloom` 0 is the hope while she tries to pay, 1 is the light after it went through. */
  dana: { x: number; y: number; level: number; bloom: number };
  /** The rose wall when payments work: 0 to 1, opening from (x, y). */
  flood: { x: number; y: number; level: number };
}

/** Reach of each ring: sideways from a candle, and above its flame. */
const SIDE = [17, 14.4, 11.8, 8.6, 6.4, 3.3, 1.55];
const ABOVE = [13.5, 10.4, 7.4, 4.1, 3.0, 2.9, 2.0];
const SPARK = [4.6, 3.9, 3.2, 2.5, 1.9, 1.3, 0.7];
/** While she tries, the wall warms right across, but the words on the left stay on dark colours. */
const HOPE = [98, 76, 59, 31, 24, 14.5, 6.5];
const PAID = [98, 76, 59, 33, 25.5, 17, 8.5];

/** The rings of the flood are this wide. */
const BAND = 4;

const mix = (a: number, b: number, part: number) => a + (b - a) * part;

export interface Circle {
  x: number;
  y: number;
  r: number;
}

/**
 * Returns the circle in which words must be ink. The light of the candles on the
 * shelf is not part of it, because the words stay above that.
 */
export function paintLight(ctx: CanvasRenderingContext2D, state: LightState, unit: number, reach: number): Circle {
  const { lamps, dana, flood } = state;
  const { width, height } = ctx.canvas;
  const scale = ctx.getTransform().a;
  const corner = Math.hypot(width / scale, height / scale);
  const ofDana = (ring: number) => (dana.level > 0.01 ? mix(HOPE[ring]!, PAID[ring]!, dana.bloom) * unit * dana.level : 0);
  const ofFlood = (ring: number) =>
    flood.level > 0.01 ? Math.max(0, flood.level * (corner + ROSE * BAND * unit) - ring * BAND * unit) : 0;

  RINGS.forEach((color, ring) => {
    const side = SIDE[ring]! * reach;
    const above = ABOVE[ring]! * reach;
    ctx.fillStyle = color;
    ctx.beginPath();

    for (const { x, y, level, spark } of lamps) {
      if (level > 0.01) {
        const rx = side * unit * level;
        if (ring < HALO) {
          ctx.moveTo(x - rx, 0);
          ctx.ellipse(x, 0, rx, (y + above * unit) * level, 0, Math.PI, 2 * Math.PI);
        } else {
          ctx.moveTo(x + rx, -y);
          ctx.ellipse(x, -y, rx, above * unit * level, 0, 0, 2 * Math.PI);
        }
      }
      if (spark > 0.01) {
        const r = SPARK[ring]! * unit * spark * reach;
        ctx.moveTo(x + r, -y);
        ctx.arc(x, -y, r, 0, 2 * Math.PI);
      }
    }

    for (const { x, y, r } of [{ ...dana, r: ofDana(ring) }, { ...flood, r: ring <= ROSE ? ofFlood(ring) : 0 }]) {
      if (r === 0) continue;
      ctx.moveTo(x + r, -y);
      ctx.arc(x, -y, r, 0, 2 * Math.PI);
    }
    ctx.fill();
  });

  // The smaller one lies inside the larger one, or is too small to reach the words.
  const [a, b] = [ofDana(PALE), ofFlood(PALE)];
  return a > b ? { x: dana.x, y: dana.y, r: a } : { x: flood.x, y: flood.y, r: b };
}
