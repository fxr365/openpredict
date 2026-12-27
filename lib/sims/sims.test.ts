import { label } from "@/components/sims/paint";
import { describe, expect, it } from "vitest";
import { canMeasure, defaults, getTemplate, powerLaw, read, readSetting, readSettings, si, solveGoal, TEMPLATES } from "./index";
import { evalFn, getFn, parseUnit } from "@/lib/physics";
import { decays, solveCircuit } from "./circuits";
import { forcesOn, scopeAt } from "./electricity";
import { after, slope } from "./motion";

describe("every template", () => {
  for (const t of TEMPLATES)
    it(t.id, () => {
      const s = defaults(t), S = si(t, s);
      for (const [k, p] of Object.entries(t.params)) {
        expect(parseUnit(p.unit), `${k} unit ${p.unit}`).not.toBeNull();
        expect(p.value).toBeGreaterThanOrEqual(p.min);
        expect(p.value).toBeLessThanOrEqual(p.max);
      }
      for (const [k, r] of Object.entries(t.readouts)) {
        expect(parseUnit(r.unit), `${k} unit ${r.unit}`).not.toBeNull();
        const v = r.of(S, t.track?.(S).frames[0]);
        expect(Number.isNaN(v), `${k} = ${v}`).toBe(false);
      }
      // Extremes must not break anything the learner can reach.
      for (const [k, p] of Object.entries(t.params)) for (const v of [p.min, p.max]) {
        const E = si(t, { ...s, [k]: v });
        expect(t.describe(E)).not.toMatch(/NaN|undefined|Infinity/);
        const tr = t.track?.(E);
        if (tr) { expect(tr.frames.flat().every(Number.isFinite), `${k}=${v}`).toBe(true); expect(tr.frames.length).toBeLessThan(5000); }
      }
      expect(Object.keys(t.shows).length).toBeLessThanOrEqual(5);
    });
});

describe("questions answered with controls", () => {
  const charges = getTemplate("charges")!;
  it("finds the zero-field point with the probe", () => {
    const start = readSettings(charges, { q1: "1 uC", q2: "4 uC", d: "90 cm", x: "70 cm", y: "0 cm" });
    const g = solveGoal(charges, start, ["x"], "Ex", 0);
    expect(g.example.x).toBe(30);
    expect(Math.abs(read(charges, "Ex", { ...start, x: 31 }))).toBeLessThanOrEqual(g.tolerance);
    expect(Math.abs(read(charges, "Ex", { ...start, x: 40 }))).toBeGreaterThan(g.tolerance);
  });
  it("refuses questions with no solution or already solved", () => {
    const s = defaults(charges);
    expect(() => solveGoal(charges, s, ["d"], "F", 1e6)).toThrow(/No setting/);
    expect(() => solveGoal(charges, s, ["d"], "F", read(charges, "F", s))).toThrow(/already solves/);
    expect(() => solveGoal(charges, s, ["d"], "nope", 1)).toThrow(/no readout/);
  });
  it("reads settings strictly", () => {
    expect(readSetting(charges, "q1", "-3 μC")).toBe(-3);
    expect(() => readSetting(charges, "q1", "3 cm")).toThrow(/needs a unit/);
    expect(() => readSetting(charges, "q1", "300 uC")).toThrow(/outside the range/);
    expect(() => readSetting(charges, "colour", "red")).toThrow(/no setting/);
    expect(readSetting(getTemplate("plates")!, "kind", "proton")).toBe(1);
  });
  it("knows power laws and what can be measured", () => {
    expect(powerLaw(charges, defaults(charges), "d", "F")).toEqual({ power: -2, text: "1/x²" });
    expect(powerLaw(charges, defaults(charges), "q1", "F")?.power).toBe(1);
    expect(powerLaw(charges, defaults(charges), "x", "E")).toBeNull();
    expect(canMeasure(charges, defaults(charges), "q2", "d", "F")).toBe(true);
    expect(canMeasure(charges, defaults(charges), "x", "d", "F")).toBe(false);
  });
});

