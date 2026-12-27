import { CONST, electricField, electricPotential, formatNumber, formatQuantity, len } from "@/lib/physics";
import { forcesOn, leafAngle, pair, particle, scopeAt, scopeCaption } from "@/lib/sims/electricity";
import { phys } from "@/lib/sims";
import { arrow, arrowLength, charge, disc, label, line, measure, plate, rect, smooth, type Draw, type Paint } from "./paint";

const known = (p: Paint, key: string, text: string) => (p.hidden === key ? "?" : text);

/** Contour lines of a function on the canvas, by marching squares. */
function contours(p: Paint, f: (x: number, y: number) => number, levels: number[], color: (l: number) => string) {
  const step = 12, nx = Math.ceil(p.w / step), ny = Math.ceil(p.h / step);
  const v = Array.from({ length: ny + 1 }, (_, j) => Array.from({ length: nx + 1 }, (_, i) => f(i * step, j * step)));
  for (const L of levels) {
    p.ctx.save();
    p.ctx.strokeStyle = color(L);
    p.ctx.globalAlpha = 0.55;
    p.ctx.lineWidth = 1.5;
    p.ctx.beginPath();
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const c = [v[j][i], v[j][i + 1], v[j + 1][i + 1], v[j + 1][i]].map((x) => x - L);
      const at = [[0, 0], [1, 0], [1, 1], [0, 1]], hit: [number, number][] = [];
      for (let k = 0; k < 4; k++) {
        const a = c[k], b = c[(k + 1) % 4];
        if (a * b < 0) { const t = a / (a - b), A = at[k], B = at[(k + 1) % 4]; hit.push([(i + A[0] + (B[0] - A[0]) * t) * step, (j + A[1] + (B[1] - A[1]) * t) * step]); }
      }
      for (let k = 0; k + 1 < hit.length; k += 2) { p.ctx.moveTo(...hit[k]); p.ctx.lineTo(...hit[k + 1]); }
    }
    p.ctx.stroke();
    p.ctx.restore();
  }
}

