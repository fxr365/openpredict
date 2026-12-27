import { evalFn, getFn, parseQuantity, parseUnit, sameDim, type Area } from "@/lib/physics";

/** Slider values are kept in the unit the learner sees. `si()` converts before any physics. */
export type Param = {
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  value: number;
  /** Named choices, such as electron or proton. The value is the index. */
  options?: string[];
  /** Set by dragging this thing in the picture, so it has no slider. */
  drag?: string;
};
export type SI = Record<string, number>;
export type Settings = Record<string, number>;
export type Readout = { label: string; unit: string; of: (s: SI, frame?: number[]) => number; signs?: [positive: string, negative: string]; /** The control an experimenter turns to find this value, in the same unit. */ found?: string };
export type Track = { frames: number[][]; /** simulated seconds between frames */ dt: number; /** real seconds to play it all */ play: number; /** A change that finishes by itself. A new setting plays it, and a still picture shows how it ends. */ settles?: boolean };

export type Template = {
  id: string;
  area: Area;
  title: string;
  /** For the lesson maker: what it shows and which ideas it suits. */
  use: string;
  params: Record<string, Param>;
  readouts: Record<string, Readout>;
  /** Things that can be switched on: arrows, field lines and so on. */
  shows: Record<string, string>;
  /** Visible area in metres, for templates drawn in real space. */
  world?: { x0: number; x1: number; y0: number; y1: number };
  /** Slides the visible area, so the picture stays centred. */
  mid?: (s: SI) => number;
  track?: (s: SI) => Track;
  describe: (s: SI) => string;
  scaleNote?: string;
  /** What the learner can sketch before the reveal. */
  sketch?: "arrows" | "path";
};

/** True for a reading that changes while the motion plays. Those readouts take the current frame. */
export const isLive = (r: Readout) => r.of.length > 1;
export const phys = (id: string, a: SI) => evalFn(getFn(id)!, a);

const scaleOf = (unit: string) => parseUnit(unit)?.scale ?? 1;
export const si = (t: Template, s: Settings): SI => Object.fromEntries(Object.entries(t.params).map(([k, p]) => [k, (s[k] ?? p.value) * (p.options ? 1 : scaleOf(p.unit))]));
export const defaults = (t: Template): Settings => Object.fromEntries(Object.entries(t.params).map(([k, p]) => [k, p.value]));
export const snap = (p: Param, v: number) => {
  const n = p.min + Math.round((Math.min(p.max, Math.max(p.min, v)) - p.min) / p.step) * p.step;
  return Number(Math.min(p.max, n).toPrecision(10));
};
export const read = (t: Template, key: string, s: Settings, frame?: number[]) => t.readouts[key].of(si(t, s), frame);

/** Turns "4 μC", "electron" or 0.3 into a slider value. Throws a message the lesson maker can act on. */
export function readSetting(t: Template, key: string, raw: string | number): number {
  const p = t.params[key];
  if (!p) throw new Error(`${t.id} has no setting "${key}". Settings: ${Object.keys(t.params).join(", ")}`);
  if (p.options) {
    const i = typeof raw === "number" ? raw : p.options.findIndex((o) => o.toLowerCase() === raw.trim().toLowerCase());
    if (!(i in p.options)) throw new Error(`${key} must be one of: ${p.options.join(", ")}`);
    return i;
  }
  const q = parseQuantity(String(raw));
  if (!q) throw new Error(`can't read ${key} = "${raw}"`);
  const need = parseUnit(p.unit)!;
  if (q.unit ? !sameDim(q.dim, need.dim) : p.unit !== "" && typeof raw === "string") throw new Error(`${key} needs a unit like ${p.unit}`);
  const v = Number((q.unit ? q.value / need.scale : q.raw).toPrecision(10));
  if (v < p.min - 1e-9 || v > p.max + 1e-9) throw new Error(`${key} = ${raw} is outside the range ${p.min} to ${p.max} ${p.unit}`);
  return snap(p, v);
}

export function readSettings(t: Template, raw: Record<string, string | number>): Settings {
  return { ...defaults(t), ...Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, readSetting(t, k, v)])) };
}

const gridOf = (p: Param, max: number) => {
  const n = Math.round((p.max - p.min) / p.step);
  const stride = Math.max(1, Math.ceil(n / max));
  const out: number[] = [];
  for (let i = 0; i <= n; i += stride) out.push(snap(p, p.min + i * p.step));
  return out;
};

export type Goal = { readout: string; value: number; tolerance: number; example: Settings };