describe("gravity sims", () => {
  const at = (id: string, key: string, raw: Record<string, string>, frame?: number[]) => { const t = getTemplate(id)!; return read(t, key, readSettings(t, raw), frame); };
  it("matches the textbook values", () => {
    expect(at("climb", "g", { h: "0 km" })).toBeCloseTo(9.8, 1);
    expect(at("climb", "ratio", { h: "400 km" })).toBeCloseTo(0.885, 3);
    expect(at("orbit", "T", { h: "400 km", v: "7.67 km/s" }) / 60).toBeCloseTo(92.6, 0);
    expect(at("energy-well", "lift", { h: "400 km", m: "500 kg" }) / 1.84e9).toBeCloseTo(1, 2);
    expect(at("energy-well", "mgh", { h: "400 km", m: "500 kg" }) / 1.96e9).toBeCloseTo(1, 2);
  });
  it("lands, orbits and escapes, whatever the satellite's mass", () => {
    const t = getTemplate("orbit")!, end = (v: string, m = "500 kg") => t.describe(si(t, readSettings(t, { v, m })));
    expect(end("5 km/s")).toMatch(/falls back/);
    expect(end("7.67 km/s")).toMatch(/circle/);
    expect(end("9 km/s")).toMatch(/stretched/);
    expect(end("11.5 km/s")).toMatch(/never/);
    expect(at("orbit", "T", { v: "8 km/s", m: "500 kg" })).toBe(at("orbit", "T", { v: "8 km/s", m: "1000 kg" }));
    const g = solveGoal(t, readSettings(t, { v: "5 km/s" }), ["v"], "e", 0);
    expect(g.example.v).toBeCloseTo(7.67, 1);
  });
  it("returns to where it started and keeps its energy", () => {
    const t = getTemplate("orbit")!, f = t.track!(si(t, readSettings(t, { v: "9 km/s" }))).frames, GM = 6.67e-11 * 5.98e24;
    const E = (q: number[]) => (q[2] ** 2 + q[3] ** 2) / 2 - GM / Math.hypot(q[0], q[1]);
    expect(Math.hypot(f.at(-1)![0] - f[0][0], f.at(-1)![1] - f[0][1]) / Math.hypot(f[0][0], f[0][1])).toBeLessThan(0.01);
    for (const q of f) expect(Math.abs(E(q) / E(f[0]) - 1)).toBeLessThan(0.001);
  });
  it("moves the zero of energy without changing differences", () => {
    const d = (zero: string) => at("energy-well", "Eg", { h: "1000 km", zero }) - at("energy-well", "Eg", { h: "0 km", zero });
    expect(d("ground") / d("far away")).toBeCloseTo(1, 6);
    expect(at("energy-well", "Eg", { h: "0 km", zero: "ground" })).toBeCloseTo(0, 0);
  });
});

