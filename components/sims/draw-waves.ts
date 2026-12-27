import { formatNumber, formatQuantity } from "@/lib/physics";
import { bend, image, SOUND } from "@/lib/sims/waves";
import { decays, levelEnergy, solveCircuit, turning } from "@/lib/sims/circuits";
import { phys } from "@/lib/sims/types";
import { graph } from "./draw-motion";
import { arrow, charge, disc, label, line, measure, plate, rect, type Draw, type Paint } from "./paint";

type Pt = [number, number];
const quiet = (p: Paint) => ({ color: p.c.quiet, width: 1.5 });
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

const wave: Draw = (p) => {
  const { s } = p, t = p.reveal ? (p.frame?.[0] ?? 0) : 0, u = p.w / 12, y0 = p.h * 0.46, up = (p.h * 0.3) / 0.2, lam = s.v / s.f, y = (x: number) => y0 - s.A * up * Math.sin(2 * Math.PI * (x / lam - s.f * t));
  line(p, [[0, y0], [p.w, y0]], { color: p.c.line, width: 1.5 });
  line(p, range(241).map((i) => [i * (p.w / 240), y((i * 12) / 240)] as Pt), { width: 3 });
  if (p.show.has("marker")) { const x = 6; line(p, [[x * u, y0 - s.A * up], [x * u, y0 + s.A * up]], { color: p.c.quiet, dash: true, width: 1.5 }); disc(p, x * u, y(x), 8, { fill: p.c.text, stroke: p.c.panel }); }
  if (p.reveal && p.show.has("lambda")) { const a = Math.max(0.3, 6 - lam / 2); if (lam < 11.4) measure(p, a * u, p.h * 0.86, (a + lam) * u, p.h * 0.86, `wavelength ${formatQuantity(lam, "m", 3)}`); else label(p, `wavelength ${formatQuantity(lam, "m", 3)}, longer than the picture`, p.w / 2, p.h * 0.88, { color: p.c.quiet, size: 13 }); }
  arrow(p, p.w - 100, 22, 60, 0, { color: p.c.quiet, width: 2 }); label(p, "wave moves", p.w - 110, 22, { color: p.c.quiet, size: 13, align: "right" });
};

const standing: Draw = (p) => {
  const { s } = p, x0 = p.w * 0.08, w = (p.w * 0.84 * s.L) / 2 + p.w * 0.0, W = Math.max(w, 90), cy = p.h * 0.46, amp = p.h * 0.24, now = p.reveal ? (p.frame?.[0] ?? 1) : 0, shape = (k: number) => range(121).map((i) => [x0 + (W * i) / 120, cy - k * amp * Math.sin((s.n * Math.PI * i) / 120)] as Pt);
  if (p.reveal) for (const k of [1, -1]) line(p, shape(k), { color: p.c.line, width: 1.5 });
  line(p, shape(now), { width: 3 });
  for (const x of [x0, x0 + W]) rect(p, x - 4, cy - 16, 8, 32, { fill: p.c.quiet, r: 2 });
  if (p.reveal && p.show.has("nodes")) for (const i of range(s.n + 1)) disc(p, x0 + (W * i) / s.n, cy, 5, { fill: p.c.panel, stroke: p.c.text });
  measure(p, x0, p.h * 0.84, x0 + W, p.h * 0.84, p.hidden === "L" ? "?" : formatQuantity(s.L, "m", 3));
};