const charges: Draw = (p) => {
  const { s } = p, cs = pair(s), F = phys("electricity.force", { q1: s.q1, q2: s.q2, r: s.d });
  const inv = { x: (px: number) => (px - p.X(0)) / p.u, y: (py: number) => (p.Y(0) - py) / p.u };
  const y0 = p.Y(0);
  if (p.reveal && p.show.has("potential")) {
    const base = 2e4, levels = [1, 2, 4, 8, 16].flatMap((n) => [n * base, -n * base]);
    contours(p, (x, y) => electricPotential(cs, { x: inv.x(x), y: inv.y(y) }), levels, (l) => (l > 0 ? p.c.pos : p.c.neg));
  }
  if (p.reveal && p.show.has("lines"))
    for (const c of cs) {
      const n = Math.min(24, Math.round(Math.abs(c.q) * 1e6 * 2.4));
      for (let i = 0; i < n; i++) {
        const a = (2 * Math.PI * (i + 0.5)) / n, dir = Math.sign(c.q);
        let q = { x: c.x + 0.03 * Math.cos(a), y: c.y + 0.03 * Math.sin(a) };
        const pts: [number, number][] = [];
        for (let k = 0; k < 500; k++) {
          pts.push([p.X(q.x), p.Y(q.y)]);
          const E = electricField(cs, q), m = len(E) || 1;
          q = { x: q.x + (dir * E.x * 0.006) / m, y: q.y + (dir * E.y * 0.006) / m };
          if (Math.abs(q.x - s.d / 2) > 1.2 || Math.abs(q.y) > 0.8 || cs.some((o) => o !== c && o.q * c.q < 0 && Math.hypot(q.x - o.x, q.y - o.y) < 0.03)) break;
        }
        // Lines between opposite charges are drawn once, from the positive end.
        if (c.q < 0 && cs.some((o) => o.q > 0) && pts.length < 499 && cs.some((o) => o.q > 0 && Math.hypot(q.x - o.x, q.y - o.y) < 0.04)) continue;
        line(p, pts, { color: p.c.quiet, width: 1.2, alpha: 0.7 });
        const mid = Math.min(pts.length - 2, 26);
        if (mid > 4) { const [a1, a2] = dir > 0 ? [pts[mid], pts[mid + 1]] : [pts[mid + 1], pts[mid]]; const L = Math.hypot(a2[0] - a1[0], a2[1] - a1[1]) || 1; arrow(p, a1[0], a1[1], ((a2[0] - a1[0]) / L) * 9, ((a2[1] - a1[1]) / L) * 9, { color: p.c.quiet, width: 1.2, head: 8 }); }
      }
    }
  if (p.reveal && p.show.has("field")) {
    const gap = Math.max(34, p.w / 17);
    for (let x = gap / 2; x < p.w; x += gap) for (let y = gap / 2; y < p.h; y += gap) {
      const at = { x: inv.x(x), y: inv.y(y) };
      if (cs.some((c) => Math.hypot((at.x - c.x) * p.u, (at.y - c.y) * p.u) < 28)) continue;
      const E = electricField(cs, at), m = len(E);
      if (!m) continue;
      const L = Math.max(7, Math.min(gap * 0.8, 6 + 7 * Math.log10(1 + m / 2e4)));
      arrow(p, x - ((E.x / m) * L) / 2, y + ((E.y / m) * L) / 2, (E.x / m) * L, (-E.y / m) * L, { color: p.c.quiet, width: 1.6, head: 7, alpha: Math.min(1, 0.35 + m / 4e5) });
    }
  }
  // A charge of zero isn't there, so it leaves no ball and no distance to measure.
  const there = (["q1", "q2"] as const).map((k) => s[k] !== 0 || p.hidden === k);
  if (there[0] && there[1]) measure(p, p.X(0), y0 + 66, p.X(s.d), y0 + 66, known(p, "d", formatQuantity(s.d, "cm", 2)));
  const max = p.w * 0.22, L = arrowLength(F, 2, max), away = s.q1 * s.q2 > 0 ? 1 : -1;
  // The left charge's arrows run above the line and the right one's below, so they never cover each other.
  const rail = (i: number, off: number) => y0 + (i ? off : -off), at = [p.X(0), p.X(s.d)];
  p.sketch?.arrows?.forEach((v, i) => arrow(p, at[i], rail(i, 46), v * max, 0, { color: p.c.pred, dash: true }));
  if (p.reveal && p.show.has("forces") && F > 0) at.forEach((x, i) => { line(p, [[x, y0], [x, rail(i, 32)]], { color: p.c.quiet, width: 1.2 }); arrow(p, x, rail(i, 32), (i ? 1 : -1) * away * L, 0); });
  (["q1", "q2"] as const).forEach((k, i) => {
    if (!there[i]) return;
    charge(p, at[i], y0, s[k], 18);
    // Close to the edge there's no room beside a charge, so its value goes above.
    const name = known(p, k, formatQuantity(s[k], "uC", 2));
    if ((i ? p.w - at[i] : at[i]) < 82) label(p, name, at[i], y0 - 32); else label(p, name, at[i] + (i ? 26 : -26), y0, { align: i ? "left" : "right" });
  });
  if (p.show.has("probe")) {
    const x = p.X(s.x), y = p.Y(s.y);
    if (p.reveal) { const E = electricField(cs, s as never), m = len(E); if (m) { const l = arrowLength(m, 6e5, p.w * 0.16); arrow(p, x, y, (E.x / m) * l, (-E.y / m) * l); } }
    disc(p, x, y, 8, { fill: p.c.panel, stroke: p.c.text, width: 2.5 });
    disc(p, x, y, 2.5, { fill: p.c.text });
    label(p, "probe", x, y + 20, { size: 13, color: p.c.quiet });
  }
};

