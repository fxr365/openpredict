import { CONST, formatQuantity } from "@/lib/physics";
import { slope, trackY } from "@/lib/sims/motion";
import { arrow, disc, label, line, measure, rect, type Draw, type Paint } from "./paint";

type Pt = [number, number];
const quiet = (p: Paint) => ({ color: p.c.quiet, width: 1.5 });
const tell = (p: Paint, k: string, text: string) => (p.hidden === k ? "?" : text);

/** A small graph with a moving point. `ys` are values at even times. */
export function graph(p: Paint, x: number, y: number, w: number, h: number, ys: number[], upto: number, name: string, axis = "time") {
  const top = Math.max(...ys.map(Math.abs), 1e-9), low = Math.min(...ys) < 0, zero = low ? y + h / 2 : y + h, k = (low ? h / 2 : h) / top;
  line(p, [[x, y], [x, y + h]], quiet(p));
  line(p, [[x, zero], [x + w, zero]], quiet(p));
  label(p, name, x + 6, y - 10, { color: p.c.quiet, size: 13, align: "left" });
  label(p, axis, x + w, zero + 12, { color: p.c.quiet, size: 12, align: "right" });
  const pts = ys.slice(0, upto + 1).map((v, i) => [x + (w * i) / (ys.length - 1), zero - v * k] as Pt);
  if (p.reveal) { line(p, pts, { width: 2.5 }); const q = pts.at(-1); if (q) disc(p, q[0], q[1], 4, { fill: p.c.text }); }
}
const box = (p: Paint, x: number, y: number, w: number, h: number) => rect(p, x - w / 2, y - h, w, h, { fill: p.c.panel, stroke: p.c.text, r: 6 });
/** Energy bars, shared so every sim shows energy the same way. */
export function bars(p: Paint, x: number, y: number, h: number, items: [string, number][], total: number) {
  items.forEach(([name, v], i) => { const X = x + i * 58, H = Math.max(0, Math.min(1, v / total)) * h; rect(p, X, y - h, 26, h, { stroke: p.c.line, r: 4 }); if (H > 1) rect(p, X, y - H, 26, H, { fill: p.c.text, alpha: 0.85, r: 4 }); label(p, name, X + 13, y + 13, { size: 12, color: p.c.quiet }); });
}

const push: Draw = (p) => {
  const { s } = p, f = p.reveal && p.frame ? p.frame : [0, s.v0], cx = p.w / 2, cy = p.h * 0.66, cos = Math.cos(s.angle), sin = Math.sin(s.angle), at = (along: number, up: number): Pt => [cx + along * cos - up * sin, cy - along * sin - up * cos];
  // The ground moves past, so the box stays in view.
  const L = p.w * 0.46, u = 34;
  line(p, [at(-L, 0), at(L, 0)], { width: 2 });
  for (let k = -12; k <= 12; k++) { const d = ((((k * 40 - f[0] * u) % (L * 2)) + L * 3) % (L * 2)) - L; if (Math.abs(d) < L) line(p, [at(d, 0), at(d - 8, -9)], quiet(p)); }
  if (s.angle) label(p, formatQuantity(s.angle, "deg", 2), ...at(-L * 0.8, 24), { color: p.c.quiet, size: 13 });
  const { ctx } = p;
  ctx.save(); ctx.translate(...at(0, 0)); ctx.rotate(-s.angle);
  box(p, 0, 0, 74, 52); ctx.restore();
  label(p, tell(p, "m", formatQuantity(s.m, "kg", 2)), ...at(-16, 34), { size: 13 });
  const F = slope(s, f[1]), k = 80 / Math.max(s.m * CONST.g.value, s.F, 1), go = (along: number, up: number, da: number, du: number, name: string, small = false) => { const a = at(along, up), b = at(along + da, up + du); arrow(p, a[0], a[1], b[0] - a[0], b[1] - a[1], { label: name, ...(small ? { color: p.c.quiet, width: 2 } : {}) }); };
  if (p.reveal && p.show.has("forces")) {
    go(37, 26, s.F * k, 0, "push");
    if (F.f) go(F.f > 0 ? 37 : -37, 8, F.f * k, 0, "friction");
    go(0, 52, 0, F.N * k, "normal");
    const c = at(0, 20); arrow(p, c[0], c[1], 0, s.m * CONST.g.value * k, { label: "gravity" });
  }
  if (p.show.has("velocity") && Math.abs(f[1]) > 0.01) go(f[1] > 0 ? 46 : -46, 72, Math.sign(f[1]) * Math.min(80, 16 + Math.abs(f[1]) * 6), 0, "velocity", true);
};

