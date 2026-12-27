import { CONST, electricField, electricPotential, forceOn, formatNumber, formatQuantity, len } from "@/lib/physics";
import { phys, type SI, type Template } from "./types";

const PARTICLES = ["electron", "proton"];
export const particle = (kind: number) => (kind === 0 ? { q: -CONST.e.value, m: CONST.me.value, name: "electron" } : { q: CONST.e.value, m: CONST.mp.value, name: "proton" });
const sign = (q: number) => (q > 0 ? "positive" : q < 0 ? "negative" : "neutral");
export const pair = (s: SI) => [{ x: 0, y: 0, q: s.q1 }, { x: s.d, y: 0, q: s.q2 }];

export const electricitySims: Template[] = [
  {
    id: "charges",
    area: "electricity",
    title: "Two charges",
    use: "Two point charges on a line, q1 at x = 0 and q2 at x = d, with a probe at (x, y) that can be dragged. Coulomb's law, force pairs, electric field, superposition, zero-field points, potential, equipotentials. Learners can draw both force arrows before the reveal.",
    params: {
      q1: { label: "Left charge", unit: "uC", min: -10, max: 10, step: 0.5, value: 4 },
      q2: { label: "Right charge", unit: "uC", min: -10, max: 10, step: 0.5, value: 1 },
      d: { label: "Distance between them", unit: "cm", min: 10, max: 100, step: 1, value: 60 },
      x: { label: "Probe, left to right", unit: "cm", min: -25, max: 125, step: 1, value: 30 },
      y: { label: "Probe, up and down", unit: "cm", min: -40, max: 40, step: 1, value: 25 },
    },
    readouts: {
      F: { label: "Force on each charge", unit: "N", of: (s) => phys("electricity.force", { q1: s.q1, q2: s.q2, r: s.d }) },
      E: { label: "Field at the probe", unit: "N/C", of: (s) => len(electricField(pair(s), s as never)) },
      Ex: { label: "Field along the line", unit: "N/C", of: (s) => electricField(pair(s), s as never).x, signs: ["to the right", "to the left"] },
      V: { label: "Potential at the probe", unit: "V", of: (s) => electricPotential(pair(s), s as never) },
    },
    shows: { forces: "Force arrows", field: "Field arrows", lines: "Field lines", potential: "Equipotentials", probe: "Probe" },
    world: { x0: -0.8, x1: 0.8, y0: -0.45, y1: 0.45 },
    mid: (s) => s.d / 2,
    sketch: "arrows",
    describe: (s) => {
      const how = s.q1 * s.q2 === 0 ? "One charge is zero, so there is no force" : `They ${s.q1 * s.q2 > 0 ? "push each other apart" : "pull each other together"} with ${formatQuantity(phys("electricity.force", { q1: s.q1, q2: s.q2, r: s.d }), "N")} each`;
      const one = (q: number, side: string) => (q ? `a ${sign(q)} charge of ${formatQuantity(q, "uC", 2)} on the ${side}` : `no charge on the ${side}`);
      return `There is ${one(s.q1, "left")} and ${one(s.q2, "right")}, ${formatQuantity(s.d, "cm", 2)} apart. ${how}.`.replace(/, [^,]*apart(?=\. One charge is zero)/, "");
    },
    scaleNote: "The charges are drawn larger than life. Arrow lengths follow the size of each force up to a limit.",
  },
  {
    id: "neutral-can",
    area: "electricity",
    title: "Charged rod and a neutral can",
    use: "A charged rod held near a neutral metal can. Charge inside the metal shifts and the can rolls toward the rod for either sign. Conductors, polarization, induction, 'attracted means charged' misconception.",
    params: {
      q: { label: "Charge on the rod", unit: "nC", min: -100, max: 100, step: 5, value: -60 },
      d: { label: "Distance to the can's centre", unit: "cm", min: 8, max: 40, step: 0.5, value: 14 },
      R: { label: "Radius of the can", unit: "cm", min: 2, max: 6, step: 0.5, value: 4 },
    },
    readouts: {
      F: { label: "Force on the can", unit: "mN", of: (s) => phys("electricity.neutralAttraction", s), signs: ["away from the rod", "toward the rod"] },
      net: { label: "Total charge on the can", unit: "nC", of: () => 0 },
    },
    shows: { charges: "Charges in the metal", forces: "Force arrow" },
    track: (s) => {
      // The can rolls from rest, with the pull worked out again at each step.
      const m = 0.015, dt = 0.01, frames: number[][] = [];
      let d = s.d, v = 0;
      for (let i = 0; i < 400; i++) {
        frames.push([d]);
        if (d <= s.R * 1.35 || s.q === 0) continue;
        v += (Math.abs(phys("electricity.neutralAttraction", { ...s, d })) / (1.5 * m)) * dt;
        d = Math.max(s.R * 1.35, d - v * dt);
      }
      return { frames, dt, play: 4 };
    },
    describe: (s) => (s.q === 0 ? "The rod has no charge, so the neutral can stays still." : `A ${sign(s.q)} rod is held ${formatQuantity(s.d, "cm", 2)} from the centre of a neutral metal can. ${s.q < 0 ? "Positive" : "Negative"} charge gathers on the near side and the can is pulled toward the rod with ${formatQuantity(Math.abs(phys("electricity.neutralAttraction", s)), "mN", 2)}.`),
    scaleNote: "The can is modelled as a metal sphere, and it rolls without friction losses.",
  },
  {
    id: "release",
    area: "electricity",
    title: "Released between plates",
    use: "An electron or proton released from rest midway between two charged plates, high potential on the left. Electric potential, potential energy, which way each sign moves, uniform field, energy ΔE = qΔV.",
    params: {
      kind: { label: "Particle", unit: "", min: 0, max: 1, step: 1, value: 1, options: PARTICLES },
      V: { label: "Voltage across the plates", unit: "V", min: 0, max: 1000, step: 10, value: 200 },
      d: { label: "Gap between the plates", unit: "cm", min: 1, max: 10, step: 0.5, value: 4 },
    },
    readouts: {
      E: { label: "Field between the plates", unit: "N/C", of: (s) => phys("electricity.plateField", s) },
      v: { label: "Speed at the plate", unit: "km/s", of: (s) => phys("electricity.speedThroughVoltage", { q: CONST.e.value, V: s.V / 2, m: particle(s.kind).m }) },
      K: { label: "Kinetic energy at the plate", unit: "eV", of: (s) => (CONST.e.value * s.V) / 2 },
      dE: { label: "Change in potential energy", unit: "eV", of: (s) => phys("electricity.energyChange", { q: particle(s.kind).q, dV: (s.kind === 0 ? 1 : -1) * (s.V / 2) }), signs: ["gained", "lost"] },
      t: { label: "Time to reach the plate", unit: "ns", of: (s) => (s.V === 0 ? Infinity : Math.sqrt(s.d / phys("electricity.plateAcceleration", { q: CONST.e.value, V: s.V, m: particle(s.kind).m, d: s.d }))) },
    },
    shows: { field: "Field arrows", potential: "Equipotentials", forces: "Force arrow" },
    track: (s) => {
      const p = particle(s.kind), a = s.V === 0 ? 0 : (p.q * s.V) / s.d / p.m;
      const T = a === 0 ? 1 : Math.sqrt(s.d / Math.abs(a)), n = 120;
      return { frames: Array.from({ length: n + 1 }, (_, i) => { const t = (T * i) / n; return [s.d / 2 + 0.5 * a * t * t, a * t]; }), dt: T / n, play: 2.5 };
    },
    describe: (s) => {
      const p = particle(s.kind);
      return s.V === 0 ? `A ${p.name} sits still between two plates at the same potential.` : `A ${p.name} is released from rest halfway between two plates ${formatQuantity(s.d, "cm", 2)} apart. The left plate is ${formatNumber(s.V, 3)} V higher. The ${p.name} speeds up toward the ${p.q > 0 ? "right, to lower" : "left, to higher"} potential.`;
    },
    scaleNote: "The particle is drawn far larger than life and slowed down by a huge factor.",
  },
  {
    id: "plates",
    area: "electricity",
    title: "Crossing between plates",
    use: "An electron or proton enters sideways between two horizontal plates, top plate positive. Learners sketch the path first. Projectile-like parabola, a = qE/m, deflection, exit angle.",
    params: {
      kind: { label: "Particle", unit: "", min: 0, max: 1, step: 1, value: 0, options: PARTICLES },
      V: { label: "Voltage, top plate higher", unit: "V", min: -400, max: 400, step: 5, value: 200 },
      v: { label: "Entry speed", unit: "Mm/s", min: 0.2, max: 30, step: 0.1, value: 20 },
      L: { label: "Plate length", unit: "cm", min: 2, max: 10, step: 0.5, value: 4 },
      d: { label: "Gap between the plates", unit: "cm", min: 1, max: 5, step: 0.5, value: 2 },
    },
    readouts: {
      y: { label: "Deflection at the end of the plates", unit: "mm", of: (s) => deflect(s).y, signs: ["up", "down"] },
      angle: { label: "Exit angle", unit: "deg", of: (s) => deflect(s).angle, signs: ["up", "down"] },
      t: { label: "Time between the plates", unit: "ns", of: (s) => phys("electricity.plateTime", s) },
      E: { label: "Field between the plates", unit: "N/C", of: (s) => Math.abs(s.V) / s.d },
    },
    shows: { field: "Field arrows", forces: "Force arrow", velocity: "Velocity parts" },
    track: (s) => {
      const p = particle(s.kind), a = (p.q * -s.V) / s.d / p.m, T = (s.L / s.v) * 1.5, n = 150, frames: number[][] = [];
      let hit = false;
      for (let i = 0; i <= n; i++) {
        const t = (T * i) / n, tin = Math.min(t, s.L / s.v), y = 0.5 * a * tin * tin + a * tin * (t - tin);
        if (tin === t && Math.abs(y) > s.d / 2) hit = true;
        frames.push(hit ? frames.at(-1)! : [s.v * t, y, s.v, a * tin]);
      }
      return { frames, dt: T / n, play: 3 };
    },
    sketch: "path",
    describe: (s) => {
      const p = particle(s.kind), y = deflect(s).y;
      return `${p.name === "electron" ? "An electron" : "A proton"} enters at ${formatQuantity(s.v, "m/s", 2)} between plates ${formatQuantity(s.L, "cm", 2)} long and ${formatQuantity(s.d, "cm", 2)} apart, with ${formatNumber(Math.abs(s.V), 3)} V across them and the ${s.V >= 0 ? "top" : "bottom"} plate positive. ${s.V === 0 ? "It goes straight." : Math.abs(y) > s.d / 2 ? `It curves ${y > 0 ? "up" : "down"} and hits a plate.` : `It curves ${y > 0 ? "up" : "down"} by ${formatQuantity(Math.abs(y), "mm")} and then goes straight.`}`;
    },
    scaleNote: "The particle is drawn far larger than life and slowed down by a huge factor.",
  },
  {
    id: "millikan",
    area: "electricity",
    title: "Oil drop between plates",
    use: "Millikan's oil drop. Adjust the voltage until a charged drop hangs still, then work out its charge. Balanced forces, q = mgd/V, charge comes in whole steps. Good for experiments where the hidden value is n, the number of extra electrons.",
    params: {
      V: { label: "Voltage across the plates", unit: "V", min: 0, max: 1000, step: 1, value: 0 },
      n: { label: "Extra electrons on the drop", unit: "", min: 1, max: 8, step: 1, value: 3 },
      m: { label: "Mass of the drop", unit: "pg", min: 0.2, max: 4, step: 0.02, value: 0.98 },
      d: { label: "Gap between the plates", unit: "cm", min: 0.5, max: 3, step: 0.1, value: 1.5 },
    },
    readouts: {
      net: { label: "Net force on the drop", unit: "N", of: (s) => s.m * phys("electricity.dropAcceleration", { q: s.n * CONST.e.value, V: s.V, m: s.m, d: s.d }), signs: ["up", "down"] },
      Vb: { label: "Balancing voltage", unit: "V", found: "V", of: (s) => phys("electricity.balancingVoltage", { m: s.m, d: s.d, q: s.n * CONST.e.value }) },
      q: { label: "Charge on the drop", unit: "C", of: (s) => s.n * CONST.e.value },
    },
    shows: { forces: "Force arrows", field: "Field arrows" },
    track: (s) => {
      // Air drag makes a tiny drop drift at a steady speed, so the picture shows drift, not free fall.
      const a = phys("electricity.dropAcceleration", { q: s.n * CONST.e.value, V: s.V, m: s.m, d: s.d }) / CONST.g.value;
      return { frames: Array.from({ length: 200 }, (_, i) => [Math.max(-0.46, Math.min(0.46, a * i * 0.004))]), dt: 0.02, play: 4 };
    },
    describe: (s) => {
      const a = phys("electricity.dropAcceleration", { q: s.n * CONST.e.value, V: s.V, m: s.m, d: s.d });
      return `A negatively charged oil drop hangs between plates ${formatQuantity(s.d, "cm", 2)} apart with ${formatNumber(s.V, 3)} V across them. ${Math.abs(a) < 0.1 ? "The upward electric force balances gravity, so it hangs still." : a > 0 ? "The electric force is larger than gravity, so it drifts up." : "Gravity is larger than the electric force, so it drifts down."}`;
    },
    scaleNote: "A real drop is about a thousandth of a millimetre wide.",
  },
  {
    id: "electroscope",
    area: "electricity",
    title: "Charging an electroscope",
    use: "A metal knob joined to two light leaves. Step through charging it by contact or by induction with a negative or positive rod and a ground wire, and watch the electrons move. Conductors, conservation of charge, contact, induction, grounding, 'positive charges move' misconception.",
    params: {
      rod: { label: "Rod", unit: "", min: 0, max: 1, step: 1, value: 0, options: ["negative", "positive"] },
      way: { label: "Charge it by", unit: "", min: 0, max: 1, step: 1, value: 0, options: ["contact", "induction"] },
      step: { label: "Step", unit: "", min: 0, max: 4, step: 1, value: 0 },
    },
    readouts: {
      net: { label: "Charge on the electroscope", unit: "nC", of: (s) => scopeAt(s, 1).net, signs: ["positive", "negative"] },
      n: { label: "Electrons on the electroscope", unit: "", of: (s) => -scopeAt(s, 1).net / CONST.e.value, signs: ["extra", "missing"] },
      leaves: { label: "Angle between the leaves", unit: "deg", of: (s) => leafAngle(scopeAt(s, 1).leaf) },
    },
    shows: { charges: "Charges in the metal" },
    track: (s) => ({ frames: Array.from({ length: 61 }, (_, i) => [s.step ? i / 60 : 1]), dt: 1 / 60, play: 2.4, settles: true }),
    describe: (s) => {
      const now = scopeAt(s, 1), net = Math.abs(now.net) < 1e-15 ? "The electroscope is neutral overall" : `The electroscope has ${formatQuantity(Math.abs(now.net), "nC", 2)} of ${sign(now.net)} charge`;
      return `${scopeCaption(s)} ${net}, and its leaves ${leafAngle(now.leaf) > 0.01 ? `stand ${formatQuantity(leafAngle(now.leaf), "deg", 2)} apart` : "hang together"}.`;
    },
    scaleNote: "A simple model. The metal case shields the leaves from the rod, and a fifth of the rod's charge crosses on contact.",
  },
  {
    id: "three-charges",
    area: "electricity",
    title: "Three charges",
    use: "Charges A, B and C, dragged anywhere in a plane, with live force arrows. Net force from two others, forces in a line and in two dimensions, components, force pairs, the place where a third charge feels no net force.",
    params: {
      q1: { label: "Charge A", unit: "uC", min: -10, max: 10, step: 0.5, value: 4 },
      q2: { label: "Charge B", unit: "uC", min: -10, max: 10, step: 0.5, value: -3 },
      q3: { label: "Charge C", unit: "uC", min: -10, max: 10, step: 0.5, value: 2 },
      d: { label: "Distance from A to B", unit: "cm", min: 10, max: 120, step: 1, value: 80, drag: "charge B" },
      x: { label: "Charge C, right of A", unit: "cm", min: -30, max: 130, step: 1, value: 40, drag: "charge C" },
      y: { label: "Charge C, above A", unit: "cm", min: -55, max: 55, step: 1, value: 35, drag: "charge C" },
    },
    readouts: {
      A: { label: "Net force on A", unit: "N", of: (s) => len(forcesOn(s)[0]) },
      B: { label: "Net force on B", unit: "N", of: (s) => len(forcesOn(s)[1]) },
      C: { label: "Net force on C", unit: "N", of: (s) => len(forcesOn(s)[2]) },
      Cx: { label: "Force on C, across", unit: "N", of: (s) => forcesOn(s)[2].x, signs: ["to the right", "to the left"] },
      Cy: { label: "Force on C, up or down", unit: "N", of: (s) => forcesOn(s)[2].y, signs: ["up", "down"] },
    },
    shows: { forces: "Net force on each charge", parts: "Separate forces on C", distances: "Distances" },
    world: { x0: -0.4, x1: 1.4, y0: -0.65, y1: 0.65 },
    describe: (s) => {
      const f = forcesOn(s), way = (v: { x: number; y: number }) => (len(v) < 1e-9 ? "no net force" : `${formatQuantity(len(v), "N")} ${[Math.abs(v.x) > 0.05 * len(v) ? (v.x > 0 ? "right" : "left") : "", Math.abs(v.y) > 0.05 * len(v) ? (v.y > 0 ? "up" : "down") : ""].filter(Boolean).join(" and ")}`);
      const at = `${formatQuantity(Math.abs(s.x), "cm", 3)} ${s.x < 0 ? "left" : "right"} of A${s.y ? ` and ${formatQuantity(Math.abs(s.y), "cm", 3)} ${s.y > 0 ? "above" : "below"} it` : ""}`;
      return `A is ${formatQuantity(s.q1, "uC", 2)}. B is ${formatQuantity(s.q2, "uC", 2)}, ${formatQuantity(s.d, "cm", 3)} to the right of A. C is ${formatQuantity(s.q3, "uC", 2)}, ${at}. Net forces: ${["A", "B", "C"].map((n, i) => `${n} ${way(f[i])}`).join(", ")}.`;
    },
    scaleNote: "The charges are drawn larger than life. Arrow lengths follow the size of each force up to a limit.",
  },
  {
    id: "plate-potential",
    area: "electricity",
    title: "A point between plates",
    use: "Two charged plates with a movable point between them. The field is the same everywhere while the potential changes evenly, E = V/d, and the energy of a test charge there is qV. Suits 'high potential means strong field'.",
    params: {
      V: { label: "Voltage across the plates", unit: "V", min: 0, max: 1000, step: 10, value: 300 },
      d: { label: "Gap between the plates", unit: "cm", min: 1, max: 10, step: 0.5, value: 5 },
      q: { label: "Test charge", unit: "nC", min: -10, max: 10, step: 1, value: 2 },
      x: { label: "Distance from the 0 V plate", unit: "%", min: 0, max: 100, step: 1, value: 40, drag: "point" },
    },
    readouts: {
      E: { label: "Field at the point", unit: "N/C", of: (s) => phys("electricity.plateField", s) },
      Vp: { label: "Potential at the point", unit: "V", of: (s) => s.V * s.x },
      Ee: { label: "Potential energy of the charge", unit: "uJ", of: (s) => phys("electricity.energyAtPoint", { q: s.q, V: s.V * s.x }) },
      F: { label: "Force on the charge", unit: "uN", of: (s) => phys("electricity.forceFromField", { q: s.q, E: s.V / s.d }), signs: ["toward the 0 V plate", "toward the high plate"] },
    },
    shows: { field: "Field arrows", potential: "Equipotentials", forces: "Force on the charge" },
    describe: (s) => `The left plate is at ${formatNumber(s.V, 3)} V and the right plate is at 0 V, ${formatQuantity(s.d, "cm", 2)} apart. The field is ${formatQuantity(s.V / s.d, "N/C")} to the right everywhere between them. At the point, the potential is ${formatQuantity(s.V * s.x, "V")}, so a charge of ${formatQuantity(s.q, "nC", 2)} has ${formatQuantity(s.q * s.V * s.x, "uJ")} of potential energy.`,
    scaleNote: "The gap is stretched to fill the picture.",
  },
];