const slits: Draw = (p) => {
  const { s } = p, dx = phys("waves.doubleSlitSpacing", s), half = 0.02, X = (m: number) => p.w / 2 + (m / half) * (p.w * 0.46), a = s.d / 4;
  // Two-slit bands inside the wider pattern of one slit.
  const I = (x: number) => { const b = (Math.PI * a * x) / (s.lambda * s.L); return Math.cos((Math.PI * x) / dx) ** 2 * (Math.abs(b) < 1e-6 ? 1 : (Math.sin(b) / b) ** 2); };
  const cx = p.w / 2, top = 20;
  disc(p, cx, top, 5, { fill: p.c.text }); label(p, "light", cx + 12, top, { align: "left", size: 13, color: p.c.quiet });
  line(p, [[cx - 80, top + 34], [cx - 12, top + 34]], { width: 4 }); line(p, [[cx - 6, top + 34], [cx + 6, top + 34]], { width: 4 }); line(p, [[cx + 12, top + 34], [cx + 80, top + 34]], { width: 4 });
  for (const sx of [-9, 9]) line(p, [[cx + sx, top + 36], [cx + sx * 9, p.h * 0.36]], { color: p.c.line, width: 1.5 });
  const y = p.h * 0.4, h = p.h * 0.2;
  rect(p, X(-half), y, X(half) - X(-half), h, { stroke: p.c.line, r: 4 });
  if (!p.reveal) return label(p, "What will the screen show?", cx, y + h / 2, { color: p.c.quiet });
  const n = 400;
  for (const i of range(n)) { const m = -half + (2 * half * (i + 0.5)) / n; rect(p, X(m), y + 1, (X(half) - X(-half)) / n + 0.6, h - 2, { fill: p.c.text, alpha: I(m), r: 0 }); }
  if (p.show.has("graph")) line(p, range(n).map((i) => { const m = -half + (2 * half * i) / n; return [X(m), p.h * 0.88 - I(m) * p.h * 0.2] as Pt; }), { width: 2 });
  if (p.show.has("spacing") && dx < half) measure(p, X(0), p.h * 0.93, X(dx), p.h * 0.93, "");
  if (p.show.has("spacing") && dx < half) label(p, formatQuantity(dx, "mm", 3), X(dx) + 10, p.h * 0.93, { align: "left", size: 13, color: p.c.quiet });
};

const refraction: Draw = (p) => {
  const { s } = p, f = s.up ? -1 : 1, cx = p.w / 2, cy = p.h / 2, L = Math.min(p.w, p.h) * 0.46, b = bend(s), dir = (a: number, down: boolean, right: boolean): Pt => [Math.sin(a) * L * (right ? 1 : -1), Math.cos(a) * L * (down ? 1 : -1) * f];
  // The more a material slows light, the more solid it looks.
  for (const [n, top] of [[s.n1, !s.up], [s.n2, !!s.up]] as const) rect(p, 0, top ? 0 : cy, p.w, p.h / 2, { fill: p.c.raised, alpha: Math.min(1, (n - 1) * 1.5), r: 0 });
  line(p, [[0, cy], [p.w, cy]], { width: 2 });
  line(p, [[cx, cy - L], [cx, cy + L]], { color: p.c.quiet, dash: true, width: 1.5 });
  const i = dir(s.angle, false, false); arrow(p, cx + i[0], cy + i[1], -i[0], -i[1]);
  label(p, `index ${p.hidden === "n1" ? "?" : formatNumber(s.n1, 3)}`, 14, cy - 18 * f, { align: "left", color: p.c.quiet, size: 13 });
  label(p, `index ${p.hidden === "n2" ? "?" : formatNumber(s.n2, 3)}`, 14, cy + 18 * f, { align: "left", color: p.c.quiet, size: 13 });
  const deg = (a: number) => formatQuantity(a, "deg", 3);
  if (p.show.has("angles")) label(p, deg(s.angle), cx - 12 - (s.angle < 0.5 ? Math.sin(s.angle) * L * 0.75 : 0), cy - L * 0.75 * f, { align: "right", size: 13 });
  if (!p.reveal) return;
  const r = dir(s.angle, false, true);
  if (p.show.has("reflected") || b === null) arrow(p, cx, cy, r[0], r[1], b === null ? {} : { color: p.c.quiet, width: 1.5 });
  if (b !== null) { const o = dir(b, true, true); arrow(p, cx, cy, o[0], o[1]); if (p.show.has("angles")) label(p, deg(b), cx - 12, cy + L * 0.75 * f, { align: "right", size: 13 }); }
};

