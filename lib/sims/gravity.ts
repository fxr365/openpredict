import { CONST, formatNumber, formatQuantity, gravityAcc, len, verlet, type Body } from "@/lib/physics";
import { phys, type SI, type Template } from "./types";

/** Rounded textbook values for mass and radius. */
export const WORLDS = [
  { name: "Earth", M: CONST.ME.value, R: CONST.RE.value },
  { name: "Moon", M: 7.35e22, R: 1.74e6 },
  { name: "Mars", M: 6.42e23, R: 3.4e6 },
];
export const planet = (s: SI) => WORLDS[s.planet];
const the = (s: SI) => (planet(s).name === "Mars" ? "Mars" : planet(s).name === "Moon" ? "the Moon" : "Earth");
const gAt = (s: SI) => phys("gravity.fieldAtAltitude", { M: planet(s).M, R: planet(s).R, h: s.h });
const planetParam = { label: "World", unit: "", min: 0, max: 2, step: 1, value: 0, options: WORLDS.map((w) => w.name) };
const km = (m: number) => formatQuantity(m, "km", 3);

/** The shape of the path after a sideways launch, from energy and angular momentum. */
export function orbitShape(s: SI) {
  const { M, R } = planet(s), r = R + s.h, x = (s.v * s.v * r) / (CONST.G.value * M);
  const e = Math.abs(x - 1), other = x < 2 ? (r * x) / (2 - x) : Infinity;
  const near = Math.min(r, other), far = Math.max(r, other);
  return { r, e, near, far, a: (near + far) / 2, ends: x >= 2 ? "escapes" as const : near < R * (1 - 1e-9) ? "lands" as const : "orbits" as const };
}