describe("the wider sims agree with the engine and with a second method", () => {
  const T = (id: string) => getTemplate(id)!, run = (id: string, raw: Record<string, string>) => { const t = T(id), s = readSettings(t, raw); return { s: si(t, s), get: (k: string, f?: number[]) => read(t, k, s, f), frames: t.track!(si(t, s)).frames }; };
  const fn = (id: string, a: Record<string, number>) => evalFn(getFn(id)!, a);
  it("projectile", () => {
    const p = run("projectile", { v: "20 m/s", angle: "40 deg", h: "0 m" });
    expect(p.get("R")).toBeCloseTo(fn("motion.projectileRange", { v0: 20, theta: p.s.angle }), 6);
    expect(Math.max(...p.frames.map((f) => f[1])) / p.get("H")).toBeCloseTo(1, 3);
    expect(run("projectile", { v: "15 m/s", angle: "0 deg", h: "20 m" }).get("R")).toBeCloseTo(fn("motion.horizontalLaunchRange", { v0: 15, h: 20 }), 6);
    const end = p.frames.at(-1)!;
    expect(Math.hypot(end[2], end[3])).toBeCloseTo(20, 6);
  });
  it("pushed box", () => {
    const p = run("push", { F: "40 N", m: "10 kg", mu: "0.2" });
    expect(p.get("a")).toBeCloseTo(fn("motion.pushWithFriction", { F: 40, m: 10, mu: 0.2 }), 6);
    expect(slope({ F: 10, m: 10, mu: 0.2, angle: 0, v0: 0 }).net).toBe(0);
    expect(run("push", { F: "0 N", mu: "0.1", angle: "30 deg" }).get("a")).toBeCloseTo(-fn("motion.inclineAcceleration", { theta: Math.PI / 6, mu: 0.1 }), 6);
    // Sliding to rest: the distance matches the work done by friction, and it stays still afterwards.
    const q = run("push", { F: "0 N", m: "10 kg", mu: "0.5", v0: "5 m/s" }).frames;
    expect(q.at(-1)![0]).toBeCloseTo(25 / (2 * 0.5 * 9.8), 1);
    expect(q.at(-1)![1]).toBe(0);
    // No push and no friction: the same velocity for ever.
    expect(run("push", { F: "0 N", mu: "0", v0: "5 m/s" }).frames.at(-1)![1]).toBe(5);
  });
  it("hill track keeps its energy and only clears hills it can", () => {
    const e = (f: number[], m: number, F: number) => m * 9.8 * f[1] + 0.5 * m * f[2] ** 2 + F * f[3];
    for (const F of [0, 2]) { const t = run("track", { h: "12 m", H: "8 m", m: "2 kg", f: `${F} N` }); for (const f of t.frames.slice(1, -1)) expect(Math.abs(e(f, 2, F) / (2 * 9.8 * 12) - 1)).toBeLessThan(0.01); }
    expect(run("track", { h: "12 m", H: "8 m" }).frames.at(-1)![0]).toBeGreaterThan(39.9);
    expect(run("track", { h: "8 m", H: "12 m" }).frames.every((f) => f[0] < 40)).toBe(true);
    expect(Math.max(...run("track", { h: "12 m", H: "8 m" }).frames.map((f) => Math.abs(f[2])))).toBeCloseTo(Math.sqrt(2 * 9.8 * 12), 0);
  });
  it("collision", () => {
    const s = { m1: 4, m2: 1, v1: 3, v2: -2, e: 1 }, a = after(s), { e: _, ...m } = s;
    expect(a.v1).toBeCloseTo(fn("energy.elasticFirst", m), 9);
    expect(a.v2).toBeCloseTo(fn("energy.elasticSecond", m), 9);
    expect(after({ ...s, e: 0 }).v1).toBeCloseTo(fn("energy.stickTogether", m), 9);
    for (const e of [0, 0.4, 1]) { const b = after({ ...s, e }); expect(4 * b.v1 + b.v2).toBeCloseTo(10, 9); }
  });
  it("circuits share current and voltage", () => {
    const a = solveCircuit({ V: 12, R1: 10, R2: 20, kind: 0 }), b = solveCircuit({ V: 12, R1: 10, R2: 20, kind: 1 });
    expect(a.V1 + a.V2).toBeCloseTo(12, 9);
    expect(b.I1 + b.I2).toBeCloseTo(b.I, 9);
    expect(b.I).toBeCloseTo(12 / fn("circuits.parallel", { R1: 10, R2: 20 }), 9);
  });
  it("magnetic path turns the right way", () => {
    // Out of the page: a proton moving right is pushed down, an electron up.
    expect(run("magnet-path", { B: "20 mT", kind: "proton" }).frames[20][1]).toBeLessThan(0);
    expect(run("magnet-path", { B: "20 mT", kind: "electron" }).frames[20][1]).toBeGreaterThan(0);
    expect(run("magnet-path", { B: "-20 mT", kind: "electron" }).frames[20][1]).toBeLessThan(0);
  });
  it("lens, light and decay", () => {
    expect(run2("lens", "di", { do: "30 cm", f: "10 cm" })).toBeCloseTo(0.15, 6);
    expect(run2("lens", "M", { do: "5 cm", f: "10 cm" })).toBeCloseTo(2, 6);
    expect(run2("refraction", "out", { angle: "80 deg", n1: "1.5", n2: "1" })).toBe(Infinity);
    expect(run2("levels", "lambda", { n2: "3", n1: "2" }) / 656e-9).toBeCloseTo(1, 1);
    const half = decays({ N0: 400, Th: 10 }).filter((t) => t > 10).length;
    expect(Math.abs(half - 200)).toBeLessThan(35);
  });
  const run2 = (id: string, k: string, raw: Record<string, string>) => read(T(id), k, readSettings(T(id), raw));
});

it("never prints a value the learner is still working out", () => {
  const out: string[] = [], none = () => {};
  const ctx = { save: none, restore: none, strokeText: none, fillText: (t: string) => out.push(t), measureText: () => ({ width: 10 }) };
  const p = { ctx, w: 400, h: 300, c: {}, secret: ["27.1°"] } as never;
  for (const t of ["27.1°", "angle 27.1° now", "127.1°", "20.0°"]) label(p, t, 10, 10);
  expect(out).toEqual(["?", "angle ? now", "127.1°", "20.0°"]);
});

