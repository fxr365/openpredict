// Time-stepping for anything that moves. Velocity Verlet keeps energy steady over many orbits.
import { CONST } from "./constants";

export type Vec = { x: number; y: number };
export const vec = (x: number, y: number): Vec => ({ x, y });
export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec, s: number): Vec => ({ x: a.x * s, y: a.y * s });
export const len = (a: Vec) => Math.hypot(a.x, a.y);

export type Body = { pos: Vec; vel: Vec };

/** One velocity-Verlet step for an acceleration that depends on position. */
export function verlet(b: Body, acc: (p: Vec) => Vec, dt: number): Body {
  const a0 = acc(b.pos);
  const pos = { x: b.pos.x + b.vel.x * dt + 0.5 * a0.x * dt * dt, y: b.pos.y + b.vel.y * dt + 0.5 * a0.y * dt * dt };
  const a1 = acc(pos);
  return { pos, vel: { x: b.vel.x + 0.5 * (a0.x + a1.x) * dt, y: b.vel.y + 0.5 * (a0.y + a1.y) * dt } };
}

/** One Boris step: exact turning in a magnetic field pointing out of the page, plus any other acceleration. */
export function boris(b: Body, acc: Vec, omega: number, dt: number): Body {
  const half = { x: b.vel.x + (acc.x * dt) / 2, y: b.vel.y + (acc.y * dt) / 2 };
  const c = Math.cos(omega * dt), s = Math.sin(omega * dt);
  const turned = { x: half.x * c + half.y * s, y: -half.x * s + half.y * c };
  const vel = { x: turned.x + (acc.x * dt) / 2, y: turned.y + (acc.y * dt) / 2 };
  return { pos: { x: b.pos.x + ((b.vel.x + vel.x) / 2) * dt, y: b.pos.y + ((b.vel.y + vel.y) / 2) * dt }, vel };
}

export type Charge = Vec & { q: number };

/** Total electric field of some point charges. */
export function electricField(charges: Charge[], p: Vec): Vec {
  let x = 0, y = 0;
  for (const c of charges) {
    const dx = p.x - c.x, dy = p.y - c.y, r2 = dx * dx + dy * dy;
    if (r2 === 0) continue;
    const s = (CONST.k.value * c.q) / (r2 * Math.sqrt(r2));
    x += s * dx;
    y += s * dy;
  }
  return { x, y };
}
export const electricPotential = (charges: Charge[], p: Vec) =>
  charges.reduce((v, c) => v + (CONST.k.value * c.q) / Math.max(1e-30, Math.hypot(p.x - c.x, p.y - c.y)), 0);

/** Force on charge `i` from all the others. */
export function forceOn(charges: Charge[], i: number): Vec {
  return scale(electricField(charges.filter((_, j) => j !== i), charges[i]), charges[i].q);
}

export const gravityAcc = (M: number) => (p: Vec): Vec => {
  const r2 = p.x * p.x + p.y * p.y, r = Math.sqrt(r2);
  const s = (-CONST.G.value * M) / (r2 * r);
  return { x: s * p.x, y: s * p.y };
};
