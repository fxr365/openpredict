// Shared canvas drawing. Colours mean physics only: red +, blue −, dashed amber prediction, text colour for results.
import type { SI, Template } from "@/lib/sims";

export type Paint = {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  s: SI;
  t: Template;
  show: Set<string>;
  /** False until the learner has committed: results stay hidden. */
  reveal: boolean;
  frame?: number[];
  past?: number[][];
  frames?: number[][];
  hidden?: string;
  /** Values the learner is still working out, as they would be printed. No label may show one. */
  secret?: string[];
  sketch?: { arrows?: number[]; path?: number[] };
  c: { text: string; quiet: string; line: string; panel: string; raised: string; pos: string; neg: string; pred: string };
  /** Metres to pixels, for templates drawn in real space. */
  X: (m: number) => number;
  Y: (m: number) => number;
  u: number;
};
export type Draw = (p: Paint) => void;

type LineOpts = { color?: string; dash?: boolean; width?: number; label?: string; alpha?: number; head?: number };

export function line(p: Paint, pts: [number, number][], o: LineOpts = {}) {
  const { ctx } = p;
  if (pts.length < 2) return;
  ctx.save();
  ctx.globalAlpha = o.alpha ?? 1;
  ctx.strokeStyle = o.color ?? p.c.text;
  ctx.lineWidth = o.width ?? 2;
  ctx.lineCap = ctx.lineJoin = "round";
  if (o.dash) ctx.setLineDash([7, 6]);
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
  ctx.restore();
}

export function arrow(p: Paint, x: number, y: number, dx: number, dy: number, o: LineOpts = {}) {
  const L = Math.hypot(dx, dy);
  if (L < 1.5) return;
  const { ctx } = p, head = Math.min(o.head ?? 11, L * 0.6), ux = dx / L, uy = dy / L;
  line(p, [[x, y], [x + dx - ux * head * 0.7, y + dy - uy * head * 0.7]], { width: 3, ...o });
  ctx.save();
  ctx.globalAlpha = o.alpha ?? 1;
  ctx.fillStyle = o.color ?? p.c.text;
  ctx.beginPath();
  ctx.moveTo(x + dx, y + dy);
  ctx.lineTo(x + dx - ux * head - uy * head * 0.5, y + dy - uy * head + ux * head * 0.5);
  ctx.lineTo(x + dx - ux * head + uy * head * 0.5, y + dy - uy * head - ux * head * 0.5);
  ctx.fill();
  ctx.restore();
  if (o.label) label(p, o.label, x + dx + ux * 12, y + dy + uy * 14, { color: o.color, align: Math.abs(ux) < 0.4 ? "center" : ux > 0 ? "left" : "right" });
}

export function label(p: Paint, text: string, x: number, y: number, o: { color?: string; align?: CanvasTextAlign; size?: number; bold?: boolean } = {}) {
  for (const v of p.secret ?? []) { const i = text.indexOf(v); if (i >= 0 && !/[\d.]/.test(text[i - 1] ?? "")) text = `${text.slice(0, i)}?${text.slice(i + v.length)}`; }
  const { ctx } = p;
  ctx.save();
  ctx.font = `${o.bold ? 600 : 500} ${o.size ?? 14}px Figtree, system-ui, sans-serif`;
  ctx.textAlign = o.align ?? "center";
  ctx.textBaseline = "middle";
  let w = ctx.measureText(text).width;
  // A long caption gets smaller on a narrow screen, so neither end is cut off.
  if (w > p.w - 12) { ctx.font = ctx.font.replace(/[\d.]+px/, (s) => `${(parseFloat(s) * (p.w - 12)) / w}px`); w = p.w - 12; }
  const left = ctx.textAlign === "left" ? 0 : ctx.textAlign === "right" ? w : w / 2;
  const cx = Math.min(p.w - w - 6 + left, Math.max(6 + left, x)), cy = Math.min(p.h - 10, Math.max(10, y));
  ctx.lineWidth = 4;
  ctx.lineJoin = "round";
  ctx.strokeStyle = p.c.panel;
  ctx.strokeText(text, cx, cy);
  ctx.fillStyle = o.color ?? p.c.text;
  ctx.fillText(text, cx, cy);
  ctx.restore();
}

