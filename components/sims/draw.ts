import { drawElectricity, gapBox } from "./draw-electricity";
import { drawGravity } from "./draw-gravity";
import { drawMotion, launchBox } from "./draw-motion";
import { drawWaves } from "./draw-waves";
import { drawScene } from "./draw-scene";
import type { Draw, Paint } from "./paint";

export const DRAW: Record<string, Draw> = { ...drawElectricity, ...drawGravity, ...drawMotion, ...drawWaves, scene: drawScene };

export type Handle = { x: number; y: number; label: string; value: number; /** pixel position back to a value */ from: (px: number, py: number) => number; axis: "x" | "y" };

/** Where the learner's sketch handles sit, for templates that take a sketch first. */
export function sketchHandles(p: Paint, sketch: { arrows?: number[]; path?: number[] }): Handle[] {
  if (p.t.id === "charges") {
    const max = p.w * 0.22;
    return (sketch.arrows ?? [0, 0]).map((v, i) => {
      const x0 = p.X(i ? p.s.d : 0);
      return { x: x0 + v * max, y: p.Y(0) + (i ? 46 : -46), label: `Your arrow for the ${i ? "right" : "left"} charge`, value: v, axis: "x", from: (px) => clamp((px - x0) / max) };
    });
  }
  const box = pathBox(p);
  if (!box) return [];
  const n = (sketch.path ?? []).length;
  return (sketch.path ?? []).map((v, i) => ({ x: box.x0 + (box.w * i) / (n - 1), y: box.y0 - v * box.h, label: `Your path, point ${i + 1} of ${n}`, value: v, axis: "y" as const, from: (_px: number, py: number) => clamp((box.y0 - py) / box.h, box.min) }));
}
const clamp = (v: number, min = -1) => Math.max(min, Math.min(1, v));

/** Points the learner can drag in the picture, and the settings a new place gives them. */
export function dragPoints(p: Paint): { x: number; y: number; label: string; keys: { x: string; y?: string }; at: (px: number, py: number) => Record<string, number> }[] {
  const { s, X, Y, u } = p, cm = (px: number, py: number) => ({ x: ((px - X(0)) / u) * 100, y: ((Y(0) - py) / u) * 100 });
  if (p.t.id === "charges" && p.show.has("probe")) return [{ x: X(s.x), y: Y(s.y), label: "probe", keys: { x: "x", y: "y" }, at: cm }];
  if (p.t.id === "three-charges") return [{ x: X(s.d), y: Y(0), label: "charge B", keys: { x: "d" }, at: (px, py) => ({ d: cm(px, py).x }) }, { x: X(s.x), y: Y(s.y), label: "charge C", keys: { x: "x", y: "y" }, at: cm }];
  if (p.t.id === "plate-potential") { const g = gapBox(p); return [{ x: g.x0 + g.W * (1 - s.x), y: g.y, label: "point", keys: { x: "x" }, at: (px) => ({ x: (1 - (px - g.x0) / g.W) * 100 }) }]; }
  return [];
}

/** The part of the picture a path is drawn in. */
export function pathBox(p: Paint): { x0: number; w: number; y0: number; h: number; min: number } | null {
  if (p.t.id === "plates") {
    const u = Math.min((p.w * 0.62) / p.s.L, (p.h * 0.62) / p.s.d);
    return { x0: p.w * 0.14, w: p.s.L * u, y0: p.h * 0.48, h: (p.s.d / 2) * u, min: -1 };
  }
  if (p.t.id === "projectile") { const b = launchBox(p); return { x0: b.x0, w: b.w, y0: b.y0, h: b.h, min: 0 }; }
  return null;
}