/** Solves a "set it" or "place it" question with the learner's own controls, or explains why it can't be used. */
export function solveGoal(t: Template, start: Settings, controls: string[], readout: string, value: number): Goal {
  if (!t.readouts[readout]) throw new Error(`${t.id} has no readout "${readout}". Readouts: ${Object.keys(t.readouts).join(", ")}`);
  if (!controls.length) throw new Error("A question like this needs at least one control");
  const [a, b] = controls;
  const f = (s: Settings) => { const v = read(t, readout, s); return Number.isFinite(v) ? v : Infinity; };
  let best = { s: start, err: Infinity };
  // Among settings that fit equally well, keep the one nearest the start.
  const far = (s: Settings) => controls.reduce((n, c) => n + Math.abs(s[c] - start[c]) / (t.params[c].max - t.params[c].min), 0);
  const tie = Math.abs(value) * 1e-9 + 1e-30;
  const tryAt = (s: Settings) => { const err = Math.abs(f(s) - value); if (err < best.err - tie || (err <= best.err + tie && far(s) < far(best.s))) best = { s, err }; };
  const ga = gridOf(t.params[a], b ? 200 : 4000), gb = b ? gridOf(t.params[b], 200) : [];
  for (const x of ga) if (b) for (const y of gb) tryAt({ ...start, [a]: x, [b]: y }); else tryAt({ ...start, [a]: x });
  // Finish on the slider's own steps, in case the grid was coarser.
  for (let pass = 0; pass < 3; pass++)
    for (const key of [a, b].filter(Boolean)) {
      const p = t.params[key], from = best.s[key];
      for (let i = -40; i <= 40; i++) tryAt({ ...best.s, [key]: snap(p, from + i * p.step) });
    }
  let span = 0;
  // A switch or a short list of steps has nothing in between, so its neighbours don't widen the target.
  for (const key of [a, b].filter((k) => k && (t.params[k].max - t.params[k].min) / t.params[k].step > 10)) for (const d of [-1, 1]) {
    const v = f({ ...best.s, [key]: snap(t.params[key], best.s[key] + d * t.params[key].step) });
    if (Number.isFinite(v)) span = Math.max(span, Math.abs(v - value));
  }
  const tolerance = Math.max(0.03 * Math.abs(value), span, best.err * 1.01);
  let largest = 0;
  for (const x of ga) { const v = f({ ...best.s, [a]: x }); if (Number.isFinite(v)) largest = Math.max(largest, Math.abs(v)); }
  if (best.err > Math.max(0.03 * Math.abs(value), 0.02 * largest)) throw new Error(`No setting of ${controls.join(" and ")} makes ${readout} equal that goal. The nearest is ${read(t, readout, best.s).toPrecision(3)} (basic units)`);
  if (tolerance > Math.max(0.25 * Math.abs(value), 0.1 * largest)) throw new Error("The control is too coarse to answer this question");
  if (Math.abs(f(start) - value) <= tolerance) throw new Error("The starting position already solves it. Start somewhere else");
  return { readout, value, tolerance, example: best.s };
}

/** Checks that an experiment can reveal a hidden value from what the learner can change and measure. */
export function canMeasure(t: Template, settings: Settings, hidden: string, change: string, measure: string): boolean {
  const p = t.params[change], h = t.params[hidden];
  const xs = Array.from({ length: 6 }, (_, i) => snap(p, p.min + ((i + 0.5) / 6) * (p.max - p.min)));
  const run = (value: number) => xs.map((x) => read(t, measure, { ...settings, [hidden]: value, [change]: x }));
  const truth = run(settings[hidden]);
  if (!truth.every(Number.isFinite) || truth.every((v) => v === 0)) return false;
  const miss = (value: number) => run(value).reduce((s, v, i) => s + Math.abs(v - truth[i]), 0) / truth.reduce((s, v) => s + Math.abs(v), 0);
  return [0.85, 1.15].every((k) => { const v = Math.min(h.max, Math.max(h.min, settings[hidden] * k)); return v === settings[hidden] || miss(v) > 0.05; });
}

const POWERS: [number, string][] = [[-3, "1/x³"], [-2, "1/x²"], [-1.5, "1/x^1.5"], [-1, "1/x"], [-0.5, "1/√x"], [0, "no change"], [0.5, "√x"], [1, "x"], [1.5, "x^1.5"], [2, "x²"], [3, "x³"]];
/** The power law linking a readout to a control, measured from the engine, or null if there isn't one. */
export function powerLaw(t: Template, settings: Settings, change: string, measure: string): { power: number; text: string } | null {
  const p = t.params[change];
  const lo = Math.max(p.min, p.max / 10), xs = Array.from({ length: 8 }, (_, i) => lo * (p.max / lo) ** (i / 7)).filter((x) => x > 0);
  const pts = xs.map((x) => [Math.log(x), Math.log(Math.abs(read(t, measure, { ...settings, [change]: x })))]);
  if (pts.length < 4 || !pts.flat().every(Number.isFinite)) return null;
  const slopes = pts.slice(1).map((q, i) => (q[1] - pts[i][1]) / (q[0] - pts[i][0]));
  const mean = slopes.reduce((a, b) => a + b, 0) / slopes.length;
  const hit = POWERS.find(([n]) => slopes.every((s) => Math.abs(s - n) < 0.04));
  return hit ? { power: hit[0], text: hit[1] } : Math.abs(mean) < 1e-9 ? { power: 0, text: "no change" } : null;
}

/** Adds the spread a real instrument would show. */
export const noisy = (v: number, spread: number) => v * (1 + spread * Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()));