const can: Draw = (p) => {
  const { s } = p, d = p.reveal && p.frame ? p.frame[0] : s.d, u = p.w / 0.5;
  const rodX = p.w * 0.12, cx = rodX + d * u, cy = p.h * 0.52, R = s.R * u;
  const q = s.q, near = -Math.sign(q);
  line(p, [[0, cy + R + 1], [p.w, cy + R + 1]], { color: p.c.quiet, width: 1.5 });
  rect(p, rodX - 12, p.h * 0.12, 14, p.h * 0.62, { fill: p.c.raised, stroke: q > 0 ? p.c.pos : q < 0 ? p.c.neg : p.c.quiet, r: 7 });
  const n = Math.round(Math.abs(q) * 1e9 / 12);
  for (let i = 0; i < n; i++) { const y = p.h * 0.12 + ((i + 0.5) / n) * p.h * 0.62; line(p, [[rodX - 9, y], [rodX - 1, y]], { color: q > 0 ? p.c.pos : p.c.neg }); if (q > 0) line(p, [[rodX - 5, y - 4], [rodX - 5, y + 4]], { color: p.c.pos }); }
  label(p, known(p, "q", formatQuantity(q, "nC", 2)), rodX - 4, p.h * 0.12 - 14);
  disc(p, cx, cy, R, { fill: p.c.raised, stroke: p.c.quiet, width: 2.5 });
  if (p.show.has("charges")) {
    const shift = p.reveal ? Math.min(1, (Math.abs(q) * 1e9 * s.R) / (d * 14)) : 0, k = 5;
    for (let i = 0; i < k; i++) {
      const a = ((i - (k - 1) / 2) / k) * 2.7;
      const mark = (sign: number, side: number) => {
        const spread = (i / k) * 2 * Math.PI + (sign > 0 ? 0 : Math.PI / k), r = R * 0.72;
        const X = (1 - shift) * Math.cos(spread) * r * 0.8 + shift * side * Math.cos(a) * r, Y = (1 - shift) * Math.sin(spread) * r * 0.8 + shift * Math.sin(a) * r;
        const color = sign > 0 ? p.c.pos : p.c.neg;
        line(p, [[cx + X - 5, cy + Y], [cx + X + 5, cy + Y]], { color, width: 2.4 });
        if (sign > 0) line(p, [[cx + X, cy + Y - 5], [cx + X, cy + Y + 5]], { color, width: 2.4 });
      };
      mark(near || 1, -1);
      mark(-near || -1, 1);
    }
  }
  if (p.reveal && p.show.has("forces") && q) arrow(p, cx, cy - R - 16, -arrowLength(phys("electricity.neutralAttraction", { ...s, d }), 1e-3, p.w * 0.2), 0);
  label(p, "neutral metal can", cx, cy + R + 20, { color: p.c.quiet, size: 13 });
};

const release: Draw = (p) => {
  const { s } = p, body = particle(s.kind), top = p.h * 0.14, H = p.h * 0.66, x0 = p.w * 0.14, W = p.w * 0.72, X = (m: number) => x0 + (m / s.d) * W, y = top + H / 2;
  if (p.reveal && p.show.has("potential")) for (let i = 1; i < 6; i++) { line(p, [[x0 + (W * i) / 6, top], [x0 + (W * i) / 6, top + H]], { color: p.c.quiet, dash: true, width: 1.2, alpha: 0.6 }); label(p, `${formatNumber(s.V * (1 - i / 6), 3)} V`, x0 + (W * i) / 6, top + H + 14, { size: 12, color: p.c.quiet }); }
  if (p.reveal && p.show.has("field") && s.V) for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) arrow(p, x0 + W * (0.1 + i * 0.22), top + H * (0.14 + j * 0.24), W * 0.12, 0, { color: p.c.quiet, width: 1.6, head: 7, alpha: 0.7 });
  plate(p, x0 - 16, top, 14, H, s.V ? 1 : 0);
  plate(p, x0 + W + 2, top, 14, H, s.V ? -1 : 0);
  label(p, known(p, "V", `${formatNumber(s.V, 3)} V`), x0 - 9, top - 14);
  label(p, "0 V", x0 + W + 9, top - 14);
  const f = p.reveal && p.frame ? p.frame : [s.d / 2, 0], x = X(f[0]);
  if (p.reveal && p.past) line(p, p.past.map((q) => [X(q[0]), y]), { width: 2.5 });
  if (p.reveal && p.show.has("forces") && s.V) arrow(p, x, y, (body.q > 0 ? 1 : -1) * W * 0.13, 0);
  charge(p, x, y, body.q, 14, body.name);
  measure(p, x0, p.h - 22, x0 + W, p.h - 22, known(p, "d", formatQuantity(s.d, "cm", 2)));
};