const lens: Draw = (p) => {
  const { s } = p, im = image(s), mirror = s.kind === 1, cx = p.w * (mirror ? 0.72 : 0.5), cy = p.h / 2, side = mirror ? -1 : 1, wide = Math.max(s.do, Math.abs(s.f) * 2, Number.isFinite(im.di) && p.reveal ? Math.min(Math.abs(im.di), s.do * 3) : 0) * 1.12, u = (p.w * (mirror ? 0.68 : 0.47)) / wide, hy = (p.h * 0.2) / 0.1 * (s.ho > 0.05 ? 1 : 1.6), X = (m: number) => cx + m * u, Y = (m: number) => cy - m * hy;
  line(p, [[0, cy], [p.w, cy]], { color: p.c.line, width: 1.5 });
  const H = p.h * 0.42, bulge = s.f === 0 ? 0 : 14 * Math.sign(s.f);
  const curve = (k: number) => range(21).map((i) => { const t = i / 10 - 1; return [cx + k * (1 - t * t) - (bulge < 0 ? Math.sign(k) * -10 : 0), cy + t * H] as Pt; });
  if (mirror) line(p, range(21).map((i) => { const t = i / 10 - 1; return [cx - bulge * t * t, cy + t * H] as Pt; }), { width: 3 }); else { line(p, curve(bulge), { width: 2 }); line(p, curve(-bulge), { width: 2 }); }
  if (p.show.has("focus") && s.f) for (const k of mirror ? [-1] : [-1, 1]) { const x = X(k * (mirror ? s.f : Math.abs(s.f))); disc(p, x, cy, 4, { fill: p.c.quiet }); label(p, "F", x, cy + 16, { color: p.c.quiet, size: 13 }); }
  arrow(p, X(-s.do), cy, 0, Y(s.ho) - cy, { width: 3.5, label: "object" });
  if (!p.reveal || !s.f) return;
  const end = X(-s.do), top = Y(s.ho), out = side > 0 ? p.w : 0;
  if (p.show.has("rays")) {
    // Every ray goes from the tip of the object, meets the lens, and heads for (or away from) the image tip.
    for (const h of [s.ho, 0, -s.ho * 0.6]) {
      const y = Y(h); line(p, [[end, top], [cx, y]], { color: p.c.quiet, width: 1.8 });
      const g = Number.isFinite(im.di) ? (Y(im.M * s.ho) - y) / (side * im.di * u) : (cy - top) / (cx - end) / 1 * side * side;
      line(p, [[cx, y], [out, y + g * (out - cx)]], { color: p.c.quiet, width: 1.8 });
      if (im.di < 0) line(p, [[cx, y], [X(side * im.di), Y(im.M * s.ho)]], { color: p.c.quiet, width: 1.2, dash: true });
    }
  }
  if (Number.isFinite(im.di)) arrow(p, X(side * im.di), cy, 0, Y(im.M * s.ho) - cy, { width: 3.5, label: im.di > 0 ? "real image" : "virtual image" });
};

const doppler: Draw = (p) => {
  const { s } = p, t = p.reveal ? (p.frame?.[0] ?? 0) : 0, k = p.w * 0.5, x = (q: number) => p.w * 0.28 + q * k * (s.vs / SOUND), cy = p.h * 0.5;
  if (p.reveal) for (const i of range(11)) { const born = i / 10; if (born < t) disc(p, x(born), cy, (t - born) * k, { stroke: p.c.quiet, width: 1.8 }); }
  disc(p, x(t), cy, 9, { fill: p.c.text, stroke: p.c.panel });
  if (s.vs) arrow(p, x(t) + 12, cy, 14 + s.vs / 10, 0, { width: 2.5 });
  if (p.show.has("listeners")) { label(p, "listener behind", 12, p.h - 16, { align: "left", size: 13, color: p.c.quiet }); label(p, "listener ahead", p.w - 12, p.h - 16, { align: "right", size: 13, color: p.c.quiet }); disc(p, 20, cy, 7, { stroke: p.c.text }); disc(p, p.w - 20, cy, 7, { stroke: p.c.text }); }
};

