import { CONST, formatNumber, formatQuantity } from "@/lib/physics";
import { particle } from "./electricity";
import { phys, type SI, type Template } from "./types";

const say = (v: number, unit: string, digits = 3) => formatQuantity(v, unit, digits);
const e = CONST.e.value;

export function solveCircuit(s: SI) {
  if (s.kind === 0) { const I = phys("circuits.seriesCurrent", s); return { I, I1: I, I2: I, V1: I * s.R1, V2: I * s.R2 }; }
  return { I: phys("circuits.parallelCurrent", s), I1: s.V / s.R1, I2: s.V / s.R2, V1: s.V, V2: s.V };
}
/** Radius and turning time in a magnetic field, for a positive or negative particle. */
export const turning = (s: SI) => { const p = particle(s.kind); return { ...p, r: phys("magnetism.circleRadius", { m: p.m, v: s.v, q: e, B: Math.abs(s.B) || 1e-9 }), T: phys("magnetism.circlePeriod", { m: p.m, q: e, B: Math.abs(s.B) || 1e-9 }) }; };
const photo = (s: SI) => ({ E: phys("modern.photonEnergyFromWavelength", s), out: phys("modern.photonEnergyFromWavelength", s) - s.W });
const level = (n: number) => -13.6 * e / n ** 2;

/** The same decays every time for the same settings, so a replay matches. */
export function decays(s: SI): number[] {
  let a = Math.round(s.N0 * 7919 + s.Th * 104729) >>> 0;
  const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return Array.from({ length: s.N0 }, () => -Math.log2(1 - rnd()) * s.Th);
}