const plates: Draw = (p) => {
  const { s } = p, body = particle(s.kind);
  const u = Math.min((p.w * 0.62) / s.L, (p.h * 0.62) / s.d), x0 = p.w * 0.14, y0 = p.h * 0.48, X = (m: number) => x0 + m * u, Y = (m: number) => y0 - m * u;
  const half = (s.d / 2) * u, W = s.L * u;
  if (p.show.has("field") && s.V) for (let i = 0; i < 6; i++) arrow(p, x0 + W * (0.08 + i * 0.168), y0 - Math.sign(s.V) * half * 0.8, 0, Math.sign(s.V) * half * 1.6, { color: p.c.quiet, width: 1.5, head: 7, alpha: 0.6 });
  plate(p, x0, y0 - half - 14, W, 12, Math.sign(s.V));
  plate(p, x0, y0 + half + 2, W, 12, -Math.sign(s.V));
  if (p.sketch?.path) {
    const h = p.sketch.path;
    line(p, smooth(h.map((v, i) => [x0 + (W * i) / (h.length - 1), y0 - v * half])), { color: p.c.pred, dash: true, width: 2.5 });
  }
  const f = p.reveal && p.frame ? p.frame : [0, 0, s.v, 0];
  if (p.reveal && p.past) line(p, p.past.map((q) => [X(q[0]), Y(q[1])]), { width: 2.5 });
  const x = X(f[0]), y = Y(f[1]), inside = f[0] <= s.L;
  if (p.reveal && p.frame && inside && Math.abs(f[1]) > s.d / 2 - 1e-9) label(p, "it hits the plate", x, y + (f[1] > 0 ? 22 : -22), { size: 13 });
  if (p.reveal && p.show.has("forces") && inside && s.V) arrow(p, x, y, 0, Math.sign(body.q) * Math.sign(s.V) * 42);
  if (p.reveal && p.show.has("velocity")) { arrow(p, x, y, 46, 0, { color: p.c.quiet, width: 2 }); if (f[3]) arrow(p, x, y, 0, (-f[3] / s.v) * 46 * 3, { color: p.c.quiet, width: 2 }); }
  if (!p.reveal) arrow(p, x - 52, y, 34, 0, { color: p.c.text, width: 2.5 });
  charge(p, x, y, body.q, 11);
  // The name keeps clear of the force arrow, which only shows after the prediction.
  if (f[0] < s.L * 0.15) label(p, body.name, x, y + (p.reveal && body.q * s.V < 0 ? 25 : -25));
  measure(p, x0, y0 + half + 30, x0 + W, y0 + half + 30, known(p, "L", formatQuantity(s.L, "cm", 2)));
  label(p, known(p, "V", `${formatNumber(Math.abs(s.V), 3)} V across the plates`), x0 + W / 2, y0 - half - 30, { color: p.c.quiet, size: 13 });
};

const millikan: Draw = (p) => {
  const { s } = p, H = p.h * 0.6, top = p.h * 0.16, x0 = p.w * 0.2, W = p.w * 0.6;
  const y = top + H / 2 - (p.frame?.[0] ?? 0) * H, weight = s.m * CONST.g.value, up = (s.n * CONST.e.value * s.V) / s.d;
  if (p.show.has("field") && s.V) for (let i = 0; i < 6; i++) arrow(p, x0 + W * (0.06 + i * 0.176), top + 12, 0, H - 24, { color: p.c.quiet, width: 1.5, head: 7, alpha: 0.5 });
  plate(p, x0, top - 14, W, 12, s.V ? 1 : 0);
  plate(p, x0, top + H + 2, W, 12, s.V ? -1 : 0);
  // Both arrows wait for the prediction. One alone would hint at the answer.
  if (p.reveal && p.show.has("forces")) {
    const L = (F: number) => Math.min(H * 0.42, (F / weight) * H * 0.26), x = p.w / 2;
    arrow(p, x + 4, y, 0, L(weight));
    label(p, "gravity", x + 16, y + L(weight) * 0.7, { align: "left" });
    if (up) { arrow(p, x - 4, y, 0, -L(up)); if (L(up) > 14) label(p, "electric", x - 16, y - L(up) * 0.7, { align: "right" }); }
  }
  charge(p, p.w / 2, y, -1, 13);
  label(p, `${formatNumber(s.V, 3)} V`, x0 + W + 16, top + H / 2, { align: "left" });
  label(p, `drop: ${known(p, "m", formatQuantity(s.m, "pg"))}`, p.w / 2, top + H + 30, { color: p.c.quiet, size: 13 });
};