const lamp = (p: Paint, x: number, y: number, name: string, power: number) => {
  if (p.reveal) disc(p, x, y, 22 + Math.min(16, Math.sqrt(power) * 4), { fill: p.c.text, alpha: Math.min(0.55, Math.sqrt(power) * 0.12) });
  disc(p, x, y, 18, { fill: p.c.panel, stroke: p.c.text }); const a = 12.7;
  line(p, [[x - a, y - a], [x + a, y + a]], { width: 1.5 }); line(p, [[x - a, y + a], [x + a, y - a]], { width: 1.5 });
  label(p, name, x, y - 32, { size: 13 });
};
const cell = (p: Paint, x: number, y: number, text: string) => { rect(p, x - 8, y - 14, 16, 28, { fill: p.c.panel, r: 0 }); line(p, [[x - 14, y - 7], [x + 14, y - 7]], { width: 2.5 }); line(p, [[x - 7, y + 7], [x + 7, y + 7]], { width: 4 }); label(p, "+", x + 22, y - 9, { size: 15 }); label(p, "−", x + 22, y + 9, { size: 15 }); label(p, text, x - 20, y, { align: "right", size: 13 }); };
/** Dots moving round a closed path at a speed set by the current. */
function flow(p: Paint, path: Pt[], shift: number) {
  const seg = path.slice(1).map((q, i) => Math.hypot(q[0] - path[i][0], q[1] - path[i][1])), total = seg.reduce((a, b) => a + b, 0), gap = 26;
  for (let d = ((shift % gap) + gap) % gap; d < total; d += gap) { let r = d, i = 0; while (r > seg[i]) r -= seg[i++]; const f = r / seg[i]; disc(p, path[i][0] + (path[i + 1][0] - path[i][0]) * f, path[i][1] + (path[i + 1][1] - path[i][1]) * f, 3.2, { fill: p.c.text }); }
}
const circuit: Draw = (p) => {
  const { s } = p, c = solveCircuit(s), x0 = p.w * 0.2, x1 = p.w * 0.84, y0 = p.h * 0.2, y1 = p.h * 0.84, xm = (x0 + x1) / 2 + 10, t = (p.frame?.[0] ?? 0) * 60, mid = (y0 + y1) / 2, q = (v: number, unit: string) => formatQuantity(v, unit, 3);
  const loop: Pt[] = s.kind ? [[x0, mid], [x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, mid]] : [[x0, mid], [x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, mid]], w = { color: p.c.quiet, width: 2.5 };
  line(p, loop, w);
  if (s.kind) line(p, [[xm, y0], [xm, y1]], w);
  const go = p.reveal && p.show.has("flow"), pace = (I: number) => t * 0.55 * Math.min(4, Math.sqrt(I) * 1.2);
  if (go && !s.kind) flow(p, loop, pace(c.I));
  if (go && s.kind) { flow(p, [[xm, y1], [x0, y1], [x0, y0], [xm, y0]], pace(c.I)); flow(p, [[xm, y0], [xm, y1]], pace(c.I1)); flow(p, [[xm, y0], [x1, y0], [x1, y1], [xm, y1]], pace(c.I2)); }
  cell(p, x0, mid, p.hidden === "V" ? "?" : q(s.V, "V"));
  const r = (k: "R1" | "R2") => (p.hidden === k ? "?" : q(s[k], "ohm")), meters = p.reveal && p.show.has("meters");
  if (s.kind) { lamp(p, xm, mid, "", c.I1 ** 2 * s.R1); lamp(p, x1, mid, "", c.I2 ** 2 * s.R2); label(p, `A ${r("R1")}`, xm - 26, mid - 30, { align: "right", size: 13 }); label(p, `B ${r("R2")}`, x1 - 26, mid - 30, { align: "right", size: 13 }); if (meters) { label(p, q(c.I1, "A"), xm + 12, y1 - 18, { align: "left", size: 13 }); label(p, q(c.I2, "A"), x1 + 8, y1 - 18, { align: "left", size: 13 }); } }
  else { lamp(p, xm, y0, `A ${r("R1")}`, c.I1 ** 2 * s.R1); lamp(p, x1, mid, "", c.I2 ** 2 * s.R2); label(p, `B ${r("R2")}`, x1 - 28, mid, { align: "right", size: 13 }); if (meters) { label(p, q(c.V1, "V"), xm, y0 + 34, { size: 13, color: p.c.quiet }); label(p, q(c.V2, "V"), x1 - 28, mid + 18, { align: "right", size: 13, color: p.c.quiet }); } }
  if (meters) label(p, q(c.I, "A"), x0 + 50, y1 + 16, { size: 13 });
};