export const circuitSims: Template[] = [
  {
    id: "circuit",
    area: "circuits",
    title: "Battery and two lamps",
    use: "A battery with two lamps in series or parallel, moving charges and lamp brightness. Ohm's law, series and parallel, power, voltage sharing. Suits 'current is used up' and 'a battery gives the same current to anything'.",
    params: {
      V: { label: "Battery voltage", unit: "V", min: 1, max: 24, step: 0.5, value: 12 },
      R1: { label: "Lamp A resistance", unit: "ohm", min: 1, max: 50, step: 1, value: 10 },
      R2: { label: "Lamp B resistance", unit: "ohm", min: 1, max: 50, step: 1, value: 20 },
      kind: { label: "Connection", unit: "", min: 0, max: 1, step: 1, value: 0, options: ["series", "parallel"] },
    },
    readouts: {
      I: { label: "Current from the battery", unit: "A", of: (s) => solveCircuit(s).I },
      I1: { label: "Current in lamp A", unit: "A", of: (s) => solveCircuit(s).I1 },
      I2: { label: "Current in lamp B", unit: "A", of: (s) => solveCircuit(s).I2 },
      V1: { label: "Voltage across lamp A", unit: "V", of: (s) => solveCircuit(s).V1 },
      V2: { label: "Voltage across lamp B", unit: "V", of: (s) => solveCircuit(s).V2 },
      P1: { label: "Power of lamp A", unit: "W", of: (s) => phys("circuits.powerInResistor", { I: solveCircuit(s).I1, R: s.R1 }) },
      P2: { label: "Power of lamp B", unit: "W", of: (s) => phys("circuits.powerInResistor", { I: solveCircuit(s).I2, R: s.R2 }) },
    },
    shows: { flow: "Moving charge", meters: "Meters" },
    track: () => ({ frames: Array.from({ length: 361 }, (_, i) => [i / 60]), dt: 1 / 60, play: 6 }),
    describe: (s) => { const c = solveCircuit(s); return `A ${say(s.V, "V")} battery feeds lamp A (${say(s.R1, "ohm")}) and lamp B (${say(s.R2, "ohm")}) in ${s.kind ? "parallel" : "series"}. The battery supplies ${say(c.I, "A")}. ${s.kind ? `Lamp A carries ${say(c.I1, "A")} and lamp B ${say(c.I2, "A")}.` : "The same current flows through both lamps and back to the battery."}`; },
    scaleNote: "The dots show conventional current, from + to −. Real charges are far more numerous and drift slowly. Wires have no resistance.",
  },
  {
    id: "rc",
    area: "circuits",
    title: "Charging a capacitor",
    use: "A battery charges a capacitor through a resistor, with the voltage graph. RC circuits, time constant, exponential change.",
    params: {
      R: { label: "Resistance", unit: "kohm", min: 1, max: 100, step: 1, value: 20 },
      C: { label: "Capacitance", unit: "uF", min: 1, max: 500, step: 1, value: 100 },
      V: { label: "Battery voltage", unit: "V", min: 1, max: 24, step: 0.5, value: 12 },
    },
    readouts: {
      tau: { label: "Time constant", unit: "s", of: (s) => phys("circuits.rcTime", s) },
      Vc: { label: "Capacitor voltage now", unit: "V", of: (s, f) => f?.[1] ?? 0 },
      I: { label: "Current now", unit: "mA", of: (s, f) => (s.V - (f?.[1] ?? 0)) / s.R },
      E: { label: "Energy when full", unit: "mJ", of: (s) => phys("circuits.capacitorEnergy", s) },
    },
    shows: { tau: "Time constant" },
    track: (s) => { const T = 10, n = 200; return { frames: Array.from({ length: n + 1 }, (_, i) => { const t = (T * i) / n; return [t, phys("circuits.rcCharging", { ...s, t })]; }), dt: T / n, play: 5 }; },
    describe: (s) => `A ${say(s.V, "V")} battery charges a ${say(s.C, "uF")} capacitor through ${say(s.R, "kohm")}. The voltage rises quickly at first and then more slowly, reaching 63% of the battery voltage after ${say(phys("circuits.rcTime", s), "s")}.`,
  },
  {
    id: "magnet-path",
    area: "magnetism",
    title: "Charge in a magnetic field",
    use: "An electron or proton enters a uniform magnetic field and turns in a circle. Magnetic force at right angles to motion, r = mv/(qB), mass spectrometer. Suits 'magnetic forces speed charges up' and 'electrons and protons turn the same way'.",
    params: {
      v: { label: "Speed", unit: "Mm/s", min: 0.1, max: 20, step: 0.1, value: 5 },
      B: { label: "Magnetic field, out of the page if positive", unit: "mT", min: -100, max: 100, step: 1, value: 20 },
      kind: { label: "Particle", unit: "", min: 0, max: 1, step: 1, value: 0, options: ["electron", "proton"] },
    },
    readouts: {
      r: { label: "Radius of the path", unit: "cm", of: (s) => (s.B === 0 ? Infinity : turning(s).r) },
      T: { label: "Time for a full turn", unit: "ns", of: (s) => (s.B === 0 ? Infinity : turning(s).T) },
      F: { label: "Magnetic force", unit: "N", of: (s) => phys("magnetism.forceOnCharge", { q: e, v: s.v, B: Math.abs(s.B), theta: Math.PI / 2 }) },
      speed: { label: "Speed now", unit: "Mm/s", of: (s) => s.v },
    },
    shows: { forces: "Magnetic force", velocity: "Velocity" },
    track: (s) => {
      const t = turning(s), n = 240, straight = s.B === 0, turn = Math.sign(t.q * s.B);
      // A positive charge in a field out of the page turns clockwise.
      return { frames: Array.from({ length: n + 1 }, (_, i) => { const a = (2 * Math.PI * i) / n; return straight ? [i / n - 0.5, 0, 1, 0] : [Math.sin(a), turn * (Math.cos(a) - 1), Math.cos(a), -turn * Math.sin(a)]; }), dt: t.T / n, play: 4 };
    },
    describe: (s) => { const t = turning(s); return s.B === 0 ? `With no magnetic field, the ${t.name} goes straight.` : `${t.name === "electron" ? "An electron" : "A proton"} moves at ${say(s.v, "m/s", 2)} in a magnetic field of ${say(Math.abs(s.B), "mT")} pointing ${s.B > 0 ? "out of" : "into"} the page. It turns ${Math.sign(t.q * s.B) > 0 ? "clockwise" : "anticlockwise"} in a circle of radius ${say(t.r, "cm")} at a steady speed.`; },
    scaleNote: "The picture zooms to fit the circle. The scale bar shows its real size.",
  },
  {
    id: "rod",
    area: "magnetism",
    title: "Rod sliding through a field",
    use: "A metal rod slides on rails through a magnetic field and drives a current. Electromagnetic induction, emf = BLv, Lenz's law, generators. Suits 'a magnet nearby is enough to make a current'.",
    params: {
      v: { label: "Speed of the rod, right is positive", unit: "m/s", min: -5, max: 5, step: 0.1, value: 2 },
      B: { label: "Magnetic field, into the page", unit: "T", min: 0, max: 2, step: 0.05, value: 0.5 },
      L: { label: "Length of the rod", unit: "m", min: 0.1, max: 1, step: 0.05, value: 0.4 },
      R: { label: "Resistance of the loop", unit: "ohm", min: 0.1, max: 10, step: 0.1, value: 2 },
    },
    readouts: {
      emf: { label: "Voltage made", unit: "V", of: (s) => phys("magnetism.movingRod", { ...s, v: Math.abs(s.v) }) },
      I: { label: "Current", unit: "A", of: (s) => phys("magnetism.movingRod", { ...s, v: Math.abs(s.v) }) / s.R },
      F: { label: "Force holding the rod back", unit: "N", of: (s) => phys("magnetism.forceOnWire", { B: s.B, I: phys("magnetism.movingRod", { ...s, v: Math.abs(s.v) }) / s.R, L: s.L, theta: Math.PI / 2 }) },
    },
    shows: { flow: "Current", forces: "Force on the rod" },
    track: () => ({ frames: Array.from({ length: 181 }, (_, i) => [i / 180]), dt: 1 / 60, play: 3 }),
    describe: (s) => { const V = phys("magnetism.movingRod", { ...s, v: Math.abs(s.v) }); return V === 0 ? "Nothing changes in the loop, so no voltage is made." : `A ${say(s.L, "m")} rod slides ${s.v > 0 ? "right" : "left"} at ${say(Math.abs(s.v), "m/s")} through a field of ${say(s.B, "T")} into the page. It makes ${say(V, "V")} and drives ${say(V / s.R, "A")} ${s.v > 0 ? "anticlockwise" : "clockwise"} round the loop. The field pushes back on the rod.`; },
  },
  {
    id: "photoelectric",
    area: "modern",
    title: "Light on a metal",
    use: "Light shines on a metal and may knock electrons out. Photons, work function, threshold frequency, stopping voltage. Suits 'brighter light always frees electrons' and 'brighter light makes them faster'.",
    params: {
      lambda: { label: "Wavelength of the light", unit: "nm", min: 150, max: 700, step: 5, value: 500 },
      P: { label: "Brightness", unit: "mW", min: 1, max: 100, step: 1, value: 20 },
      W: { label: "Energy to free an electron", unit: "eV", min: 1.5, max: 6, step: 0.05, value: 2.3 },
    },
    readouts: {
      E: { label: "Energy of each photon", unit: "eV", of: (s) => photo(s).E },
      K: { label: "Greatest electron energy", unit: "eV", of: (s) => Math.max(0, photo(s).out) },
      V0: { label: "Voltage that stops them", unit: "V", of: (s) => Math.max(0, photo(s).out) / e },
      n: { label: "Photons arriving each second", unit: "Hz", of: (s) => phys("modern.photonRate", s) },
    },
    shows: { photons: "Photons" },
    track: () => ({ frames: Array.from({ length: 241 }, (_, i) => [i / 60]), dt: 1 / 60, play: 4 }),
    describe: (s) => { const p = photo(s); return `Light of ${say(s.lambda, "nm")} brings ${say(p.E, "eV")} in each photon. The metal needs ${say(s.W, "eV")} to free an electron. ${p.out > 0 ? `Electrons come out with up to ${say(p.out, "eV")}.` : "No electrons come out, however bright the light is."}`; },
    scaleNote: "Only a few photons and electrons are drawn. In real metals most photons don't free an electron.",
  },
  {
    id: "decay",
    area: "modern",
    title: "Radioactive decay",
    use: "A grid of nuclei decays at random while a graph counts what is left. Half-life, randomness, exponential decay. Suits 'everything is gone after two half-lives' and 'old nuclei are more likely to decay'.",
    params: {
      N0: { label: "Nuclei at the start", unit: "", min: 20, max: 400, step: 20, value: 200 },
      Th: { label: "Half-life", unit: "s", min: 2, max: 60, step: 1, value: 10 },
    },
    readouts: {
      left: { label: "Left now", unit: "", of: (s, f) => { const t = f?.[0] ?? 0; return decays(s).filter((x) => x > t).length; } },
      t: { label: "Time", unit: "s", of: (s, f) => f?.[0] ?? 0 },
      half: { label: "Expected after two half-lives", unit: "", of: (s) => phys("modern.halfLife", { N0: s.N0, t: 2 * s.Th, Th: s.Th }) },
    },
    shows: { curve: "Expected curve" },
    track: () => ({ frames: Array.from({ length: 181 }, (_, i) => [(60 * i) / 180]), dt: 60 / 180, play: 6 }),
    describe: (s) => `${s.N0} nuclei with a half-life of ${say(s.Th, "s")}. In each half-life about half of those left decay, and nobody can say which ones.`,
    scaleNote: "A simulated sample, not real data.",
  },
  {
    id: "levels",
    area: "modern",
    title: "Energy levels in hydrogen",
    use: "An electron in a hydrogen atom drops between levels and gives out a photon, or takes one in to climb. Bohr model, photon energy, spectral lines, ionization.",
    params: {
      n2: { label: "Starts in level", unit: "", min: 1, max: 8, step: 1, value: 3 },
      n1: { label: "Ends in level", unit: "", min: 1, max: 8, step: 1, value: 2 },
    },
    readouts: {
      E: { label: "Photon energy", unit: "eV", of: (s) => Math.abs(level(s.n2) - level(s.n1)) },
      lambda: { label: "Wavelength of the light", unit: "nm", of: (s) => (s.n1 === s.n2 ? Infinity : (CONST.h.value * CONST.c.value) / Math.abs(level(s.n2) - level(s.n1))) },
    },
    shows: { labels: "Energies" },
    describe: (s) => (s.n1 === s.n2 ? "The electron stays in its level, so there is no photon." : `The electron ${s.n2 > s.n1 ? "drops" : "climbs"} from level ${s.n2} to level ${s.n1}, ${s.n2 > s.n1 ? "giving out" : "taking in"} a photon of ${say(Math.abs(level(s.n2) - level(s.n1)), "eV")}.`),
  },
];
export const levelEnergy = level;