/** Marks for the charge on a piece of metal: one for every 1.5 nC or so. */
const marks = (p: Paint, q: number, places: [number, number][]) => {
  const n = Math.min(places.length, Math.ceil(Math.abs(q) / 1.6e-9 - 0.25)), color = q > 0 ? p.c.pos : p.c.neg;
  for (const [x, y] of places.slice(0, Math.max(0, n))) {
    line(p, [[x - 5, y], [x + 5, y]], { color, width: 2.4 });
    if (q > 0) line(p, [[x, y - 5], [x, y + 5]], { color, width: 2.4 });
  }
};
const electroscope: Draw = (p) => {
  const { s } = p, part = p.reveal ? (p.frame?.[0] ?? 1) : 0, now = scopeAt(s, part), was = scopeAt(s, 0), then = scopeAt(s, 1);
  const cx = p.w * 0.56, top = p.h * 0.3, R = Math.min(22, p.h * 0.08), hinge = p.h * 0.64, L = p.h * 0.21, neg = !s.rod;
  // The case, the stem and the knob.
  disc(p, cx, hinge + L * 0.42, L * 1.25, { stroke: p.c.line, width: 3 });
  line(p, [[cx, top], [cx, hinge]], { color: p.c.quiet, width: 5 });
  disc(p, cx, top, R, { fill: p.c.raised, stroke: p.c.quiet, width: 2.5 });
  // The leaves hang at the angle where weight balances the push between them.
  const half = p.reveal ? leafAngle(now.leaf) / 2 : 0, tip = (side: number, f: number): [number, number] => [cx + side * (3 + Math.sin(half) * L * f), hinge + Math.cos(half) * L * f];
  for (const side of [-1, 1]) line(p, [tip(side, 0), tip(side, 1)], { width: 4 });
  // The rod slides in from the left. It touches only when the step says so.
  const reach = (n: number, touch: boolean) => cx - R - (touch ? 1 : 26 + (1 - n) * p.w * 0.2), prev = s.step === 3 && s.way === 0;
  const end = reach(now.near / 10, false) + (reach(1, true) - reach(1, false)) * (now.touch ? Math.min(1, part * 4) : prev ? Math.max(0, 1 - part * 4) : 0);
  const rodY = top - 2, W = p.w * 0.34;
  rect(p, end - W, rodY - 9, W, 18, { fill: p.c.raised, stroke: neg ? p.c.neg : p.c.pos, r: 9 });
  for (let i = 0; i < 7; i++) { const x = end - 14 - i * 16, color = neg ? p.c.neg : p.c.pos; line(p, [[x - 4, rodY], [x + 4, rodY]], { color }); if (!neg) line(p, [[x, rodY - 4], [x, rodY + 4]], { color }); }
  label(p, `${neg ? "negative" : "positive"} rod`, Math.max(70, end - W / 2), rodY - 24, { size: 13 });
  // Ground wire, from the knob's right side.
  const gx = Math.min(p.w - 26, cx + p.w * 0.27), gy = p.h * 0.72;
  if (now.ground) {
    line(p, [[cx + R, top], [gx, top], [gx, gy]], { color: p.c.quiet, width: 2.5 });
    [14, 9, 4].forEach((w, i) => line(p, [[gx - w, gy + i * 6], [gx + w, gy + i * 6]], { color: p.c.quiet, width: 2.5 }));
    label(p, "ground", gx, gy + 28, { size: 13, color: p.c.quiet });
  }
  if (p.reveal && p.show.has("charges")) {
    marks(p, now.knob, [[0, -9], [-10, 3], [10, 3], [0, 11], [-12, -7], [12, -7], [0, 1]].map(([a, b]) => [cx + a, top + b]));
    marks(p, now.leaf, [[1, 0.9], [-1, 0.9], [1, 0.65], [-1, 0.65], [1, 0.4], [-1, 0.4], [1, 0.2], [-1, 0.2]].map(([side, f]) => { const [x, y] = tip(side, f); return [x + side * 10, y]; }));
    // Electrons on the move, drawn as small blue minus signs along the path they take.
    const run = (a: [number, number][], forward: boolean) => {
      if (part <= 0.02 || part >= 0.98) return;
      const path = forward ? a : [...a].reverse(), len = path.slice(1).reduce((n, q, i) => n + Math.hypot(q[0] - path[i][0], q[1] - path[i][1]), 0);
      for (let i = 0; i < 4; i++) {
        let left = ((part * 2 + i / 4) % 1) * len, k = 0;
        while (k < path.length - 2 && left > Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1])) left -= Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k++][1]);
        const seg = Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]) || 1, x = path[k][0] + ((path[k + 1][0] - path[k][0]) * left) / seg, y = path[k][1] + ((path[k + 1][1] - path[k][1]) * left) / seg;
        disc(p, x, y, 6, { fill: p.c.panel, stroke: p.c.neg }); line(p, [[x - 3, y], [x + 3, y]], { color: p.c.neg });
      }
    };
    const leaves = then.leaf - was.leaf, total = then.net - was.net;
    if (Math.abs(leaves) > 1e-12) run([[cx, top], [cx, hinge]], leaves < 0);
    if (Math.abs(total) > 1e-12) run(now.ground ? [[cx + R, top], [gx, top], [gx, gy]] : [[end - 30, top], [cx, top]], now.ground ? total > 0 : total < 0);
  }
  if (p.reveal) label(p, scopeCaption(s), p.w / 2, 14, { size: 13 });
};