const rc: Draw = (p) => {
  const { s } = p, i = Math.max(0, (p.past?.length ?? 1) - 1), tau = s.R * s.C, x = p.w * 0.1, w = p.w * 0.84, y = p.h * 0.42, h = p.h * 0.44, V = p.reveal ? (p.frame?.[1] ?? 0) : 0;
  const cy = p.h * 0.17, left = p.w * 0.2, right = p.w * 0.8;
  line(p, [[left, cy - 26], [right, cy - 26], [right, cy + 26], [left, cy + 26], [left, cy - 26]], { color: p.c.quiet, width: 2 });
  cell(p, left, cy, p.hidden === "V" ? "?" : formatQuantity(s.V, "V", 3));
  rect(p, p.w * 0.42, cy - 35, p.w * 0.16, 18, { fill: p.c.panel, stroke: p.c.text, r: 3 }); label(p, p.hidden === "R" ? "?" : formatQuantity(s.R, "kohm", 3), p.w / 2, cy - 6, { size: 13 });
  rect(p, right - 14, cy - 6, 28, 12, { fill: p.c.panel, r: 0 }); for (const d of [-6, 6]) line(p, [[right - 15, cy + d], [right + 15, cy + d]], { width: 3 });
  label(p, p.hidden === "C" ? "?" : formatQuantity(s.C, "uF", 3), right - 24, cy, { align: "right", size: 13 });
  graph(p, x, y, w, h, p.frames?.map((q) => q[1]) ?? [0, 0], i, "capacitor voltage", "time (10 s across)");
  if (p.reveal && p.show.has("tau") && tau < 10) { const X = x + (w * tau) / 10; line(p, [[X, y], [X, y + h]], { color: p.c.quiet, dash: true, width: 1.5 }); label(p, `time constant ${formatQuantity(tau, "s", 3)}`, X + 8, y + h - 14, { align: "left", size: 12, color: p.c.quiet }); }
  if (V) label(p, formatQuantity(V, "V", 3), x + (w * i) / Math.max(1, (p.frames?.length ?? 2) - 1), y + 8, { size: 13 });
};

const magnetPath: Draw = (p) => {
  const { s } = p, t = turning(s), f = p.reveal && p.frame ? p.frame : [0, 0, 1, 0], R = Math.min(p.w, p.h) * 0.3, turn = Math.sign(t.q * s.B), cx = p.w / 2, cy = s.B ? p.h / 2 - turn * R : p.h / 2, k = s.B ? R : p.w * 0.8, X = (m: number) => cx + m * k, Y = (m: number) => cy - m * k;
  if (s.B) for (const i of range(9)) for (const j of range(5)) { const x = p.w * (0.07 + i * 0.1075), y = p.h * (0.12 + j * 0.19); if (s.B > 0) { disc(p, x, y, 5, { stroke: p.c.line, width: 1.5 }); disc(p, x, y, 1.6, { fill: p.c.quiet }); } else { line(p, [[x - 4, y - 4], [x + 4, y + 4]], { color: p.c.quiet, width: 1.4 }); line(p, [[x - 4, y + 4], [x + 4, y - 4]], { color: p.c.quiet, width: 1.4 }); } }
  if (p.reveal && p.past) line(p, p.past.map((q) => [X(q[0]), Y(q[1])] as Pt), { width: 2.5 });
  const x = X(f[0]), y = Y(f[1]);
  if (p.reveal && p.show.has("forces") && s.B) arrow(p, x, y, turn * f[3] * 48, turn * f[2] * 48, { label: "force" });
  if (p.show.has("velocity")) arrow(p, x, y, f[2] * 52, -f[3] * 52, { color: p.c.quiet, width: 2.5, label: "velocity" });
  charge(p, x, y, t.q, 12);
  label(p, s.B ? `field ${s.B > 0 ? "out of" : "into"} the page` : "no field", 12, 16, { align: "left", size: 13, color: p.c.quiet });
  if (p.reveal && s.B) measure(p, p.w - 20 - R, p.h - 24, p.w - 20, p.h - 24, formatQuantity(t.r, "cm", 3));
};

