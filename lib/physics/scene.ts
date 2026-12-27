// Moves the parts of a custom scene. Every motion comes from one of the laws listed here.
import { CONST } from "./constants";
import { electricField, type Vec } from "./sim";

export type SceneBody = { id: string; pos: Vec; vel: Vec; mass: number; charge: number; radius: number; moves: boolean };
export type SceneSpring = { from: Vec; to: string; k: number; length: number };
export type SceneRegion = { x: number; y: number; w: number; h: number; field: "gravity" | "electric" | "magnetic"; strength: number; /** radians */ angle: number };
export type SceneSetup = { bodies: SceneBody[]; springs: SceneSpring[]; regions: SceneRegion[]; gravity: boolean; electric: boolean; /** height of the ground, if there is one */ floor?: number; seconds: number };
/** One moment: x, y, vx, vy for each body in turn. */
export type SceneFrame = number[];

const inside = (r: SceneRegion, p: Vec) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

/** Everything that pushes on a body apart from magnetism, as acceleration. */
export function acceleration(s: SceneSetup, i: number, at: Vec[]): Vec {
  const b = s.bodies[i], p = at[i];
  let x = 0, y = s.gravity ? -CONST.g.value : 0;
  if (s.electric && b.charge) { const E = electricField(s.bodies.map((o, j) => ({ ...at[j], q: j === i ? 0 : o.charge })), p); x += (E.x * b.charge) / b.mass; y += (E.y * b.charge) / b.mass; }
  for (const r of s.regions) if (r.field !== "magnetic" && inside(r, p)) { const a = r.field === "gravity" ? r.strength : (r.strength * b.charge) / b.mass; x += a * Math.cos(r.angle); y += a * Math.sin(r.angle); }
  for (const c of s.springs) if (c.to === b.id) { const dx = p.x - c.from.x, dy = p.y - c.from.y, d = Math.hypot(dx, dy) || 1e-30, a = (-c.k * (d - c.length)) / b.mass; x += (a * dx) / d; y += (a * dy) / d; }
  return { x, y };
}
/** Turning rate from magnetic regions. Positive strength points out of the page. */
const turning = (s: SceneSetup, i: number, p: Vec) => s.regions.reduce((w, r) => w + (r.field === "magnetic" && inside(r, p) ? (s.bodies[i].charge * r.strength) / s.bodies[i].mass : 0), 0);

export function runScene(s: SceneSetup, frames = 200, stepsPerFrame = 30): SceneFrame[] {
  const dt = s.seconds / (frames * stepsPerFrame), at = s.bodies.map((b) => ({ ...b.pos })), v = s.bodies.map((b) => ({ ...b.vel })), rest = s.bodies.map(() => false);
  const snap = () => at.flatMap((p, i) => [p.x, p.y, v[i].x, v[i].y]);
  const out = [snap()];
  let acc = at.map((_, i) => acceleration(s, i, at));
  for (let f = 0; f < frames; f++) {
    for (let k = 0; k < stepsPerFrame; k++) {
      s.bodies.forEach((b, i) => {
        if (!b.moves || rest[i]) return;
        // Half a push, an exact turn, then a drift. This is velocity Verlet when there is no magnetism.
        v[i].x += (acc[i].x * dt) / 2; v[i].y += (acc[i].y * dt) / 2;
        const w = turning(s, i, at[i]) * dt;
        if (w) v[i] = { x: v[i].x * Math.cos(w) + v[i].y * Math.sin(w), y: -v[i].x * Math.sin(w) + v[i].y * Math.cos(w) };
        at[i].x += v[i].x * dt; at[i].y += v[i].y * dt;
      });
      acc = at.map((_, i) => acceleration(s, i, at));
      s.bodies.forEach((b, i) => {
        if (!b.moves || rest[i]) return;
        v[i].x += (acc[i].x * dt) / 2; v[i].y += (acc[i].y * dt) / 2;
        // Things that reach the ground stop there.
        if (s.floor !== undefined && at[i].y - b.radius <= s.floor && v[i].y < 0) { at[i].y = s.floor + b.radius; v[i] = { x: 0, y: 0 }; rest[i] = true; }
      });
    }
    out.push(snap());
  }
  return out;
}

/** Total energy of a moment, for the check that a scene is stepped finely enough. Uniform regions must cover the motion for this to hold. */
export function sceneEnergy(s: SceneSetup, f: SceneFrame): number {
  const at = s.bodies.map((_, i) => ({ x: f[i * 4], y: f[i * 4 + 1] }));
  let E = 0;
  s.bodies.forEach((b, i) => {
    if (b.moves) E += 0.5 * b.mass * (f[i * 4 + 2] ** 2 + f[i * 4 + 3] ** 2);
    if (s.gravity && b.moves) E += b.mass * CONST.g.value * at[i].y;
    if (s.electric) for (let j = i + 1; j < s.bodies.length; j++) { const r = Math.hypot(at[i].x - at[j].x, at[i].y - at[j].y); if (r) E += (CONST.k.value * b.charge * s.bodies[j].charge) / r; }
    for (const c of s.springs) if (c.to === b.id) E += 0.5 * c.k * (Math.hypot(at[i].x - c.from.x, at[i].y - c.from.y) - c.length) ** 2;
  });
  return E;
}
