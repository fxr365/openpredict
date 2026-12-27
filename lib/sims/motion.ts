import { CONST, formatQuantity } from "@/lib/physics";
import { phys, type SI, type Template } from "./types";

const g = CONST.g.value;
const say = (v: number, unit: string, digits = 3) => formatQuantity(v, unit, digits);

/** Forces along a slope, uphill positive. Friction holds the box still until the other forces beat its limit. */
export function slope(s: SI, v = s.v0) {
  const N = phys("motion.normalOnIncline", { m: s.m, theta: s.angle }), pull = -s.m * g * Math.sin(s.angle), most = s.mu * N, drive = s.F + pull;
  const f = Math.abs(v) > 1e-9 ? -Math.sign(v) * most : Math.abs(drive) <= most ? -drive : -Math.sign(drive) * most;
  return { N, pull, f, net: drive + f };
}

/** The track: down from h, through a dip, up to a hill of height H. Lengths in metres. */
const SPAN = 40;
export const trackY = (s: SI, x: number) => (x < SPAN / 2 ? (s.h / 2) * (1 + Math.cos((2 * Math.PI * x) / SPAN)) : (s.H / 2) * (1 - Math.cos((2 * Math.PI * (Math.min(x, SPAN) - SPAN / 2)) / SPAN)));
export const after = (s: SI) => { const M = s.m1 + s.m2, p = s.m1 * s.v1 + s.m2 * s.v2, d = s.v1 - s.v2; return { v1: (p - s.m2 * s.e * d) / M, v2: (p + s.m1 * s.e * d) / M }; };
const Ek = (m: number, v: number) => phys("energy.kinetic", { m, v: Math.abs(v) });