const rod: Draw = (p) => {
  const { s } = p, x0 = p.w * 0.16, x1 = p.w * 0.92, cy = p.h / 2, H = (p.h * 0.62 * (0.35 + 0.65 * s.L)), top = cy - H / 2, bot = cy + H / 2, t = p.reveal ? (p.frame?.[0] ?? 0) : 0, from = s.v >= 0 ? 0.35 : 0.8, x = x0 + (x1 - x0) * (from + (s.v / 5) * 0.55 * t), I = (s.B * s.L * Math.abs(s.v)) / s.R;
  if (s.B) for (const i of range(9)) for (const j of range(5)) { const a = p.w * (0.07 + i * 0.1075), b = p.h * (0.12 + j * 0.19); line(p, [[a - 4, b - 4], [a + 4, b + 4]], { color: p.c.quiet, width: 1.4, alpha: 0.7 }); line(p, [[a - 4, b + 4], [a + 4, b - 4]], { color: p.c.quiet, width: 1.4, alpha: 0.7 }); }
  line(p, [[x1, top], [x0, top], [x0, bot], [x1, bot]], { width: 2.5 });
  rect(p, x0 - 8, cy - 22, 16, 44, { fill: p.c.panel, stroke: p.c.text, r: 3 }); label(p, p.hidden === "R" ? "?" : formatQuantity(s.R, "ohm", 3), x0 - 14, cy, { align: "right", size: 13 });
  line(p, [[x, top - 6], [x, bot + 6]], { width: 7 });
  if (p.reveal && p.show.has("flow") && I) { const round: Pt[] = [[x, bot], [x, top], [x0, top], [x0, bot], [x, bot]]; flow(p, s.v > 0 ? round : [...round].reverse(), t * 180 * Math.min(3, Math.sqrt(I) * 2)); }
  if (s.v) arrow(p, x + Math.sign(s.v) * 8, cy + H * 0.18, Math.sign(s.v) * (18 + Math.abs(s.v) * 9), 0, { color: p.c.quiet, width: 2.5, label: "velocity" });
  if (p.reveal && p.show.has("forces") && I) arrow(p, x - Math.sign(s.v) * 8, cy - H * 0.18, -Math.sign(s.v) * Math.min(70, 20 + 60 * Math.sqrt(s.B * I * s.L)), 0, { label: "force" });
};

const photoelectric: Draw = (p) => {
  const { s } = p, E = phys("modern.photonEnergyFromWavelength", s), out = E - s.W, t = p.reveal ? (p.frame?.[0] ?? 0) : 0, x0 = p.w * 0.12, y = p.h * 0.72, n = Math.max(1, Math.round((s.P / 0.1) * 10)), hit = 0.45;
  plate(p, x0, y, p.w * 0.76, 18, 0); label(p, "metal", p.w / 2, y + 36, { color: p.c.quiet, size: 13 });
  const speed = out > 0 ? 0.35 + Math.min(1, Math.sqrt(out / 8e-19)) * 0.9 : 0;
  for (const i of range(n)) {
    const phase = (t * 0.7 + i * 0.618) % 1.6, tx = x0 + p.w * 0.08 + ((i * 0.37) % 1) * p.w * 0.5, dx = -p.w * 0.13, dy = -p.h * 0.6;
    if (p.show.has("photons") && phase < hit && p.reveal) { const f = 1 - phase / hit, lam = 5 + (s.lambda / 7e-7) * 9; line(p, range(25).map((k) => { const d = (k - 12) * 1.6, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, w = 5 * Math.sin((d / lam) * 2 * Math.PI); return [tx + dx * f + ux * d - uy * w, y + dy * f + uy * d + ux * w] as Pt; }), { color: p.c.quiet, width: 2 }); }
    if (p.reveal && out > 0 && phase > hit) { const d = (phase - hit) * speed * p.h; if (d < p.h * 0.66) charge(p, tx + d * 0.55, y - 8 - d, -1, 7); }
  }
  label(p, `light: ${formatQuantity(s.lambda, "nm", 3)}`, 14, 18, { align: "left", size: 13, color: p.c.quiet });
  if (p.reveal) label(p, out > 0 ? "electrons escape" : "no electrons escape", p.w - 14, 18, { align: "right", size: 13 });
};