/** Fits the largest path this speed could make, so the scale never gives the answer away. */
export const launchBox = (p: Paint) => { const { v, h } = p.s, g = CONST.g.value, X = (v / g) * Math.sqrt(v * v + 2 * g * h), Y = h + (v * v) / (2 * g), u = Math.min((p.w - 70) / Math.max(X, 1), (p.h - 78) / Math.max(Y, 1)); return { x0: 34, y0: p.h - 40, u, w: Math.max(X, 1) * u, h: Math.max(Y, 1) * u }; };
const projectile: Draw = (p) => {
  const { s } = p, b = launchBox(p), X = (m: number) => b.x0 + m * b.u, Y = (m: number) => b.y0 - m * b.u, f = p.reveal && p.frame ? p.frame : [0, s.h, s.v * Math.cos(s.angle), s.v * Math.sin(s.angle)];
  line(p, [[0, b.y0], [p.w, b.y0]], quiet(p));
  const tick = [1, 2, 5, 10, 20, 50, 100].find((t) => t * b.u > 44) ?? 200;
  for (let m = 0; X(m) < p.w - 20; m += tick) { line(p, [[X(m), b.y0], [X(m), b.y0 + 5]], quiet(p)); label(p, m ? `${m}` : "0 m", X(m), b.y0 + 16, { size: 12, color: p.c.quiet }); }
  if (s.h) rect(p, X(0) - 16, Y(s.h), 16, s.h * b.u, { fill: p.c.raised, stroke: p.c.quiet, r: 2 });
  if (p.sketch?.path) { const h = p.sketch.path; line(p, h.map((v, i) => [b.x0 + (b.w * i) / (h.length - 1), b.y0 - v * b.h] as Pt), { color: p.c.pred, dash: true, width: 2.5 }); }
  if (p.reveal && p.past) line(p, p.past.map((q) => [X(q[0]), Y(q[1])] as Pt), { width: 2.5 });
  const x = X(f[0]), y = Y(f[1]), k = 60 / Math.max(s.v, 1);
  if (!p.reveal) arrow(p, x, y, f[2] * k, -f[3] * k, { width: 2.5 });
  if (p.reveal && p.show.has("velocity")) { arrow(p, x, y, f[2] * k, 0, { color: p.c.quiet, width: 2 }); arrow(p, x, y, 0, -f[3] * k, { color: p.c.quiet, width: 2 }); }
  if (p.reveal && p.show.has("forces")) arrow(p, x, y, 0, 34, { label: "gravity" });
  disc(p, x, y, 8, { fill: p.c.text, stroke: p.c.panel });
};

const cart: Draw = (p) => {
  const { s } = p, f = p.reveal && p.frame ? p.frame : [0, s.v0, 0], xs = p.frames?.map((q) => q[0]) ?? [0], far = Math.max(5, ...xs.map(Math.abs)), y = p.h * 0.3, u = (p.w * 0.42) / far, x = p.w / 2 + f[0] * u;
  line(p, [[14, y], [p.w - 14, y]], { width: 2 });
  const tick = [1, 2, 5, 10, 20, 50, 100].find((t) => t * u > 40) ?? 200;
  for (let m = 0; m * u < p.w / 2 - 14; m += tick) for (const sg of m ? [-1, 1] : [1]) { line(p, [[p.w / 2 + sg * m * u, y], [p.w / 2 + sg * m * u, y + 6]], quiet(p)); label(p, m ? `${sg < 0 ? "−" : ""}${m}` : "0 m", p.w / 2 + sg * m * u, y + 17, { size: 12, color: p.c.quiet }); }
  rect(p, x - 22, y - 26, 44, 18, { fill: p.c.panel, stroke: p.c.text, r: 5 });
  disc(p, x - 12, y - 5, 5, { stroke: p.c.text }); disc(p, x + 12, y - 5, 5, { stroke: p.c.text });
  if (p.show.has("velocity") && Math.abs(f[1]) > 0.05) { arrow(p, x, y - 38, Math.sign(f[1]) * Math.min(90, 14 + Math.abs(f[1]) * 5), 0); label(p, "velocity", x, y - 54, { size: 13 }); }
  const both = p.show.has("vt") && p.show.has("xt"), i = Math.max(0, (p.past?.length ?? 1) - 1), w = both ? p.w * 0.4 : p.w * 0.84, top = p.h * 0.52, h = p.h * 0.36;
  if (p.show.has("vt")) graph(p, p.w * 0.07, top, w, h, p.frames?.map((q) => q[1]) ?? [0, 0], i, "velocity");
  if (p.show.has("xt")) graph(p, both ? p.w * 0.55 : p.w * 0.07, top, w, h, p.frames?.map((q) => q[0]) ?? [0, 0], i, "position");
};