export const motionSims: Template[] = [
  {
    id: "push",
    area: "motion",
    title: "Pushing a box",
    use: "A box on level ground or a slope with a push along the surface, friction and a starting speed. Newton's laws, balanced forces, friction, normal force, inclines. Suits 'motion needs a force', 'a heavier box slides down faster' and 'friction always equals μN'.",
    params: {
      F: { label: "Push along the surface", unit: "N", min: 0, max: 200, step: 1, value: 40 },
      m: { label: "Mass of the box", unit: "kg", min: 1, max: 50, step: 0.5, value: 10 },
      mu: { label: "Friction coefficient", unit: "", min: 0, max: 1, step: 0.01, value: 0.2 },
      angle: { label: "Slope", unit: "deg", min: 0, max: 45, step: 1, value: 0 },
      v0: { label: "Starting speed", unit: "m/s", min: 0, max: 10, step: 0.5, value: 0 },
    },
    readouts: {
      a: { label: "Acceleration", unit: "m/s^2", of: (s, f) => slope(s, f?.[1]).net / s.m, signs: ["forward", "backward"] },
      net: { label: "Net force", unit: "N", of: (s, f) => slope(s, f?.[1]).net, signs: ["forward", "backward"] },
      v: { label: "Speed now", unit: "m/s", of: (s, f) => Math.abs(f?.[1] ?? s.v0) },
      Ff: { label: "Friction", unit: "N", of: (s, f) => Math.abs(slope(s, f?.[1]).f) },
      FN: { label: "Normal force", unit: "N", of: (s) => slope(s).N },
    },
    shows: { forces: "Force arrows", velocity: "Velocity" },
    track: (s) => {
      const dt = 0.02, frames: number[][] = [];
      let x = 0, v = s.v0;
      for (let i = 0; i <= 200; i++) {
        frames.push([x, v]);
        const next = v + (slope(s, v).net / s.m) * dt;
        // Friction stops the box. It never pushes it backward.
        const stop = v !== 0 && next * v < 0 ? 0 : next;
        x += ((v + stop) / 2) * dt;
        v = stop;
      }
      return { frames, dt, play: 4 };
    },
    describe: (s) => { const f = slope(s), a = f.net / s.m; return `A ${say(s.m, "kg")} box is ${s.v0 ? `moving at ${say(s.v0, "m/s")}` : "at rest"} on ${s.angle ? `a slope of ${say(s.angle, "deg", 2)}` : "level ground"}, pushed forward with ${say(s.F, "N")}. Friction is ${say(Math.abs(f.f), "N")}. ${Math.abs(a) < 1e-9 ? `The forces balance, so it ${s.v0 ? "keeps the same velocity" : "stays still"}.` : `It ${a > 0 ? "accelerates forward" : s.v0 ? "slows down" : "slides back"} at ${say(Math.abs(a), "m/s^2")}.`}`; },
    scaleNote: "The model uses one friction coefficient for still and sliding boxes.",
  },
  {
    id: "projectile",
    area: "motion",
    title: "Launching a ball",
    use: "A ball launched at an angle from a chosen height, without air. Learners sketch the path first. Projectile motion, independent horizontal and vertical motion, range, time of flight. Suits 'heavier things fall faster' and 'a thrown ball carries a forward force'.",
    params: {
      v: { label: "Launch speed", unit: "m/s", min: 0, max: 50, step: 0.5, value: 20 },
      angle: { label: "Launch angle", unit: "deg", min: 0, max: 90, step: 1, value: 40 },
      h: { label: "Launch height", unit: "m", min: 0, max: 50, step: 0.5, value: 0 },
      m: { label: "Mass of the ball", unit: "kg", min: 0.1, max: 10, step: 0.1, value: 0.5 },
    },
    readouts: {
      R: { label: "Distance along the ground", unit: "m", of: (s) => flight(s) * s.v * Math.cos(s.angle) },
      T: { label: "Time in the air", unit: "s", of: (s) => flight(s) },
      H: { label: "Greatest height", unit: "m", of: (s) => s.h + phys("motion.projectileHeight", { v0: s.v, theta: s.angle }) },
      vi: { label: "Speed at the ground", unit: "m/s", of: (s) => phys("motion.impactSpeed", { v0: s.v, h: s.h }) },
      vy: { label: "Vertical velocity now", unit: "m/s", of: (s, f) => f?.[3] ?? s.v * Math.sin(s.angle), signs: ["up", "down"] },
      vx: { label: "Horizontal velocity now", unit: "m/s", of: (s, f) => f?.[2] ?? s.v * Math.cos(s.angle) },
    },
    shows: { velocity: "Velocity parts", forces: "Force on the ball" },
    track: (s) => { const T = flight(s), n = 120, vx = s.v * Math.cos(s.angle), vy = s.v * Math.sin(s.angle); return { frames: Array.from({ length: n + 1 }, (_, i) => { const t = (T * i) / n; return [vx * t, Math.max(0, s.h + vy * t - 0.5 * g * t * t), vx, vy - g * t]; }), dt: T / n, play: Math.min(5, Math.max(1, T)) }; },
    sketch: "path",
    describe: (s) => { const T = flight(s); return `A ${say(s.m, "kg", 2)} ball leaves ${s.h ? `${say(s.h, "m")} up` : "the ground"} at ${say(s.v, "m/s")}, ${say(s.angle, "deg", 2)} above level. It rises to ${say(s.h + phys("motion.projectileHeight", { v0: s.v, theta: s.angle }), "m")} and lands ${say(T * s.v * Math.cos(s.angle), "m")} away after ${say(T, "s")}.`; },
    scaleNote: "The ball is drawn larger than life. The model leaves out air.",
  },
  {
    id: "cart",
    area: "motion",
    title: "Cart on a straight track",
    use: "A cart with a starting velocity and a steady acceleration, drawn with its position and velocity graphs. Kinematics, reading motion graphs, negative velocity and acceleration, 'negative acceleration means slowing down'.",
    params: {
      v0: { label: "Starting velocity", unit: "m/s", min: -10, max: 10, step: 0.5, value: 4 },
      a: { label: "Acceleration", unit: "m/s^2", min: -5, max: 5, step: 0.1, value: -1 },
      t: { label: "Time", unit: "s", min: 1, max: 10, step: 0.5, value: 6 },
    },
    readouts: {
      v: { label: "Velocity at the end", unit: "m/s", of: (s) => phys("motion.finalVelocity", s), signs: ["to the right", "to the left"] },
      dx: { label: "Displacement", unit: "m", of: (s) => phys("motion.displacement", s), signs: ["to the right", "to the left"] },
      now: { label: "Velocity now", unit: "m/s", of: (s, f) => f?.[1] ?? s.v0, signs: ["to the right", "to the left"] },
    },
    shows: { vt: "Velocity graph", xt: "Position graph", velocity: "Velocity arrow" },
    track: (s) => ({ frames: Array.from({ length: 151 }, (_, i) => { const t = (s.t * i) / 150; return [s.v0 * t + 0.5 * s.a * t * t, s.v0 + s.a * t, t]; }), dt: s.t / 150, play: Math.min(6, s.t) }),
    describe: (s) => `A cart starts at ${say(Math.abs(s.v0), "m/s")} ${s.v0 < 0 ? "to the left" : "to the right"} with an acceleration of ${say(s.a, "m/s^2")}. After ${say(s.t, "s")} its velocity is ${say(s.v0 + s.a * s.t, "m/s")} and it is ${say(phys("motion.displacement", s), "m")} from the start. Right is positive.`,
  },
  {
    id: "circle",
    area: "motion",
    title: "Ball on a string",
    use: "A ball swung in a level circle, with the choice to cut the string partway. Centripetal force and acceleration, velocity along the tangent. Suits 'an outward force acts' and 'it flies straight outward when released'.",
    params: {
      v: { label: "Speed", unit: "m/s", min: 0.5, max: 15, step: 0.1, value: 4 },
      r: { label: "Length of the string", unit: "m", min: 0.2, max: 3, step: 0.05, value: 1 },
      m: { label: "Mass of the ball", unit: "kg", min: 0.05, max: 2, step: 0.05, value: 0.2 },
      cut: { label: "String", unit: "", min: 0, max: 1, step: 1, value: 0, options: ["holds", "is cut"] },
    },
    readouts: {
      F: { label: "Pull of the string", unit: "N", of: (s, f) => (f?.[4] ? 0 : phys("motion.centripetalForce", s)) },
      a: { label: "Acceleration", unit: "m/s^2", of: (s, f) => (f?.[4] ? 0 : phys("motion.centripetalAcceleration", s)) },
      T: { label: "Time for one turn", unit: "s", of: (s) => (2 * Math.PI * s.r) / s.v },
    },
    shows: { forces: "Pull of the string", velocity: "Velocity" },
    track: (s) => {
      const w = s.v / s.r, T = (2 * Math.PI) / w, n = 240, turns = 2, at = 1.125 * T;
      const place = (t: number) => { const a = w * t; return [s.r * Math.cos(a), s.r * Math.sin(a), -s.v * Math.sin(a), s.v * Math.cos(a), 0]; };
      const c = place(at);
      return { frames: Array.from({ length: n + 1 }, (_, i) => { const t = (turns * T * i) / n; return !s.cut || t < at ? place(t) : [c[0] + c[2] * (t - at), c[1] + c[3] * (t - at), c[2], c[3], 1]; }), dt: (turns * T) / n, play: Math.min(8, Math.max(2.5, turns * T)) };
    },
    describe: (s) => `Seen from above, a ${say(s.m, "kg", 2)} ball moves at ${say(s.v, "m/s")} in a circle of radius ${say(s.r, "m")}. The string pulls it inward with ${say(phys("motion.centripetalForce", s), "N")}.${s.cut ? " When the string is cut, the ball carries on in a straight line along the tangent." : ""}`,
    scaleNote: "Seen from above. Gravity and air are left out.",
  },
  {
    id: "track",
    area: "energy",
    title: "Cart on a hill track",
    use: "A cart released from rest at height h rolls through a dip and up a second hill of height H, with energy bars. Conservation of energy, kinetic and potential energy, heat from friction. Suits 'energy is used up' and 'a heavier cart goes faster'.",
    params: {
      h: { label: "Starting height", unit: "m", min: 1, max: 20, step: 0.5, value: 12 },
      H: { label: "Height of the second hill", unit: "m", min: 0, max: 20, step: 0.5, value: 8 },
      m: { label: "Mass of the cart", unit: "kg", min: 0.5, max: 50, step: 0.5, value: 2 },
      f: { label: "Friction force", unit: "N", min: 0, max: 10, step: 0.1, value: 0 },
    },
    readouts: {
      v: { label: "Speed now", unit: "m/s", of: (s, f) => Math.abs(f?.[2] ?? 0) },
      vb: { label: "Speed at the bottom, without friction", unit: "m/s", of: (s) => phys("energy.speedFromHeight", { v0: 0, h: s.h }) },
      Eg: { label: "Potential energy", unit: "J", of: (s, f) => s.m * g * (f?.[1] ?? s.h) },
      Ek: { label: "Kinetic energy", unit: "J", of: (s, f) => Ek(s.m, f?.[2] ?? 0) },
      heat: { label: "Heat from friction", unit: "J", of: (s, f) => s.f * (f?.[3] ?? 0) },
    },
    shows: { bars: "Energy bars" },
    track: (s) => {
      // Moves along the track in small steps. The speed comes from the energy left, so nothing drifts.
      const frames: number[][] = [[0, s.h, 0, 0]], dt = 0.004, E = s.m * g * s.h;
      let x = 0.01, v = 0.02, way = 1, gone = 0;
      for (let i = 1; i < 6000 && frames.length < 500; i++) {
        const y = trackY(s, x), dy = (trackY(s, x + 1e-4) - trackY(s, x - 1e-4)) / 2e-4, ds = v * dt, dx = (way * ds) / Math.hypot(1, dy);
        x += dx; gone += ds;
        const left = E - s.m * g * trackY(s, x) - s.f * gone;
        if (left <= 0) { if (Math.abs(dy) * s.m * g <= s.f || i < 50) { frames.push([x, y, 0, gone]); break; } way = dy > 0 ? -1 : 1; v = 0.02; } else v = Math.max(0.02, Math.sqrt((2 * left) / s.m));
        const over = x >= SPAN || x <= 0;
        if (i % 12 === 0 || over) frames.push([Math.min(x, SPAN), trackY(s, x), way * v, gone]);
        if (over) break;
      }
      return { frames, dt: dt * 12, play: Math.min(8, Math.max(2, frames.length * dt * 12)) };
    },
    describe: (s) => { const f = (motionSims.find((t) => t.id === "track")!.track!(s)).frames.at(-1)!; return `A ${say(s.m, "kg")} cart is released from rest ${say(s.h, "m")} up. It rolls through a dip toward a hill ${say(s.H, "m")} high, with ${s.f ? `${say(s.f, "N", 2)} of friction` : "no friction"}. ${f[0] >= SPAN ? `It gets over the hill at ${say(Math.abs(f[2]), "m/s")}.` : "It doesn't get over the hill."}`; },
    scaleNote: "The cart is drawn larger than life.",
  },
  {
    id: "collision",
    area: "energy",
    title: "Two carts collide",
    use: "Two carts meet on a level track, from sticking together to a perfect bounce. Conservation of momentum, elastic and inelastic collisions, impulse, equal and opposite forces. Suits 'the bigger cart pushes harder' and 'momentum is lost when they stop'.",
    params: {
      m1: { label: "Mass of the left cart", unit: "kg", min: 0.5, max: 10, step: 0.5, value: 4 },
      m2: { label: "Mass of the right cart", unit: "kg", min: 0.5, max: 10, step: 0.5, value: 1 },
      v1: { label: "Velocity of the left cart", unit: "m/s", min: -5, max: 10, step: 0.5, value: 3 },
      v2: { label: "Velocity of the right cart", unit: "m/s", min: -10, max: 5, step: 0.5, value: 0 },
      e: { label: "Bounciness (0 sticks, 1 is a perfect bounce)", unit: "", min: 0, max: 1, step: 0.05, value: 1 },
    },
    readouts: {
      p: { label: "Total momentum", unit: "kg*m/s", of: (s) => phys("energy.momentum", { m: s.m1, v: s.v1 }) + phys("energy.momentum", { m: s.m2, v: s.v2 }), signs: ["to the right", "to the left"] },
      v1f: { label: "Left cart afterwards", unit: "m/s", of: (s) => (s.v1 > s.v2 ? after(s).v1 : s.v1), signs: ["to the right", "to the left"] },
      v2f: { label: "Right cart afterwards", unit: "m/s", of: (s) => (s.v1 > s.v2 ? after(s).v2 : s.v2), signs: ["to the right", "to the left"] },
      J: { label: "Impulse on each cart", unit: "N*s", of: (s) => (s.v1 > s.v2 ? Math.abs(s.m2 * (after(s).v2 - s.v2)) : 0) },
      lost: { label: "Kinetic energy turned to heat and sound", unit: "J", of: (s) => { const a = after(s); return s.v1 > s.v2 ? Math.max(0, Ek(s.m1, s.v1) + Ek(s.m2, s.v2) - Ek(s.m1, a.v1) - Ek(s.m2, a.v2)) : 0; } },
    },
    shows: { velocity: "Velocity", bars: "Momentum bars" },
    track: (s) => {
      const a = after(s), meet = s.v1 > s.v2, gap = 4, hit = meet ? gap / (s.v1 - s.v2) : 2, T = hit + (meet ? Math.min(hit, 2.6 / Math.max(0.1, Math.abs(a.v1), Math.abs(a.v2))) : 0), n = 180;
      return { frames: Array.from({ length: n + 1 }, (_, i) => { const t = (T * i) / n, k = Math.min(t, hit), r = meet ? Math.max(0, t - hit) : 0, late = meet ? k : t; return [-gap / 2 + s.v1 * late + a.v1 * r, gap / 2 + s.v2 * late + a.v2 * r, r > 0 ? a.v1 : s.v1, r > 0 ? a.v2 : s.v2]; }), dt: T / n, play: 4 };
    },
    describe: (s) => { const a = after(s); return s.v1 <= s.v2 ? "The carts never meet, because the left cart isn't catching up." : `A ${say(s.m1, "kg", 2)} cart at ${say(s.v1, "m/s")} meets a ${say(s.m2, "kg", 2)} cart at ${say(s.v2, "m/s")}. Afterwards the left cart moves at ${say(a.v1, "m/s")} and the right cart at ${say(a.v2, "m/s")}. Total momentum stays at ${say(s.m1 * s.v1 + s.m2 * s.v2, "kg*m/s")}. Right is positive.`; },
  },
  {
    id: "spring",
    area: "energy",
    title: "Mass on a spring",
    use: "A mass pulled aside on a spring and let go, with its position graph. Simple harmonic motion, Hooke's law, period, elastic energy. Suits 'a bigger stretch takes longer'.",
    params: {
      A: { label: "Starting stretch", unit: "cm", min: 1, max: 50, step: 1, value: 20 },
      m: { label: "Mass", unit: "kg", min: 0.1, max: 10, step: 0.1, value: 1 },
      ks: { label: "Spring stiffness", unit: "N/m", min: 5, max: 500, step: 5, value: 50 },
    },
    readouts: {
      T: { label: "Time for one swing", unit: "s", of: (s) => phys("energy.springPeriod", s) },
      F: { label: "Greatest pull of the spring", unit: "N", of: (s) => phys("motion.springForce", { ks: s.ks, x: s.A }) },
      vm: { label: "Greatest speed", unit: "m/s", of: (s) => s.A * Math.sqrt(s.ks / s.m) },
      Ee: { label: "Spring energy now", unit: "J", of: (s, f) => phys("energy.elastic", { ks: s.ks, x: Math.abs(f?.[0] ?? s.A) }) },
      Ek: { label: "Kinetic energy now", unit: "J", of: (s, f) => Ek(s.m, f?.[1] ?? 0) },
    },
    shows: { forces: "Pull of the spring", velocity: "Velocity", graph: "Position graph" },
    track: (s) => { const w = Math.sqrt(s.ks / s.m), T = 5, n = 300; return { frames: Array.from({ length: n + 1 }, (_, i) => { const t = (T * i) / n; return [s.A * Math.cos(w * t), -s.A * w * Math.sin(w * t), t]; }), dt: T / n, play: 5 }; },
    describe: (s) => `A ${say(s.m, "kg", 2)} mass is pulled ${say(s.A, "cm", 2)} aside on a spring of stiffness ${say(s.ks, "N/m")} and let go. It swings back and forth once every ${say(phys("energy.springPeriod", s), "s")}.`,
    scaleNote: "The surface has no friction.",
  },
];

function flight(s: SI) {
  const vy = s.v * Math.sin(s.angle);
  return Math.max(1e-6, (vy + Math.sqrt(vy * vy + 2 * g * s.h)) / g);
}
export const flightTime = flight;
