/**
 * The one animation loop: light and smoke. The browser moves the row, Dana's
 * candle and the flames by itself (scene.module.css); this follows them. It
 * stops as soon as nothing on the two canvases changes, and in a hidden tab.
 */
import { paintLight, type Circle, type Lamp } from './light';
import { PUFF_FOR, paintPlume, paintPuff, type Plume } from './smoke';
import type { DanaCandle, SceneProps } from './types';

export type Tone = 'dark' | 'rose' | 'red';

export interface PainterView {
  /** `at` is the place in the row, counted without end; `tip` the height of the wick where a candle is 60 wide. */
  candles: { id: number; at: number; ok: boolean; tip: number }[];
  /** The place at the left end of the shelf. */
  first: number;
  /** Changes when a different call is shown, so that nothing slides from one to the other. */
  epoch: number;
  layout: SceneProps['layout'];
  tone: Tone;
  dana: DanaCandle;
  still: boolean;
}

interface Elements {
  scene: HTMLElement;
  shelf: HTMLElement;
  row: HTMLElement;
  track: () => HTMLElement | null;
  dana: HTMLElement;
  light: HTMLCanvasElement;
  smoke: HTMLCanvasElement;
  onLight?: (ink: Circle) => void;
}

/** Seconds. The first two match the CSS. */
const SLIDE = 0.46;
const DANA_GROWS = 0.62;
const SPARK_FROM = 0.24;
const SPARK_FOR = 0.42;
const CATCH = 0.42;
const OPEN = 0.6;
const COLLAPSE = 0.16;
/** After her payment the shelf lights up again from her side; also in the CSS. */
const WAVE_STEP = 0.05;
/** Smoke needs a moment to look like smoke, so still pictures show it well after it began. */
const STILL_CLOCK = 50;

interface Burning extends Omit<Lamp, 'x' | 'y' | 'spark'> {
  at: number;
  tip: number;
  ok: boolean;
  gone: boolean;
  sparkAt: number;
  /** Dark until then. */
  waitUntil: number;
}

const ease = (p: number) => 1 - (1 - Math.min(1, Math.max(0, p))) ** 3;
const towards = (value: number, target: number, dt: number, time: number) => {
  const next = target + (value - target) * Math.exp(-dt / time);
  return Math.abs(next - target) < 0.004 ? target : next;
};