const NAMES = ["A", "B", "C"];
const threeCharges: Draw = (p) => {
  const { s } = p, at: [number, number][] = [[p.X(0), p.Y(0)], [p.X(s.d), p.Y(0)], [p.X(s.x), p.Y(s.y)]], qs = [s.q1, s.q2, s.q3], max = p.w * 0.22, inLine = Math.abs(s.y) < 0.12;
  const mid = [(at[0][0] + at[1][0] + at[2][0]) / 3, (at[0][1] + at[1][1] + at[2][1]) / 3];
  const lengths: (() => void)[] = [];
  if (p.show.has("distances")) {
    const between = (i: number, j: number, m: number) => {
      line(p, [at[i], at[j]], { color: p.c.quiet, dash: true, width: 1.2, alpha: 0.7 });
      // Each length sits outside the triangle, clear of the arrows on the lines.
      const x = (at[i][0] + at[j][0]) / 2, y = (at[i][1] + at[j][1]) / 2, L = Math.hypot(at[j][0] - at[i][0], at[j][1] - at[i][1]) || 1;
      let nx = (at[i][1] - at[j][1]) / L, ny = (at[j][0] - at[i][0]) / L;
      if (nx * (x - mid[0]) + ny * (y - mid[1]) < 0) { nx = -nx; ny = -ny; }
      lengths.push(() => label(p, formatQuantity(m, "cm", 3), x + nx * 30, y + ny * 16, { size: 13, color: p.c.quiet }));
    };
    // In a line, the gaps between neighbours go underneath, where they can't print over the charges.
    if (inLine) { const xs = [0, s.d, s.x].sort((a, b) => a - b); [0, 1].forEach((i) => xs[i + 1] - xs[i] > 0.01 && measure(p, p.X(xs[i]), at[0][1] + 62, p.X(xs[i + 1]), at[0][1] + 62, formatQuantity(xs[i + 1] - xs[i], "cm", 3))); }
    else { between(0, 1, s.d); between(0, 2, Math.hypot(s.x, s.y)); between(1, 2, Math.hypot(s.x - s.d, s.y)); }
  }
  // In a line, each arrow gets its own height above the charges, so none covers another.
  const draw = (i: number, rail: number, f: { x: number; y: number }, color?: string, width?: number) => {
    const F = len(f), ux = f.x / F, uy = -f.y / F, L = arrowLength(F, 2, max), up = 28 + rail * 13;
    if (F < 1e-9) return;
    if (inLine) { line(p, [at[i], [at[i][0], at[i][1] - up]], { color: p.c.quiet, width: 1.2 }); arrow(p, at[i][0], at[i][1] - up, ux * L, uy * L, { color, width }); }
    else arrow(p, at[i][0] + ux * 17, at[i][1] + uy * 17, ux * L, uy * L, { color, width });
  };
  if (p.reveal && p.show.has("parts") && s.q3) [0, 1].forEach((i) => { const one = { ...s, [i ? "q1" : "q2"]: 0 }; draw(2, 3 + i, forcesOn(one)[2], p.c.quiet, 2); });
  if (p.reveal && p.show.has("forces")) forcesOn(s).forEach((f, i) => draw(i, i, f));
  // Last, so an arrow that crosses a length doesn't strike it out.
  lengths.forEach((f) => f());
  at.forEach(([x, y], i) => {
    // A charge set to zero takes no part, so it is only an outline.
    if (!qs[i]) disc(p, x, y, 14, { fill: p.c.panel, stroke: p.c.quiet, width: 1.5 }); else charge(p, x, y, qs[i], 15);
    const name = `${NAMES[i]} ${known(p, `q${i + 1}`, formatQuantity(qs[i], "uC", 2))}`;
    if (inLine || i === 2) label(p, name, x, y + (!inLine && s.y > 0 ? -28 : 28), { size: 13 });
    else label(p, name, x + (i ? 20 : -20), y + (s.y > 0 ? 22 : -22), { size: 13, align: i ? "left" : "right" });
  });
};