const three = (s: SI) => [{ x: 0, y: 0, q: s.q1 }, { x: s.d, y: 0, q: s.q2 }, { x: s.x, y: s.y, q: s.q3 }];
/** The net force on A, B and C. */
export const forcesOn = (s: SI) => three(s).map((_, i) => forceOn(three(s), i));

/** The electroscope's knob and leaves are two equal spheres joined by a wire. */
const SCOPE = { size: 0.02, near: 1 / 0.1, rod: 6e-8 };
/** What each step does: the rod's nearness before and after, the total charge before and after, and whether it is grounded. */
function scopeStep(s: SI, step: number) {
  const Q = (s.rod ? 1 : -1) * SCOPE.rod, shared = 0.2 * Q, induced = phys("electricity.inducedCharge", { q: Q, R: SCOPE.size, d: 1 / SCOPE.near });
  return [
    [{ near: 0, net: 0 }, { near: 1, net: 0 }, { near: 1, net: shared, touch: true }, { near: 0, net: shared }, { near: 0, net: 0, ground: true }],
    [{ near: 0, net: 0 }, { near: 1, net: 0 }, { near: 1, net: induced, ground: true }, { near: 1, net: induced }, { near: 0, net: induced }],
  ][s.way][step] as { near: number; net: number; touch?: boolean; ground?: boolean };
}
/** The electroscope part of the way through its current step, from 0 to 1. */
export function scopeAt(s: SI, part: number) {
  const to = scopeStep(s, s.step), from = s.step ? scopeStep(s, s.step - 1) : to, Q = (s.rod ? 1 : -1) * SCOPE.rod;
  const mix = (a: number, b: number) => a + (b - a) * part, near = mix(from.near, to.near) * SCOPE.near, net = mix(from.net, to.net);
  // One potential: Q/d + knob/a = leaf/a, and knob + leaf = net. The case keeps the rod's field off the leaves.
  const pull = Q * near * SCOPE.size;
  return { Q, near, net, knob: (net - pull) / 2, leaf: (net + pull) / 2, touch: !!to.touch, ground: !!to.ground };
}
/** Two light leaves, 5 cm long and 0.02 g each, share the charge and hang where weight balances the push between them. */
export function leafAngle(q: number): number {
  const L = 0.05, w = 2e-5 * CONST.g.value, push = (CONST.k.value * (q / 2) ** 2) / (4 * L * L);
  let lo = 0, hi = Math.PI / 2;
  for (let i = 0; i < 50; i++) { const a = (lo + hi) / 2; if (Math.tan(a) * Math.sin(a) ** 2 * w < push) lo = a; else hi = a; }
  return lo < 1e-9 ? 0 : 2 * lo;
}
/** One plain sentence for the current step. */
export function scopeCaption(s: SI): string {
  const neg = !s.rod;
  return [
    ["The rod is far away.", `The rod comes near. Electrons move ${neg ? "down to the leaves" : "up to the knob"}.`, `The rod touches. Electrons cross ${neg ? "from the rod to the knob" : "from the knob to the rod"}.`, "The rod is taken away.", `A ground wire touches it. Electrons flow ${neg ? "out to the ground" : "in from the ground"}.`],
    ["The rod is far away.", `The rod comes near. Electrons move ${neg ? "down to the leaves" : "up to the knob"}.`, `A ground wire is added. Electrons flow ${neg ? "out to the ground" : "in from the ground"}.`, "The ground wire is removed. The rod stays.", "The rod is taken away. The charge spreads out."],
  ][s.way][s.step];
}

function deflect(s: SI) {
  const p = particle(s.kind), up = Math.sign(p.q * -s.V) || 1;
  const a = { q: CONST.e.value, V: Math.abs(s.V), L: s.L, m: p.m, d: s.d, v: s.v };
  return { y: up * phys("electricity.plateDeflection", a), angle: up * phys("electricity.plateAngle", a) };
}