describe("electroscope", () => {
  const t = getTemplate("electroscope")!, at = (rod: string, way: string, step: number) => readSettings(t, { rod, way, step });
  const net = (rod: string, way: string, step: number) => read(t, "net", at(rod, way, step)), leaves = (rod: string, way: string, step: number) => read(t, "leaves", at(rod, way, step));
  it("ends with the rod's sign after contact, and the opposite sign after induction", () => {
    for (const [rod, sign] of [["negative", -1], ["positive", 1]] as const) {
      expect(Math.sign(net(rod, "contact", 3))).toBe(sign);
      expect(Math.sign(net(rod, "induction", 4))).toBe(-sign);
      expect(net(rod, "contact", 4)).toBeCloseTo(0, 15);
    }
  });
  it("moves charge inside a neutral electroscope before anything crosses", () => {
    for (const way of ["contact", "induction"]) { expect(net("negative", way, 1)).toBeCloseTo(0, 15); expect(leaves("negative", way, 1)).toBeGreaterThan(0.2); expect(leaves("negative", way, 0)).toBeCloseTo(0, 6); }
  });
  it("drops the leaves while it is grounded and spreads them when the rod leaves", () => {
    for (const step of [2, 3]) expect(leaves("negative", "induction", step)).toBeCloseTo(0, 6);
    expect(leaves("negative", "induction", 4)).toBeGreaterThan(0.2);
  });
  it("keeps the knob and the leaves at one potential, and agrees with a grounded sphere", () => {
    for (const way of [0, 1]) for (const step of [0, 1, 2, 3, 4]) {
      const s = scopeAt({ rod: 0, way, step }, 1);
      expect(Math.abs(s.Q * s.near + s.knob / 0.02 - s.leaf / 0.02)).toBeLessThan(1e-12);
      expect(s.knob + s.leaf).toBeCloseTo(s.net, 18);
    }
    expect(net("negative", "induction", 2)).toBeCloseTo(evalFn(getFn("electricity.inducedCharge")!, { q: -6e-8, R: 0.02, d: 0.1 }), 15);
  });
});

describe("three charges", () => {
  const t = getTemplate("three-charges")!, line = readSettings(t, { q1: "5 uC", q2: "-6 uC", q3: "7 uC", d: "80 cm", x: "120 cm", y: "0 cm" });
  it("matches the reference sheet's three charges in a line", () => {
    const f = forcesOn(si(t, line)), two = (n: number) => Number(n.toPrecision(2));
    expect(two(f[0].x)).toBe(0.2); expect(two(f[1].x)).toBe(1.9); expect(two(f[2].x)).toBe(-2.1);
  });
  it("has forces that add to zero", () => {
    const f = forcesOn(si(t, readSettings(t, { x: "35 cm", y: "42 cm" })));
    expect(Math.abs(f[0].x + f[1].x + f[2].x) + Math.abs(f[0].y + f[1].y + f[2].y)).toBeLessThan(1e-12);
  });
  it("has a place on the line where the third charge feels no net force", () => {
    const start = readSettings(t, { q1: "2 uC", q2: "8 uC", q3: "3 uC", d: "90 cm", x: "60 cm", y: "0 cm" });
    expect(solveGoal(t, start, ["x"], "Cx", 0).example.x).toBe(30);
  });
});

describe("a point between plates", () => {
  const t = getTemplate("plate-potential")!, s = (raw: Record<string, string | number>) => readSettings(t, { V: "300 V", d: "5 cm", x: 40, q: "-2 nC", ...raw });
  it("has the same field everywhere while the potential climbs evenly", () => {
    for (const x of [0, 25, 100]) { expect(read(t, "E", s({ x }))).toBeCloseTo(6000, 6); expect(read(t, "Vp", s({ x }))).toBeCloseTo(3 * x, 9); }
    expect(read(t, "Ee", s({}))).toBeCloseTo(-2e-9 * 120, 15);
  });
});

it("a switch or a short list of steps can answer a question", () => {
  const t = getTemplate("electroscope")!, start = readSettings(t, { rod: "negative", way: "contact", step: 0 });
  const g = solveGoal(t, start, ["way", "step"], "net", read(t, "net", { ...start, way: 1, step: 4 }));
  expect(g.example).toMatchObject({ way: 1 });
  expect(Math.abs(read(t, "net", { ...start, way: 0, step: 3 }) - g.value)).toBeGreaterThan(g.tolerance);
});