/** Where the gap sits in the picture, shared with the handle that moves the point. */
export const gapBox = (p: Paint) => ({ x0: p.w * 0.14, W: p.w * 0.72, top: p.h * 0.14, H: p.h * 0.62, y: p.h * 0.45 });
const platePotential: Draw = (p) => {
  const { s } = p, { x0, W, top, H, y } = gapBox(p), x = x0 + W * (1 - s.x);
  if (p.reveal && p.show.has("potential")) for (let i = 1; i < 6; i++) { line(p, [[x0 + (W * i) / 6, top], [x0 + (W * i) / 6, top + H]], { color: p.c.quiet, dash: true, width: 1.2, alpha: 0.6 }); label(p, `${formatNumber(s.V * (1 - i / 6), 3)} V`, x0 + (W * i) / 6, top + H + 14, { size: 12, color: p.c.quiet }); }
  if (p.reveal && p.show.has("field") && s.V) for (const j of [0.07, 0.21, 0.8, 0.94]) for (let i = 0; i < 4; i++) arrow(p, x0 + W * (0.08 + i * 0.23), top + H * j, W * Math.min(0.17, 0.04 + 0.13 * Math.sqrt(s.V / s.d / 1e5)), 0, { color: p.c.quiet, width: 1.6, head: 7, alpha: 0.75 });
  plate(p, x0 - 16, top, 14, H, s.V ? 1 : 0);
  plate(p, x0 + W + 2, top, 14, H, s.V ? -1 : 0);
  label(p, known(p, "V", `${formatNumber(s.V, 3)} V`), x0 - 9, top - 14);
  label(p, "0 V", x0 + W + 9, top - 14);
  if (p.reveal && p.show.has("forces") && s.q && s.V) { const F = (s.q * s.V) / s.d; arrow(p, x + Math.sign(F) * 14, y, Math.sign(F) * arrowLength(F, 2e-4, W * 0.3), 0); }
  if (s.q) charge(p, x, y, s.q, 13); else { disc(p, x, y, 8, { fill: p.c.panel, stroke: p.c.text, width: 2.5 }); disc(p, x, y, 2.5, { fill: p.c.text }); }
  if (p.reveal) label(p, `${formatNumber(s.V * s.x, 3)} V here`, x, y - 28, { size: 13 });
  measure(p, x, p.h - 22, x0 + W, p.h - 22, formatQuantity(s.d * s.x, "cm", 2));
};

export const drawElectricity: Record<string, Draw> = { charges, "neutral-can": can, release, plates, millikan, electroscope, "three-charges": threeCharges, "plate-potential": platePotential };