export const gravitySims: Template[] = [
  {
    id: "climb",
    area: "gravity",
    title: "Climbing away from a world",
    use: "Raise an object above a planet's surface, from the ground past the top of the air to far away, and read the gravitational field. g = GM/r², force per kilogram, weight at the ISS (400 km), inverse square from the centre, field arrows. Suits 'gravity stops where the air stops'.",
    params: {
      h: { label: "Height above the ground", unit: "km", min: 0, max: 40000, step: 20, value: 0 },
      m: { label: "Mass of the object", unit: "kg", min: 1, max: 1000, step: 1, value: 70 },
      planet: planetParam,
    },
    readouts: {
      g: { label: "Field strength there", unit: "N/kg", of: (s) => gAt(s) },
      ratio: { label: "Compared with the ground", unit: "%", of: (s) => phys("gravity.surfaceRatio", { R: planet(s).R, h: s.h }) },
      W: { label: "Pull on the object", unit: "N", of: (s) => phys("gravity.weight", { m: s.m, g: gAt(s) }) },
      r: { label: "Distance from the centre", unit: "km", of: (s) => planet(s).R + s.h },
    },
    shows: { forces: "Pull on the object", field: "Field arrows", air: "Top of the air" },
    describe: (s) => { const g = gAt(s); return `An object is ${s.h ? `${km(s.h)} above the ground` : "on the ground"} on ${the(s)}. The gravitational field there is ${formatQuantity(g, "N/kg", 3)}, ${formatNumber(100 * phys("gravity.surfaceRatio", { R: planet(s).R, h: s.h }), 3)}% of its value at the ground, and points to the centre of ${the(s)}.`; },
    scaleNote: "Heights and the world's size are to scale. The object is drawn far larger than life.",
  },
  {
    id: "orbit",
    area: "gravity",
    title: "Newton's cannon",
    use: "Fire an object sideways from high above a planet and watch it land, orbit or escape. Orbits as continuous free fall, orbital speed v = √(GM/r), the satellite's own mass not mattering, ellipses, equal areas, Kepler's third law, period, satellites, escape speed.",
    params: {
      v: { label: "Launch speed", unit: "km/s", min: 0, max: 14, step: 0.01, value: 5 },
      h: { label: "Launch height", unit: "km", min: 200, max: 40000, step: 20, value: 400 },
      m: { label: "Mass of the satellite", unit: "kg", min: 100, max: 10000, step: 100, value: 500 },
      planet: planetParam,
    },
    readouts: {
      speed: { label: "Speed now", unit: "km/s", of: (s, f) => (f ? Math.hypot(f[2], f[3]) : s.v) },
      height: { label: "Height now", unit: "km", of: (s, f) => (f ? Math.hypot(f[0], f[1]) - planet(s).R : s.h) },
      e: { label: "Stretch of the path (0 is a circle)", unit: "", of: (s) => orbitShape(s).e },
      T: { label: "Time for one orbit", unit: "min", of: (s) => { const o = orbitShape(s); return o.ends === "orbits" ? phys("gravity.orbitPeriod", { M: planet(s).M, r: o.a }) : Infinity; } },
      F: { label: "Pull of gravity at launch", unit: "N", of: (s) => phys("gravity.force", { m1: planet(s).M, m2: s.m, r: orbitShape(s).r }) },
      a: { label: "Acceleration at launch", unit: "m/s^2", of: (s) => gAt(s) },
    },
    shows: { forces: "Pull of gravity", velocity: "Velocity", areas: "Equal times" },
    track: (s) => {
      const { M, R } = planet(s), o = orbitShape(s), acc = gravityAcc(M), n = 2400, keep = 8;
      const T = o.ends === "escapes" || !Number.isFinite(o.a) ? (o.r * 12) / s.v : 2 * Math.PI * Math.sqrt(o.a ** 3 / (CONST.G.value * M));
      let b: Body = { pos: { x: 0, y: o.r }, vel: { x: s.v, y: 0 } };
      const frames = [[b.pos.x, b.pos.y, b.vel.x, b.vel.y]];
      for (let i = 1; i <= n; i++) {
        b = verlet(b, acc, T / n);
        const r = len(b.pos);
        // Stop at the ground, exactly on the surface.
        if (o.ends === "lands" && r <= R) { frames.push([(b.pos.x * R) / r, (b.pos.y * R) / r, b.vel.x, b.vel.y]); break; }
        if (i % keep === 0) frames.push([b.pos.x, b.pos.y, b.vel.x, b.vel.y]);
      }
      return { frames, dt: (T / n) * keep, play: o.ends === "lands" ? 3 : 6 };
    },
    describe: (s) => {
      const o = orbitShape(s), R = planet(s).R;
      const end = o.ends === "lands" ? "It falls back to the ground" : o.ends === "escapes" ? "It never comes back" : o.e < 0.01 ? `It keeps falling round ${the(s)} in a near-perfect circle, once every ${formatQuantity(phys("gravity.orbitPeriod", { M: planet(s).M, r: o.a }), "min", 3)}` : `It keeps falling round ${the(s)} on a stretched path between ${km(o.near - R)} and ${km(o.far - R)} up`;
      return `A satellite is launched sideways at ${formatQuantity(s.v, "km/s", 3)}, ${km(s.h)} above ${the(s)}. ${end}.`;
    },
    scaleNote: "Distances are to scale. The satellite is drawn far larger than life and the motion is sped up. The model leaves out air.",
  },
  {
    id: "energy-well",
    area: "gravity",
    title: "Energy near a world",
    use: "A graph of gravitational potential energy against distance, with a launched object on it. Eg = −GMm/r, why it is negative, choosing the zero level (ground or infinitely far away), mgh against the full formula, total energy, bound or free, escape speed.",
    params: {
      v: { label: "Launch speed, straight up", unit: "km/s", min: 0, max: 14, step: 0.1, value: 8 },
      h: { label: "Starting height", unit: "km", min: 0, max: 40000, step: 100, value: 0 },
      m: { label: "Mass of the object", unit: "kg", min: 1, max: 1000, step: 1, value: 500 },
      zero: { label: "Zero of energy", unit: "", min: 0, max: 1, step: 1, value: 0, options: ["far away", "ground"] },
      planet: planetParam,
    },
    readouts: {
      Eg: { label: "Potential energy", unit: "GJ", of: (s, f) => wellEnergy(s, f?.[0] ?? planet(s).R + s.h) },
      Ek: { label: "Kinetic energy", unit: "GJ", of: (s, f) => 0.5 * s.m * (f?.[1] ?? s.v) ** 2 },
      E: { label: "Total energy", unit: "GJ", of: (s) => wellEnergy(s, planet(s).R + s.h) + 0.5 * s.m * s.v ** 2 },
      lift: { label: "Energy to lift it here from the ground", unit: "GJ", of: (s) => phys("gravity.energyToMove", { M: planet(s).M, m: s.m, r1: planet(s).R, r2: planet(s).R + s.h }) },
      mgh: { label: "What mgh would give", unit: "GJ", of: (s) => phys("gravity.energyNearSurface", { m: s.m, g: phys("gravity.field", { M: planet(s).M, r: planet(s).R }), h: s.h }) },
      top: { label: "Greatest height", unit: "km", of: (s) => topOf(s) - planet(s).R },
    },
    shows: { total: "Total energy", bars: "Energy bars" },
    track: (s) => {
      const { M, R } = planet(s), top = topOf(s), end = Math.min(top, 10 * R), n = 160, r0 = R + s.h, frames: number[][] = [];
      if (s.v === 0) return { frames: [[r0, 0], [r0, 0]], dt: 1, play: 0.1 };
      // Even steps in distance on the way up, with the speed read from energy conservation.
      const speed = (r: number) => Math.sqrt(Math.max(0, s.v ** 2 + 2 * CONST.G.value * M * (1 / r - 1 / r0)));
      for (let i = 0; i <= n; i++) { const x = i / n, r = r0 + (Math.max(end, r0) - r0) * (1 - (1 - x) ** 2); frames.push([r, speed(r)]); }
      if (top < 10 * R) for (let i = n - 1; i >= 0; i--) frames.push([...frames[i]]);
      return { frames, dt: 1, play: 5 };
    },
    describe: (s) => {
      const top = topOf(s), E = wellEnergy(s, planet(s).R + s.h);
      return `An object of ${formatQuantity(s.m, "kg", 3)} starts ${s.h ? `${km(s.h)} above` : "on"} the ground of ${the(s)}, with potential energy ${formatQuantity(E, "GJ", 3)} counted from ${s.zero ? "the ground" : "infinitely far away"}. Launched upward at ${formatQuantity(s.v, "km/s", 3)}, it ${s.v === 0 ? "has no kinetic energy" : Number.isFinite(top) ? `climbs to ${km(top - planet(s).R)} and falls back` : "has enough energy to escape"}.`;
    },
    scaleNote: "The model leaves out air and the world's spin.",
  },
];

/** Potential energy with the chosen zero level. */
export const wellEnergy = (s: SI, r: number) => { const { M, R } = planet(s), at = (x: number) => phys("gravity.potentialEnergy", { M, m: s.m, r: x }); return at(r) - (s.zero ? at(R) : 0); };
function topOf(s: SI) {
  const { M, R } = planet(s), r0 = R + s.h, left = 1 / r0 - s.v ** 2 / (2 * CONST.G.value * M);
  return left <= 0 ? Infinity : 1 / left;
}