export function disc(p: Paint, x: number, y: number, r: number, o: { fill?: string; stroke?: string; width?: number; alpha?: number } = {}) {
  const { ctx } = p;
  ctx.save();
  ctx.globalAlpha = o.alpha ?? 1;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, 7);
  if (o.fill) { ctx.fillStyle = o.fill; ctx.fill(); }
  if (o.stroke) { ctx.strokeStyle = o.stroke; ctx.lineWidth = o.width ?? 2; ctx.stroke(); }
  ctx.restore();
}

/** A charge: colour and sign together, so colour is never the only cue. */
export function charge(p: Paint, x: number, y: number, q: number, r = 17, text?: string) {
  const color = q > 0 ? p.c.pos : q < 0 ? p.c.neg : p.c.quiet;
  disc(p, x, y, r, { fill: p.c.panel, stroke: color, width: 3 });
  const { ctx } = p, a = r * 0.45;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, r * 0.17);
  ctx.lineCap = "round";
  ctx.beginPath();
  if (q !== 0) { ctx.moveTo(x - a, y); ctx.lineTo(x + a, y); }
  if (q > 0) { ctx.moveTo(x, y - a); ctx.lineTo(x, y + a); }
  ctx.stroke();
  ctx.restore();
  if (text) label(p, text, x, y - r - 14);
}

export function rect(p: Paint, x: number, y: number, w: number, h: number, o: { fill?: string; stroke?: string; r?: number; width?: number; alpha?: number } = {}) {
  const { ctx } = p;
  ctx.save();
  ctx.globalAlpha = o.alpha ?? 1;
  ctx.beginPath();
  ctx.roundRect(Math.min(x, x + w), Math.min(y, y + h), Math.abs(w), Math.abs(h), o.r ?? 4);
  if (o.fill) { ctx.fillStyle = o.fill; ctx.fill(); }
  if (o.stroke) { ctx.strokeStyle = o.stroke; ctx.lineWidth = o.width ?? 2; ctx.stroke(); }
  ctx.restore();
}

/** A charged plate with its signs. */
export function plate(p: Paint, x: number, y: number, w: number, h: number, sign: number) {
  const color = sign > 0 ? p.c.pos : sign < 0 ? p.c.neg : p.c.quiet;
  rect(p, x, y, w, h, { fill: color, alpha: 0.22, r: 3 });
  rect(p, x, y, w, h, { stroke: color, r: 3 });
  const n = Math.max(3, Math.floor(Math.max(w, h) / 34));
  for (let i = 0; i < n; i++) {
    const cx = w > h ? x + ((i + 0.5) / n) * w : x + w / 2, cy = w > h ? y + h / 2 : y + ((i + 0.5) / n) * h;
    if (sign) line(p, [[cx - 4, cy], [cx + 4, cy]], { color, width: 2 });
    if (sign > 0) line(p, [[cx, cy - 4], [cx, cy + 4]], { color, width: 2 });
  }
}

export function measure(p: Paint, x0: number, y0: number, x1: number, y1: number, text: string) {
  line(p, [[x0, y0], [x1, y1]], { color: p.c.quiet, width: 1.5 });
  const v = Math.abs(x1 - x0) < Math.abs(y1 - y0);
  for (const [x, y] of [[x0, y0], [x1, y1]]) line(p, v ? [[x - 5, y], [x + 5, y]] : [[x, y - 5], [x, y + 5]], { color: p.c.quiet, width: 1.5 });
  label(p, text, (x0 + x1) / 2 + (v ? 12 : 0), (y0 + y1) / 2 + (v ? 0 : 14), { color: p.c.quiet, align: v ? "left" : "center", size: 13 });
}

/** Square-root scaling keeps small and large arrows both readable. */
export const arrowLength = (v: number, ref: number, max: number) => Math.min(max, max * Math.sqrt(Math.abs(v) / ref));
/** A smooth line through handles at even spacing. */
export function smooth(pts: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]];
    for (let k = 0; k < 10; k++) {
      const t = k / 10, f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts.at(-1)!);
  return out;
}