export function createPainter(el: Elements) {
  const light = el.light.getContext('2d');
  const smoke = el.smoke.getContext('2d');
  let view: PainterView | null = null;
  let raf = 0;
  let last = 0;
  let clock = STILL_CLOCK;
  let movingUntil = 0;
  let box = { unit: 10, slot: 40, candle: 40, rail: 40, top: 0, reach: 1 };
  let resized = true;
  let lightChanged = true;
  let lightShown = false;

  const lamps = new Map<number, Burning>();
  let slides: { at: number; places: number }[] = [];
  let plumes: { of: number | 'dana'; plume: Plume }[] = [];
  /** When Dana's flame died, for the cloud it leaves. */
  let puffAt = -Infinity;
  let danaSince = clock;
  let danaFrom = 0;
  let danaLevel = 0;
  let bloom = 0;
  let flood = 0;
  /** The rose light comes from Dana's candle, not from the start of the shelf. */
  let floodFromDana = false;

  function measure() {
    const css = getComputedStyle(el.shelf);
    const px = (name: string) => parseFloat(css.getPropertyValue(name)) || 0;
    box = {
      unit: px('--scene-unit'),
      slot: px('--scene-slot'),
      candle: px('--scene-candle'),
      rail: px('--scene-rail'),
      top: px('--smoke-top'),
      reach: parseFloat(css.getPropertyValue('--reach')) || 1,
    };
    const fit = (canvas: HTMLCanvasElement, density: number) => {
      const width = Math.round(canvas.clientWidth * density);
      const height = Math.round(canvas.clientHeight * density);
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
    };
    fit(el.light, Math.min(2, window.devicePixelRatio || 1));
    // Smoke is soft anyway, so extra pixels would only cost time.
    fit(el.smoke, 1);
    resized = false;
    lightChanged = true;
  }

  /** Dana's light follows her candle's story, measured from the moment the state changed. */
  function danaLight(state: DanaCandle, since: number, dt: number): number {
    if (state === 'trying') {
      if (since < CATCH) return Math.max(danaFrom, 0.1 * ease((since - 0.12) / (CATCH - 0.12)));
      return Math.max(danaFrom, 0.1 + 0.9 * ease((since - CATCH) / OPEN));
    }
    if (state === 'paid') return towards(danaLevel, 1, dt, 0.12);
    return since < COLLAPSE ? danaFrom * (1 - (since / COLLAPSE) ** 2) : 0;
  }

  /** Moves every value on by `dt` seconds; at once when `dt` is infinite. */
  function advance(dt: number, now: PainterView) {
    let changed = false;
    const set = (before: number, after: number) => {
      changed ||= before !== after;
      return after;
    };
    for (const [id, lamp] of lamps) {
      const dark = now.tone === 'red' || now.dana === 'trying' || clock < lamp.waitUntil;
      const target = lamp.ok && !lamp.gone && !dark ? 1 : 0;
      lamp.level = set(lamp.level, towards(lamp.level, target, dt, target ? 0.12 : 0.15));
      changed ||= clock - lamp.sparkAt < SPARK_FROM + SPARK_FOR + 0.1 || clock < lamp.waitUntil;
      if (lamp.gone && lamp.level === 0) lamps.delete(id);
    }
    const settled = dt === Infinity;
    danaLevel = set(danaLevel, danaLight(now.dana, settled ? Infinity : clock - danaSince, dt));
    bloom = set(bloom, towards(bloom, now.dana === 'paid' ? 1 : 0, dt, 0.25));
    const rose = now.tone === 'rose' ? 1 : 0;
    flood = set(flood, towards(flood, rose, dt, rose ? 0.34 : 0.1));
    lightChanged ||= changed;
  }

  function sparkOf(lamp: Burning): number {
    // Beside her failed payment the next customer gets the match, but no light on the wall.
    if (view?.dana === 'failed') return 0;
    const p = (clock - lamp.sparkAt - SPARK_FROM) / SPARK_FOR;
    return p > 0 && p < 1 ? Math.sin(Math.PI * p ** 0.85) : 0;
  }

  function paint(now: PainterView) {
    if (!light || !smoke) return;
    if (resized) measure();
    if (clock < movingUntil) lightChanged = true;
    const { unit, slot, candle, rail, top, reach } = box;
    const needsLight = lightChanged && (lightShown || danaLevel > 0 || flood > 0 || [...lamps.values()].some((l) => l.level > 0 || sparkOf(l) > 0));
    lightChanged = false;
    if (!needsLight && plumes.length === 0) {
      smoke.clearRect(0, 0, el.smoke.width, el.smoke.height);
      return;
    }

    const row = el.row.getBoundingClientRect();
    const start = (el.track()?.getBoundingClientRect().left ?? row.left) - row.left;
    const stand = el.dana.getBoundingClientRect();
    const wick = { x: stand.left + stand.width * 0.51 - row.left, y: row.bottom - stand.top - stand.height * 0.142 };
    const place = (lamp: Burning) => ({ x: start + slot * (lamp.at + 0.5), y: (lamp.tip / 60) * candle });

    if (needsLight) {
      const flame = (15 / 60) * candle;
      const shining = [...lamps.values()].map((lamp) => {
        const { x, y } = place(lamp);
        return { x, y: y + flame, level: lamp.level, spark: sparkOf(lamp) };
      });
      const visible = shining.filter((l) => l.x > -slot && (l.level > 0 || l.spark > 0));
      const density = el.light.width / (el.light.clientWidth || 1);
      light.setTransform(1, 0, 0, 1, 0, 0);
      light.clearRect(0, 0, el.light.width, el.light.height);
      const wall = el.scene.getBoundingClientRect();
      const left = row.left - wall.left;
      light.setTransform(density, 0, 0, density, left * density, el.light.height - rail * density);
      const hers = { x: wick.x, y: wick.y + stand.height * 0.06 };
      const ink = paintLight(
        light,
        {
          lamps: visible,
          dana: { ...hers, level: danaLevel, bloom },
          // The rose wall opens where the wave starts, or from Dana's candle if hers is the first to burn.
          flood: { ...(visible.length > 0 && !floodFromDana ? { x: 0, y: 0 } : hers), level: flood },
        },
        unit,
        reach,
      );
      el.onLight?.({ x: left + ink.x, y: row.bottom - wall.top - ink.y, r: ink.r });
      lightShown = visible.length > 0 || danaLevel > 0 || flood > 0;
    }

    const { width, height } = el.smoke;
    smoke.clearRect(0, 0, width, height);
    if (plumes.length === 0) return;
    // The smoke canvas covers only the right end of the wall; see scene.module.css.
    const left = row.left - el.smoke.getBoundingClientRect().left;
    const floor = height - rail;
    const roof = height - el.scene.clientHeight;
    const drag = (at: number) =>
      slides.reduce((sum, s) => sum + s.places * slot * (ease((clock - s.at) / SLIDE) - ease((at - s.at) / SLIDE)), 0) * 0.55;
    const shelfCeiling = floor - (170 / 60) * candle - 4 * unit;
    for (const { of, plume } of plumes) {
      if (of === 'dana') {
        const y = floor - wick.y;
        const ceiling = Math.max(roof + top, y - 17 * unit);
        // Without room to rise there is no smoke: on a phone the words come down to her candle.
        const strength = plume.strength * Math.min(1, Math.max(0, (y - ceiling) / unit - 4) / 5);
        if (strength > 0) paintPlume(smoke, { ...plume, strength }, clock, left + wick.x, y, ceiling, () => 0);
        continue;
      }
      const lamp = lamps.get(of);
      if (!lamp) continue;
      const { x, y } = place(lamp);
      paintPlume(smoke, plume, clock, left + x, floor - y, shelfCeiling, drag);
    }
    paintPuff(smoke, clock - puffAt, left + wick.x, floor - wick.y, unit);
    // Whatever drifts to the left fades out before it can reach the words.
    const veil = smoke.createLinearGradient(0, 0, slot, 0);
    veil.addColorStop(0, '#000');
    veil.addColorStop(1, 'transparent');
    smoke.globalCompositeOperation = 'destination-out';
    smoke.fillStyle = veil;
    smoke.fillRect(0, 0, slot, height);
    smoke.globalCompositeOperation = 'source-over';
  }

  const smokeOfCandle = (id: number, from: number): Plume => ({
    from,
    until: Infinity,
    life: 2.8,
    threads: 7,
    grain: 0.08,
    width: 0.55 * box.unit,
    sway: 1.5 * box.unit,
    drift: 2.2 * box.unit,
    strength: 0.42,
    core: 1.2,
    body: 6,
    seed: id * 13.7,
  });

  const smokeOfDana = (from: number): Plume => ({
    from,
    until: Infinity,
    life: 4,
    threads: 16,
    grain: 0.07,
    width: 2.6 * box.unit,
    sway: 3.6 * box.unit,
    drift: 1.5 * box.unit,
    strength: 0.3,
    core: 1.5,
    body: 9,
    seed: 4.2,
  });

  function updateSmoke(next: PainterView, before: PainterView | null) {
    const smoking = next.layout === 'strip' ? [] : next.candles.slice(-2).filter((c) => !c.ok).map((c) => c.id);
    const settled = next.still || before === null || before.epoch !== next.epoch;
    if (settled) plumes = plumes.filter((p) => p.of === 'dana');
    for (const p of plumes) {
      if (p.of !== 'dana' && !smoking.includes(p.of)) p.plume.until = Math.min(p.plume.until, clock);
    }
    for (const id of smoking) {
      if (plumes.some((p) => p.of === id)) continue;
      const began = settled ? clock - 10 : clock + SPARK_FROM + SPARK_FOR * 0.8;
      plumes.push({ of: id, plume: smokeOfCandle(id, began) });
    }

    const failed = next.dana === 'failed';
    if (failed && before?.dana !== 'failed') {
      const inStride = !next.still && before !== null;
      plumes = plumes.filter((p) => p.of !== 'dana');
      plumes.push({ of: 'dana', plume: smokeOfDana(inStride ? clock + PUFF_FOR * 0.3 : clock - 10) });
      if (inStride) puffAt = clock;
    } else if (!failed) {
      if (next.still) plumes = plumes.filter((p) => p.of !== 'dana');
      for (const p of plumes) if (p.of === 'dana') p.plume.until = Math.min(p.plume.until, clock);
    }
  }

  function updateLamps(next: PainterView, instant: boolean) {
    const newest = next.candles.at(-1)?.id;
    const present = new Set<number>();
    for (const { id, at, ok, tip } of next.candles) {
      present.add(id);
      const lamp = lamps.get(id);
      if (lamp) Object.assign(lamp, { at, ok, gone: false });
      else lamps.set(id, { at, ok, tip, gone: false, level: 0, waitUntil: 0, sparkAt: !instant && !ok && id === newest ? clock : -Infinity });
    }
    for (const [id, lamp] of lamps) if (!present.has(id)) lamp.gone = true;
  }

  function busy(now: PainterView): boolean {
    return !now.still && (clock < movingUntil || lightChanged || plumes.length > 0);
  }

  function frame(time: number) {
    raf = 0;
    if (!view || view.still) return;
    const passed = (time - last) / 1000;
    // Screens faster than 60 Hz get every second picture; the eye does not miss it here.
    if (last && passed < 0.012) {
      raf = requestAnimationFrame(frame);
      return;
    }
    last = time;
    const dt = Math.min(0.1, Math.max(0, passed));
    clock += dt;
    slides = slides.filter((s) => clock - s.at < 6);
    plumes = plumes.filter((p) => clock - p.plume.until < p.plume.life);
    advance(dt, view);
    const more = busy(view);
    paint(view);
    if (more) raf = requestAnimationFrame(frame);
    else last = 0;
  }

  function wake() {
    if (raf || !view || document.hidden) return;
    if (view.still) {
      paint(view);
      return;
    }
    last = 0;
    raf = requestAnimationFrame(frame);
  }

  const observer = new ResizeObserver(() => {
    resized = true;
    movingUntil = Math.max(movingUntil, clock + 0.05);
    lightChanged = true;
    wake();
  });
  observer.observe(el.scene);

  const visibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else {
      lightChanged = true;
      wake();
    }
  };
  document.addEventListener('visibilitychange', visibility);

  return {
    show(next: PainterView) {
      const before = view;
      const instant = next.still || before === null || before.epoch !== next.epoch;
      if (before?.layout !== next.layout || resized) measure();
      if (next.still) clock = STILL_CLOCK;
      if (instant) {
        lamps.clear();
        slides = [];
      } else if (next.first !== before.first) {
        slides.push({ at: clock, places: next.first - before.first });
        movingUntil = Math.max(movingUntil, clock + SLIDE + 0.05);
      }
      if (before && before.layout !== next.layout) movingUntil = Math.max(movingUntil, clock + DANA_GROWS + 0.1);
      if (before?.dana !== next.dana) {
        danaSince = clock;
        danaFrom = danaLevel;
      }
      updateLamps(next, instant);
      if (before?.tone !== 'rose') floodFromDana = before?.dana === 'trying' && next.dana === 'paid';
      if (!instant && floodFromDana && before?.dana === 'trying') {
        const end = next.first + next.candles.length;
        for (const lamp of lamps.values()) lamp.waitUntil = clock + (end - lamp.at) * WAVE_STEP;
      }
      updateSmoke(next, before);
      view = next;
      if (instant) advance(Infinity, next);
      lightChanged = true;
      wake();
    },
    destroy() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener('visibilitychange', visibility);
    },
  };
}
