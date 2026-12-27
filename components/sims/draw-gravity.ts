import { formatNumber, formatQuantity } from "@/lib/physics";
import { orbitShape, planet, wellEnergy } from "@/lib/sims/gravity";
import { phys } from "@/lib/sims/types";
import { arrow, disc, label, line, measure, rect, type Draw, type Paint } from "./paint";

const world = (p: Paint, x: number, y: number, r: number, name: string) => {
  disc(p, x, y, r, { fill: p.c.raised, stroke: p.c.quiet, width: 2 });
  if (r > 26 && y < p.h - 16) label(p, name, x, y, { color: p.c.quiet });
};

const climb: Draw = (p) => {
  const { s } = p, { R, M, name } = planet(s), floor = p.h * 0.72, u = (p.h * 0.56) / Math.max(s.h * 1.15, 0.12 * R), cx = p.w / 2, cy = floor + R * u, y = floor - s.h * u;
  const g0 = phys("gravity.field", { M, r: R }), g = phys("gravity.fieldAtAltitude", { M, R, h: s.h });
  world(p, cx, cy, R * u, name);
  if (R * u > p.h * 0.3) label(p, name, p.w * 0.12, p.h - 16, { color: p.c.quiet });
  if (p.reveal && p.show.has("field")) for (let i = 0; i < 9; i++) for (let j = 0; j < 5; j++) {
    const px = p.w * (0.06 + i * 0.11), py = p.h * (0.1 + j * 0.17), dx = cx - px, dy = cy - py, d = Math.hypot(dx, dy);
    if (d < R * u + 14 || Math.hypot(px - cx, py - y) < 40) continue;
    const L = Math.min(30, d - R * u) * (R * u / d);
    arrow(p, px, py, (dx / d) * L, (dy / d) * L, { color: p.c.quiet, width: 1.6, head: 7, alpha: 0.7 });
  }
  if (p.show.has("air") && name === "Earth" && 1e5 * u > 5) {
    const r = (R + 1e5) * u, a = Math.min(1, (p.w * 0.6) / r);
    line(p, Array.from({ length: 41 }, (_, i) => { const t = -Math.PI / 2 + a * (i / 20 - 1); return [cx + r * Math.cos(t), cy + r * Math.sin(t)] as [number, number]; }), { color: p.c.quiet, dash: true, width: 1.5 });
    label(p, "almost all the air is below here (100 km)", 14, floor - 1e5 * u - 12, { color: p.c.quiet, size: 12, align: "left" });
  }
  if (s.h * u > 24) measure(p, cx + p.w * 0.2, floor, cx + p.w * 0.2, y, p.hidden === "h" ? "?" : formatQuantity(s.h, "km", 3));
  if (p.reveal && p.show.has("forces")) {
    arrow(p, cx, y, 0, 64 * (g / g0)); label(p, formatQuantity(g, "N/kg", 3), cx + 12, y + 26, { align: "left" });
    if (s.h) { arrow(p, cx - p.w * 0.24, floor - 66, 0, 64, { color: p.c.quiet, width: 2 }); label(p, `${formatNumber(g0, 3)} at the ground`, cx - p.w * 0.24, floor - 80, { color: p.c.quiet, size: 12 }); }
  }
  rect(p, cx - 11, y - 18, 22, 16, { fill: p.c.panel, stroke: p.c.text, r: 4 });
};