const circle: Draw = (p) => {
  const { s } = p, u = (Math.min(p.w, p.h) * (s.cut ? 0.27 : 0.36)) / s.r, cx = p.w / 2, cy = p.h / 2, f = p.reveal && p.frame ? p.frame : [s.r, 0, 0, s.v, 0], x = cx + f[0] * u, y = cy - f[1] * u;
  disc(p, cx, cy, s.r * u, { stroke: p.c.line, width: 1.5 });
  if (p.reveal && p.past) line(p, p.past.filter((q) => q[4]).map((q) => [cx + q[0] * u, cy - q[1] * u] as Pt), { width: 2.5 });
  if (!f[4]) line(p, [[cx, cy], [x, y]], quiet(p));
  disc(p, cx, cy, 4, { fill: p.c.quiet });
  const F = (s.m * s.v ** 2) / s.r;
  if (p.reveal && p.show.has("forces") && !f[4]) arrow(p, x, y, (-f[0] / s.r) * Math.min(s.r * u * 0.8, 24 + 8 * Math.sqrt(F)), (f[1] / s.r) * Math.min(s.r * u * 0.8, 24 + 8 * Math.sqrt(F)), { label: "pull" });
  if (p.show.has("velocity")) arrow(p, x, y, (f[2] / s.v) * 52, (-f[3] / s.v) * 52, { color: p.c.quiet, width: 2.5, label: "velocity" });
  disc(p, x, y, 10, { fill: p.c.text, stroke: p.c.panel });
  label(p, `radius ${tell(p, "r", formatQuantity(s.r, "m", 3))}`, cx, p.h - 16, { color: p.c.quiet, size: 13 });
};

const track: Draw = (p) => {
  const { s } = p, f = p.reveal && p.frame ? p.frame : [0, s.h, 0, 0], showBars = p.reveal && p.show.has("bars"), w = p.w - (showBars ? 196 : 40), u = Math.min(w / 40, (p.h * 0.68) / 20), x0 = 22, y0 = p.h * 0.88, X = (m: number) => x0 + (m * w) / 40, Y = (m: number) => y0 - m * u;
  line(p, Array.from({ length: 81 }, (_, i) => [X(i / 2), Y(trackY(s, i / 2))] as Pt), { width: 2.5 });
  measure(p, X(0) + 4, Y(0), X(0) + 4, Y(s.h), tell(p, "h", formatQuantity(s.h, "m", 3)));
  measure(p, X(40) - 4, Y(0), X(40) - 4, Y(s.H), "");
  label(p, tell(p, "H", formatQuantity(s.H, "m", 3)), X(40) - 14, Y(s.H / 2), { align: "right", size: 13, color: p.c.quiet });
  const slope = (trackY(s, f[0] + 0.01) - trackY(s, f[0] - 0.01)) * 50 * u / (w / 40), { ctx } = p;
  ctx.save(); ctx.translate(X(f[0]), Y(f[1])); ctx.rotate(-Math.atan(slope));
  rect(p, -14, -20, 28, 13, { fill: p.c.panel, stroke: p.c.text, r: 4 }); disc(p, -7, -4, 4, { stroke: p.c.text }); disc(p, 7, -4, 4, { stroke: p.c.text }); ctx.restore();
  if (showBars) { const g = CONST.g.value; bars(p, p.w - 160, p.h * 0.84, p.h * 0.62, [["height", s.m * g * f[1]], ["motion", 0.5 * s.m * f[2] ** 2], ["heat", s.f * f[3]]], s.m * g * s.h); }
};