const decay: Draw = (p) => {
  const { s } = p, t = p.reveal ? (p.frame?.[0] ?? 0) : 0, when = decays(s), cols = 20, u = Math.min((p.w * 0.42) / cols, (p.h * 0.8) / 20), x0 = 20, y0 = (p.h - u * Math.ceil(s.N0 / cols)) / 2;
  when.forEach((d, i) => { const x = x0 + (i % cols) * u + u / 2, y = y0 + Math.floor(i / cols) * u + u / 2; if (d > t) disc(p, x, y, u * 0.34, { fill: p.c.text }); else disc(p, x, y, u * 0.28, { stroke: p.c.line, width: 1.5 }); });
  const gx = p.w * 0.55, gw = p.w * 0.4, gy = p.h * 0.16, gh = p.h * 0.66;
  graph(p, gx, gy, gw, gh, p.frames?.map((f) => when.filter((d) => d > f[0]).length) ?? [0, 0], Math.max(0, (p.past?.length ?? 1) - 1), "nuclei left", "time (60 s across)");
  if (p.reveal && p.show.has("curve")) line(p, range(61).map((i) => [gx + (gw * i) / 60, gy + gh - gh * 0.5 ** (i / s.Th)] as Pt), { color: p.c.quiet, dash: true, width: 1.5 });
};

const levels: Draw = (p) => {
  const { s } = p, y = (n: number) => p.h * 0.9 + (levelEnergy(n) - levelEnergy(1)) / -levelEnergy(1) * -p.h * 0.76, x0 = p.w * 0.16, x1 = p.w * 0.84;
  for (const n of range(8)) { const k = n + 1; line(p, [[x0, y(k)], [x1, y(k)]], { color: k === s.n1 || k === s.n2 ? p.c.text : p.c.quiet, width: k === s.n1 || k === s.n2 ? 2.5 : 1.5 }); if (k <= 3 || k === s.n1 || k === s.n2) { label(p, `n = ${k}`, x0 - 10, y(k) - (k > 3 ? (k - 3) * 4 : 0), { align: "right", size: 13 }); if (p.show.has("labels") && k <= 3) label(p, formatQuantity(levelEnergy(k), "eV", 3), x1 + 8, y(k), { align: "left", size: 12, color: p.c.quiet }); } }
  line(p, [[x0, y(1e6)], [x1, y(1e6)]], { color: p.c.quiet, dash: true, width: 1.5 }); label(p, "free", x1 + 8, y(1e6) - 4, { align: "left", size: 12, color: p.c.quiet });
  charge(p, p.w / 2, y(s.n2), -1, 9);
  if (p.reveal && s.n1 !== s.n2) { arrow(p, p.w / 2, y(s.n2) + (s.n2 > s.n1 ? 11 : -11), 0, y(s.n1) - y(s.n2) - (s.n2 > s.n1 ? 11 : -11)); const E = Math.abs(levelEnergy(s.n2) - levelEnergy(s.n1)); label(p, `photon ${formatQuantity(E, "eV", 3)}`, p.w / 2 + 18, (y(s.n1) + y(s.n2)) / 2, { align: "left" }); }
};

export const drawWaves: Record<string, Draw> = { wave, standing, slits, refraction, lens, doppler, circuit, rc, "magnet-path": magnetPath, rod, photoelectric, decay, levels };
