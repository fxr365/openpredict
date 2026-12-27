import { evalFn, getFn, parseQuantity, type EngineFn } from "@/lib/physics";
import { defaults, getTemplate, readSettings, sceneTemplate, type Settings, type Template } from "@/lib/sims";
import type { Scene, View } from "./schema";

export type GraphView = Extract<View, { kind: "graph" }>;
export type Curve = { points: { x: number; y: number }[]; x: { label: string; unit: string }; y: { label: string; unit: string }; fn: EngineFn };

/** The curve for a graph view, calculated by the engine. Slider values are SI. */
export function curve(v: GraphView, moved: Record<string, number> = {}, n = 160): Curve {
  const fn = getFn(v.fn);
  if (!fn) throw new Error(`Unknown function "${v.fn}"`);
  const args = { ...Object.fromEntries(Object.entries(v.args).map(([k, t]) => [k, parseQuantity(t)!.value])), ...moved };
  const points = Array.from({ length: n + 1 }, (_, i) => { const x = v.from + ((v.to - v.from) * i) / n; return { x, y: evalFn(fn, { ...args, [v.x]: x }) }; }).filter((p) => Number.isFinite(p.y));
  return { points, fn, x: { label: fn.inputs[v.x].label, unit: niceUnit([v.from, v.to], fn.inputs[v.x].unit) }, y: { label: fn.out.label, unit: fn.out.show ?? fn.out.unit } };
}

/** A unit that keeps axis numbers short. */
function niceUnit(range: number[], unit: string): string {
  const top = Math.max(...range.map(Math.abs));
  if (unit === "rad") return "deg";
  if (!/^(m|s|C|V|A|N|J|F|Hz|kg|ohm)$/.test(unit) || unit === "kg" || top === 0 || top < 1e-12) return unit;
  if (unit === "s" && top >= 1) return "s";
  const steps: [number, string][] = unit === "m" ? [[1e4, "km"], [1, "m"], [1e-2, "cm"], [1e-3, "mm"], [1e-6, "um"], [0, "nm"]] : [[1e9, "G"], [1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "u"], [1e-9, "n"], [0, "p"]];
  const pick = steps.find(([min]) => top >= min)![1];
  return unit === "m" ? pick : pick + unit;
}

/** Picture bounds for a curve: starts at zero unless the values sit far from it. */
export function bounds(ys: number[]): [number, number] {
  let lo = Math.min(0, ...ys), hi = Math.max(0, ...ys);
  if (lo === hi) hi = lo + 1;
  const pad = (hi - lo) * 0.08;
  return [lo < 0 ? lo - pad : 0, hi > 0 ? hi + pad : 0];
}

/** The curve in picture coordinates, 0–1 on each axis, as the sketch checker needs it. */
export function normalized(c: Curve): { x: number; y: number }[] {
  const [lo, hi] = bounds(c.points.map((p) => p.y));
  const x0 = c.points[0].x, x1 = c.points.at(-1)!.x;
  return c.points.map((p) => ({ x: (p.x - x0) / (x1 - x0), y: (p.y - lo) / (hi - lo) }));
}

/** Slider limits for a graph's other inputs: a quarter to four times the starting value, inside the safe range. */
export function graphSlider(v: GraphView, key: string) {
  const i = getFn(v.fn)!.inputs[key], start = parseQuantity(v.args[key])!.value;
  if (start === 0) return { min: Math.max(i.min, 0), max: Math.min(i.max, 1), start, label: i.label, unit: i.unit };
  const [a, b] = [start / 4, start * 4].sort((x, y) => x - y);
  return { min: Math.max(i.min, a), max: Math.min(i.max, b), start, label: i.label, unit: i.unit };
}

type Playable = { template: string } | { scene: Scene };
export const templateOf = (v: Playable): Template => {
  if ("scene" in v) return sceneTemplate(v.scene);
  const t = getTemplate(v.template);
  if (!t) throw new Error(`Unknown interactive "${v.template}"`);
  return t;
};
export const startSettings = (v: Playable & { settings?: Settings }): Settings => (v.settings ? readSettings(templateOf(v), v.settings) : defaults(templateOf(v)));

export const sketchKind = (v?: View): "arrows" | "path" | "graph" | null => (v?.kind === "graph" ? "graph" : v?.kind === "sim" ? sketchOf(templateOf(v).sketch, v.show) : null);
/** Force arrows are only worth drawing where the picture goes on to show the forces. */
const sketchOf = (k: "arrows" | "path" | undefined, show: string[]) => (k === "arrows" && !show.includes("forces") ? null : (k ?? null));