const collision: Draw = (p) => {
  const { s } = p, f = p.reveal && p.frame ? p.frame : [-2, 2, s.v1, s.v2], y = p.h * 0.5, u = p.w * 0.085, size = (m: number) => 30 + 9 * Math.sqrt(m), a = size(s.m1), b = size(s.m2);
  line(p, [[0, y], [p.w, y]], { width: 2 });
  // Positions are where the carts' facing edges are, so they touch exactly at the hit.
  const one = (x: number, w: number, m: number, v: number, side: number, key: string) => {
    const cx = p.w / 2 + x * u + (side * w) / 2;
    rect(p, cx - w / 2, y - 12 - w * 0.6, w, w * 0.6, { fill: p.c.panel, stroke: p.c.text, r: 6 });
    disc(p, cx - w * 0.28, y - 6, 6, { stroke: p.c.text }); disc(p, cx + w * 0.28, y - 6, 6, { stroke: p.c.text });
    label(p, tell(p, key, formatQuantity(m, "kg", 2)), cx, y - 12 - w * 0.3, { size: 13 });
    if (p.show.has("velocity") && Math.abs(v) > 0.01) arrow(p, cx, y - 26 - w * 0.6, Math.sign(v) * Math.min(80, 12 + Math.abs(v) * 8), 0, { label: formatQuantity(Math.abs(v), "m/s", 2) });
  };
  one(f[0], a, s.m1, f[2], -1, "m1"); one(f[1], b, s.m2, f[3], 1, "m2");
  if (p.reveal && p.show.has("bars")) {
    const top = Math.abs(s.m1 * s.v1) + Math.abs(s.m2 * s.v2) || 1, k = (p.w * 0.3) / top, x0 = p.w * 0.5;
    line(p, [[x0, p.h * 0.6], [x0, p.h * 0.94]], quiet(p));
    ([["left", s.m1 * f[2]], ["right", s.m2 * f[3]], ["total", s.m1 * f[2] + s.m2 * f[3]]] as const).forEach(([name, v], i) => { const Y = p.h * (0.63 + i * 0.11); if (v) rect(p, x0, Y, v * k, 14, { fill: p.c.text, alpha: i === 2 ? 1 : 0.55, r: 3 }); label(p, name, 14, Y + 7, { align: "left", size: 13, color: p.c.quiet }); });
    label(p, "momentum", 14, p.h * 0.58, { align: "left", size: 13, color: p.c.quiet });
  }
};

/** A drawn coil between two points on a level line. */
export const coil = (p: Paint, x0: number, x1: number, y: number) => line(p, Array.from({ length: 61 }, (_, i) => [x0 + ((x1 - x0) * i) / 60, y + (i > 3 && i < 57 ? Math.sin((i - 3) * 0.93) * 11 : 0)] as Pt), { width: 2 });
const spring: Draw = (p) => {
  const { s } = p, f = p.reveal && p.frame ? p.frame : [s.A, 0, 0], u = (p.w * 0.24) / 0.5, mid = p.w * 0.56, y = p.h * (p.show.has("graph") ? 0.24 : 0.5), x = mid + f[0] * u;
  line(p, [[30, y - 34], [30, y + 24], [p.w - 20, y + 24]], { width: 2 });
  coil(p, 30, x - 24, y);
  rect(p, x - 24, y - 24, 48, 48, { fill: p.c.panel, stroke: p.c.text, r: 6 });
  label(p, tell(p, "m", formatQuantity(s.m, "kg", 2)), x, y, { size: 13 });
  line(p, [[mid, y + 28], [mid, y + 40]], quiet(p)); label(p, "rest", mid, y + 50, { size: 12, color: p.c.quiet });
  if (p.reveal && p.show.has("forces") && Math.abs(f[0]) > 0.002) arrow(p, x, y - 34, -(f[0] / 0.5) * p.w * 0.2, 0, { label: "pull" });
  if (p.reveal && p.show.has("velocity") && Math.abs(f[1]) > 0.02) arrow(p, x + Math.sign(f[1]) * 26, y, (f[1] / (s.A * Math.sqrt(s.ks / s.m))) * 50, 0, { color: p.c.quiet, width: 2 });
  if (p.show.has("graph")) graph(p, p.w * 0.07, p.h * 0.55, p.w * 0.86, p.h * 0.36, p.frames?.map((q) => q[0]) ?? [0, 0], Math.max(0, (p.past?.length ?? 1) - 1), "position", `time (5 s across)`);
};

export const drawMotion: Record<string, Draw> = { push, projectile, cart, circle, track, collision, spring };
