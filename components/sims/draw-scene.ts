import { acceleration, electricField, formatNumber } from "@/lib/physics";
import { QUANTITIES, sceneParts, setup, type SceneTemplate } from "@/lib/sims/scene";
import { coil, graph } from "./draw-motion";
import { arrow, charge, disc, label, line, plate, rect, type Draw } from "./paint";

/** Draws a scene from its data. Only approved parts have a picture. */
export const drawScene: Draw = (p) => {
  const t = p.t as SceneTemplate, { scene } = t, parts = sceneParts(scene, p.s), set = setup(scene, parts), wide = parts.some((q) => q.type === "graph") ? 0.62 : 1;
  const u = Math.min((p.w * wide - 28) / scene.width, (p.h - 28) / scene.height), x0 = (p.w * wide - scene.width * u) / 2, y0 = (p.h + scene.height * u) / 2, X = (m: number) => x0 + m * u, Y = (m: number) => y0 - m * u;
  const f = p.reveal && p.frame ? p.frame : null, at = set.bodies.map((b, i) => (f ? { x: f[i * 4], y: f[i * 4 + 1] } : b.pos)), vel = set.bodies.map((b, i) => (f ? { x: f[i * 4 + 2], y: f[i * 4 + 3] } : b.vel));
  const index = (id?: string) => set.bodies.findIndex((b) => b.id === id);
  for (const q of parts) {
    if (q.type === "region" || q.type === "plates") {
      const a = ((q.angle ?? 0) * Math.PI) / 180, L = X(q.x!), T = Y(q.y! + q.h!), W = q.w! * u, H = q.h! * u;
      if (q.type === "region") rect(p, L, T, W, H, { fill: p.c.raised, stroke: p.c.line, r: 4, alpha: 0.7 });
      const nx = Math.max(2, Math.min(7, Math.round(W / 52))), ny = Math.max(1, Math.min(5, Math.round(H / 48))), s = Math.sign(q.strength!);
      if (s) for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        const cx = L + (W * (i + 0.5)) / nx, cy = T + (H * (j + 0.5)) / ny;
        if (q.field === "magnetic") { if (s > 0) { disc(p, cx, cy, 5, { stroke: p.c.quiet, width: 1.3 }); disc(p, cx, cy, 1.6, { fill: p.c.quiet }); } else { line(p, [[cx - 4, cy - 4], [cx + 4, cy + 4]], { color: p.c.quiet, width: 1.3 }); line(p, [[cx - 4, cy + 4], [cx + 4, cy - 4]], { color: p.c.quiet, width: 1.3 }); } }
        else arrow(p, cx - Math.cos(a) * 11 * s, cy + Math.sin(a) * 11 * s, Math.cos(a) * 22 * s, -Math.sin(a) * 22 * s, { color: p.c.quiet, width: 1.5, head: 7 });
      }
      if (q.type === "plates") { const up = Math.abs(Math.sin(a)) > 0.7, sg = s * Math.sign(up ? Math.sin(a) : Math.cos(a)); if (up) { plate(p, L, T - 12, W, 10, -sg); plate(p, L, T + H + 2, W, 10, sg); } else { plate(p, L - 12, T, 10, H, sg); plate(p, L + W + 2, T, 10, H, -sg); } }
      if (q.label) label(p, q.label, L + W / 2, T + H + 24, { color: p.c.quiet, size: 13 });
    }
    if (q.type === "surface") line(p, [[X(0), Y(q.y!)], [X(scene.width), Y(q.y!)]], { width: 2 });
    if (q.type === "spring") { const b = at[index(q.to)]; if (!b) continue; const ax = X(q.x!), ay = Y(q.y!), dx = X(b.x) - ax, dy = Y(b.y) - ay; p.ctx.save(); p.ctx.translate(ax, ay); p.ctx.rotate(Math.atan2(dy, dx)); coil(p, 0, Math.hypot(dx, dy), 0); p.ctx.restore(); disc(p, ax, ay, 5, { fill: p.c.quiet }); }
    if (q.type === "trace" && p.reveal && p.past && p.show.has("trace")) { const i = index(q.of); if (i >= 0) line(p, p.past.map((g) => [X(g[i * 4]), Y(g[i * 4 + 1])]), { width: 2 }); }
  }
  if (p.reveal && p.show.has("field") && set.bodies.some((b) => b.charge && !b.moves)) {
    const charges = set.bodies.map((b, i) => ({ ...at[i], q: b.moves ? 0 : b.charge })).filter((c) => c.q);
    for (let i = 0; i < 11; i++) for (let j = 0; j < 7; j++) { const m = { x: (scene.width * (i + 0.5)) / 11, y: (scene.height * (j + 0.5)) / 7 }, E = electricField(charges, m), n = Math.hypot(E.x, E.y); if (n && charges.every((c) => Math.hypot(X(c.x) - X(m.x), Y(c.y) - Y(m.y)) > 24)) arrow(p, X(m.x) - (E.x / n) * 7, Y(m.y) + (E.y / n) * 7, (E.x / n) * 14, (-E.y / n) * 14, { color: p.c.quiet, width: 1.4, head: 6, alpha: 0.7 }); }
  }
  const top = Math.max(...set.bodies.map((_, i) => Math.max(...(p.frames ?? [[]]).map((g) => Math.hypot(g[i * 4 + 2] ?? 0, g[i * 4 + 3] ?? 0)))), 1e-30);
  set.bodies.forEach((b, i) => {
    const q = parts.find((x) => x.id === b.id)!, x = X(at[i].x), y = Y(at[i].y), r = Math.max(9, Math.min(60, b.radius * u)), v = Math.hypot(vel[i].x, vel[i].y);
    if (p.reveal && p.show.has("forces")) { const a = acceleration(set, i, at), n = Math.hypot(a.x, a.y); if (n && b.moves) arrow(p, x, y, (a.x / n) * (r + 30), (-a.y / n) * (r + 30), { label: "net force" }); }
    if (p.show.has("velocity") && v > top * 0.01 && b.moves) arrow(p, x, y, (vel[i].x / v) * (r + 14 + 30 * Math.min(1, v / top)), (-vel[i].y / v) * (r + 14 + 30 * Math.min(1, v / top)), { color: p.c.quiet, width: 2 });
    if (b.charge) charge(p, x, y, b.charge, Math.max(11, r)); else disc(p, x, y, r, { fill: p.c.panel, stroke: p.c.text, width: 2.5 });
    if (q.label) label(p, q.label, x, y - Math.max(11, r) - 12, { size: 13 });
  });
  for (const q of parts) if (q.type === "probe") { disc(p, X(q.x!), Y(q.y!), 8, { stroke: p.c.text, width: 2.5 }); disc(p, X(q.x!), Y(q.y!), 2, { fill: p.c.text }); label(p, q.label ?? "probe", X(q.x!), Y(q.y!) + 20, { size: 13, color: p.c.quiet }); }
  const g = parts.find((q) => q.type === "graph");
  if (g && p.frames) {
    const i = index(g.of), floor = set.floor ?? 0, value = (fr: number[]) => (g.quantity === "x" ? fr[i * 4] : g.quantity === "height" ? fr[i * 4 + 1] - floor - set.bodies[i].radius : g.quantity === "energy" ? 0.5 * set.bodies[i].mass * (fr[i * 4 + 2] ** 2 + fr[i * 4 + 3] ** 2) : Math.hypot(fr[i * 4 + 2], fr[i * 4 + 3]));
    if (i >= 0) graph(p, p.w * 0.67, p.h * 0.18, p.w * 0.29, p.h * 0.6, p.frames.map(value), Math.max(0, (p.past?.length ?? 1) - 1), g.label ?? QUANTITIES[g.quantity!].label.toLowerCase(), `time (${formatNumber(scene.seconds, 2)} s across)`);
  }
};