const orbit: Draw = (p) => {
  const { s } = p, { R, name } = planet(s), o = orbitShape(s);
  const far = p.reveal && p.frames ? Math.max(...p.frames.map((f) => Math.hypot(f[0], f[1]))) : o.r, u = (Math.min(p.w, p.h) * 0.43) / Math.min(Math.max(far, o.r * 1.25), o.r * 6);
  const cx = p.w / 2, cy = p.h / 2, X = (m: number) => cx + m * u, Y = (m: number) => cy - m * u;
  const f = p.reveal && p.frame ? p.frame : [0, o.r, s.v, 0];
  if (p.reveal && p.show.has("areas") && o.ends === "orbits" && p.frames) {
    const n = p.frames.length - 1, slices = 12;
    for (let k = 0; k < slices; k += 2) {
      const part = p.frames.slice(Math.round((k * n) / slices), Math.round(((k + 1) * n) / slices) + 1), { ctx } = p;
      ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = p.c.line; ctx.beginPath(); ctx.moveTo(cx, cy);
      part.forEach((q) => ctx.lineTo(X(q[0]), Y(q[1]))); ctx.fill(); ctx.restore();
    }
  }
  world(p, cx, cy, R * u, name);
  // The circle at launch height, to compare with.
  line(p, Array.from({ length: 91 }, (_, i) => { const a = (i / 90) * 2 * Math.PI; return [X(o.r * Math.cos(a)), Y(o.r * Math.sin(a))] as [number, number]; }), { color: p.c.line, width: 1.5 });
  if (p.reveal && p.past) line(p, p.past.map((q) => [X(q[0]), Y(q[1])]), { width: 2.5 });
  const x = X(f[0]), y = Y(f[1]), r = Math.hypot(f[0], f[1]);
  if (p.reveal && p.show.has("forces")) { const L = Math.max(16, 52 * Math.min(1, (o.near / r) ** 2)); arrow(p, x, y, (-f[0] / r) * L, (f[1] / r) * L, { label: "gravity" }); }
  if (p.show.has("velocity") || !p.reveal) { const k = 46 / Math.max(s.v, 1); arrow(p, x, y, f[2] * k, -f[3] * k, { color: p.c.quiet, width: 2.5, label: "velocity" }); }
  disc(p, x, y, 7, { fill: p.c.text, stroke: p.c.panel, width: 2 });
};

const well: Draw = (p) => {
  const { s } = p, { R } = planet(s), x0 = 64, x1 = p.w - 18, y0 = 26, y1 = p.h - 42, far = 8 * R, deep = Math.abs(wellEnergy({ ...s, zero: 0 }, R));
  const X = (r: number) => x0 + ((r - 0.6 * R) / (far - 0.6 * R)) * (x1 - x0);
  // The scale stays the same for both zero levels, so moving the zero moves the axis and not the shape.
  const base = s.zero ? 0 : -deep, Y = (E: number) => y1 - ((E - base) / (deep * 1.45)) * (y1 - y0) * 0.94 - 4;
  line(p, [[x0, y0], [x0, y1]], { color: p.c.quiet, width: 1.5 });
  line(p, [[x0, Y(0)], [x1, Y(0)]], { color: p.c.quiet, width: 1.5 });
  label(p, "0", x0 - 14, Y(0), { color: p.c.quiet, size: 13 });
  label(p, "energy", x0 + 2, y0 - 12, { color: p.c.quiet, size: 13 });
  label(p, "distance from the centre", x1, p.h - 14, { color: p.c.quiet, size: 13, align: "right" });
  rect(p, x0, y0, X(R) - x0, y1 - y0, { fill: p.c.raised, r: 0 });
  label(p, "inside", (x0 + X(R)) / 2, p.h - 14, { color: p.c.quiet, size: 13 });
  const f = p.reveal && p.frame ? p.frame : [R + s.h, s.v], r = Math.min(f[0], far);
  if (p.reveal) {
    line(p, Array.from({ length: 90 }, (_, i) => { const q = R * (far / R) ** (i / 89); return [X(q), Y(wellEnergy(s, q))] as [number, number]; }), { width: 2.5 });
    label(p, "potential energy", X(far * 0.7), Y(wellEnergy(s, far * 0.7)) + 16, { size: 13 });
    const E = wellEnergy(s, R + s.h) + 0.5 * s.m * s.v ** 2;
    if (p.show.has("total") && Y(E) > y0 - 10) { line(p, [[X(R), Y(E)], [x1, Y(E)]], { color: p.c.quiet, dash: true, width: 2 }); label(p, "total energy", x1, Y(E) + 13, { color: p.c.quiet, size: 13, align: "right" }); }
    const gap = Y(wellEnergy(s, r)) - Y(E);
    if (p.show.has("bars") && gap > 4) { arrow(p, X(r), Y(wellEnergy(s, r)), 0, -gap, { width: 3 }); if (gap > 30) label(p, "kinetic", X(r) + 10, Y(E) + gap / 2, { size: 13, align: "left" }); }
    disc(p, X(r), Y(wellEnergy(s, r)), 8, { fill: p.c.text, stroke: p.c.panel, width: 2 });
  } else { line(p, [[X(R + s.h), y0], [X(R + s.h), y1]], { color: p.c.quiet, dash: true, width: 1.5 }); label(p, "object starts here", X(R + s.h) + 8, y0 + 10, { align: "left", size: 13 }); }
};

export const drawGravity: Record<string, Draw> = { climb, orbit, "energy-well": well };
