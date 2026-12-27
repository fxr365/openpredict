import { describe, expect, it } from "vitest";
import { solveQuestion } from "@/lib/lesson/questions";
import { allFns, answerOf, checkUnits, CONST, electricField, evalFn, fnEnv, forceOn, formatQuantity, getFn, gravityAcc, len, parseQuantity, parseUnit, runCall, runChain, sameDim, verlet, working, type Body } from "./index";
import { evaluate, parseExpr, toLatex } from "./expr";

const calc = (fn: string, args: Record<string, string>) => answerOf([{ fn, args }]).value;
const ME = "5.98e24 kg", RE = "6.38e6 m";
const near = (got: number, want: number, tol = 0.005) => expect(Math.abs(got - want) / Math.abs(want), `${got} vs ${want}`).toBeLessThanOrEqual(tol);

describe("reference cases, within 0.5%", () => {
  it("g at the surface and at 400 km", () => {
    near(calc("gravity.field", { M: ME, r: RE }), 9.8);
    near(calc("gravity.fieldAtAltitude", { M: ME, R: RE, h: "400 km" }), 8.68);
    near(calc("gravity.surfaceRatio", { R: RE, h: "400 km" }), 0.885);
  });
  it("orbit at 400 km, and geosynchronous radius", () => {
    near(calc("gravity.orbitSpeed", { M: ME, r: "6.78e6 m" }), 7.67e3);
    near(calc("gravity.orbitPeriod", { M: ME, r: "6.78e6 m" }), 92.6 * 60);
    near(calc("gravity.orbitRadius", { M: ME, T: "86164 s" }), 4.22e7);
  });
  it("escape speed, and raising 500 kg to 400 km", () => {
    near(calc("gravity.escapeSpeed", { M: ME, r: RE }), 1.12e4);
    near(calc("gravity.energyToMove", { M: ME, m: "500 kg", r1: RE, r2: "6.78e6 m" }), 1.84e9);
    near(calc("gravity.energyNearSurface", { m: "500 kg", g: "9.8 N/kg", h: "400 km" }), 1.96e9);
  });
  it("electric and gravitational forces", () => {
    near(calc("electricity.forceRatio", { q: "1.60e-19 C", m: "1.67e-27 kg" }), 1.24e36);
    near(calc("electricity.force", { q1: "2.0 μC", q2: "-3.0 μC", r: "0.30 m" }), 0.6);
    expect(calc("electricity.signedForce", { q1: "2.0 μC", q2: "-3.0 μC", r: "0.30 m" })).toBeLessThan(0);
    near(calc("electricity.zeroFieldPoint", { d: "3.0 m", q1: "1 μC", q2: "4 μC" }), 1.0);
  });
  it("potential, field and plates", () => {
    near(calc("electricity.potential", { q: "5.0 nC", r: "0.25 m" }), 180);
    near(calc("electricity.pointField", { q: "5.0 nC", r: "0.25 m" }), 720);
    near(calc("electricity.plateField", { V: "240 V", d: "2.0 cm" }), 1.2e4);
    near(calc("electricity.balancedMass", { q: "3 e", V: "300 V", d: "1.5 cm" }), 9.8e-16);
  });
  it("electron through 250 V, and between plates", () => {
    near(calc("electricity.speedThroughVoltage", { q: "1 e", V: "250 V", m: "9.11e-31 kg" }), 9.37e6);
    const plates = { q: "1 e", V: "200 V", L: "4.0 cm", m: "9.11e-31 kg", d: "2.0 cm", v: "2.0e7 m/s" };
    near(calc("electricity.plateDeflection", plates), 3.51e-3);
    near((calc("electricity.plateAngle", plates) * 180) / Math.PI, 9.96);
  });
});

// Answers from the corrected course reference sheets, which give two significant figures.
describe("course reference sheets", () => {
  const E = (id: string, args: Record<string, string>) => calc(`electricity.${id}`, args), sheet = (got: number, want: number) => expect(Number(got.toPrecision(2))).toBe(want);
  it("charge: electrons, sharing and induction", () => {
    sheet(E("electronCount", { q: "-3.2e-9 C" }), 2.0e10);
    sheet(E("chargeOfElectrons", { n: "6.0e12" }), 9.6e-7);
    expect(E("chargeChange", { qf: "-2 nC", q1: "4 nC" })).toBeCloseTo(-6e-9, 15);
    expect(E("chargeAfter", { q1: "6 nC", n: "5e10" })).toBeCloseTo(-2e-9, 15);
    expect(E("chargeAfter", { q1: "0 C", n: "-6.0e12" })).toBeCloseTo(9.6e-7, 12);
    const [up, down] = runChain([{ id: "F", fn: "electricity.force", args: { q1: "4 uC", q2: "2 uC", r: "0.3 m" } }, { fn: "electricity.addForces", args: { F1: "0.216 N", F2: "-$F" } }]);
    expect([up.value, down.value].map((v) => Number(v.toFixed(3)))).toEqual([0.8, -0.584]);
    // A grounded sphere always takes the opposite sign to the charge near it.
    expect(E("inducedCharge", { q: "-8 nC", R: "2 cm", d: "10 cm" })).toBeCloseTo(1.6e-9, 15);
  });
  it("forces with components (ebook p. 217, example 3)", () => {
    const fx = E("addForces", { F1: "34.5 N", F2: "0 N" });
    near(E("forceX", { F: "57.5 N", theta: "53.1 deg" }), fx);
    near(E("forceY", { F: "57.5 N", theta: "53.1 deg" }), 46.0);
    near(E("forceFromParts", { Fx: "3 N", Fy: "4 N" }), 5);
    near((E("forceAngle", { Fx: "3 N", Fy: "4 N" }) * 180) / Math.PI, 53.13);
  });
  it("field above the middle of two equal charges", () => {
    const r = E("distanceFromSides", { dx: "3.0 cm", dy: "4.0 cm" });
    near(r, 0.05);
    const up = E("fieldY", { E: `${E("pointField", { q: "2.0e-8 C", r: `${r} m` })} N/C`, theta: `${E("angleFromSides", { dx: "3.0 cm", dy: "4.0 cm" })} rad` });
    sheet(E("addFields", { E1: `${up} N/C`, E2: `${up} N/C` }), 1.2e5);
    near(E("fieldX", { E: "10 N/C", theta: "60 deg" }), 5);
  });
  it("potential and energy", () => {
    sheet(E("chargeFromPotential", { V: "-6.4e4 V", r: "25 cm" }), -1.8e-6);
    near(E("voltageFromEnergy", { dE: "4.2e-3 J", q: "1.2e-6 C" }), 3.5e3);
    sheet(E("threeChargeEnergy", { q1: "4 uC", q2: "-4 uC", q3: "2 uC", r12: "2 m", r13: "2 m", r23: "2 m" }), -7.2e-2);
    sheet(E("chargeFromPotential", { V: "85 kV", r: "12 cm" }), 1.1e-6);
    near(E("addPotentials", { V1: "-300 V", V2: "120 V" }), -180);
    near(E("energyAtPoint", { q: "-2 uC", V: "500 V" }), -1e-3);
  });
  it("oil drops", () => {
    near(calc("gravity.massFromWeight", { Fg: "4.5e-15 N", g: "9.8 N/kg" }), 4.6e-16, 0.01);
    sheet(E("plateVoltage", { E: `${E("fieldFromForce", { Fe: "4.5e-15 N", q: "6.4e-19 C" })} N/C`, d: "0.050 m" }), 3.5e2);
    near(E("chargeFromFieldForce", { Fe: "1.9e-15 N", E: "6.0e3 N/C" }) / 1.6e-19, 2, 0.02);
  });
  it("charges speeding up and crossing plates", () => {
    sheet(E("speedThroughVoltage", { q: "2 e", V: "2.0e3 V", m: "6.6e-27 kg" }), 4.4e5);
    const W = E("workByField", { q: "1 e", E: "2.5e2 N/C", d: "2.5 cm" });
    sheet(W, 1.0e-18);
    sheet(E("speedAfterWork", { v0: "1.2e6 m/s", W: `${W} J`, m: "9.11e-31 kg" }), 1.9e6);
    const a = E("fieldAcceleration", { q: "1 e", E: "120 N/C", m: "9.11e-31 kg" }), t = E("plateTime", { L: "4.0 cm", v: "3.00e6 m/s" });
    sheet(E("fieldDeflection", { a: `${a} m/s^2`, t: `${t} s` }), 1.9e-3);
    const vy = E("sidewaysVelocity", { a: `${a} m/s^2`, t: `${t} s` });
    sheet(vy, 2.8e5);
    sheet((E("exitAngle", { vy: `${vy} m/s`, vx: "3.00e6 m/s" }) * 180) / Math.PI, 5.4);
    near(E("exitSpeed", { vx: "3.00e6 m/s", vy: "4.0e6 m/s" }), 5e6);
    near(E("kineticFromVoltage", { q: "1 e", V: "250 V" }), 4e-17);
    // Two protons let go 1.0 pm apart share k e²/r between them.
    const v = E("separationSpeed", { q1: "1 e", q2: "1 e", m: "1.67e-27 kg", r: "1.0e-12 m" });
    near(1.67e-27 * v * v, (9e9 * 1.6e-19 ** 2) / 1e-12);
  });
  it("gravity", () => {
    // Launch from the ground to a circular orbit 200 km up, against orbital kinetic energy plus the climb.
    const r = "6.58e6 m", climb = calc("gravity.energyToMove", { M: ME, m: "500 kg", r1: RE, r2: r }), Ek = calc("gravity.orbitKineticEnergy", { M: ME, m: "500 kg", r });
    near(calc("gravity.energyToOrbit", { M: ME, m: "500 kg", R: RE, r }), climb + Ek);
    near(calc("gravity.scaledField", { g1: "9.8 N/kg", Mr: "2", Rr: "3" }), (9.8 * 2) / 9);
    // To rise one radius above the ground, the launch speed is √(GM/R). Escape is √2 times that.
    near(calc("gravity.speedToReach", { M: ME, r1: RE, r2: calc("gravity.centreDistance", { R: RE, h: RE }) + " m" }), 7907);
    near(calc("gravity.speedToReach", { M: ME, r1: RE, r2: "1e14 m" }), calc("gravity.escapeSpeed", { M: ME, r: RE }));
    // The answers printed on the course sheet for Lesson 3.
    near(calc("gravity.speedToReach", { M: "7.35e22 kg", r1: "1.74e6 m", r2: "3.48e6 m" }), 1680);
    near(calc("gravity.escapeSpeed", { M: "6.42e23 kg", r: "3.39e6 m" }), 5030);
    near(calc("gravity.escapeSpeed", { M: "1.99e30 kg", r: "6.96e8 m" }), 6.18e5);
    near(calc("gravity.potentialEnergy", { M: ME, m: "500 kg", r }), -3.03e10);
    near(calc("gravity.orbitTotalEnergy", { M: ME, m: "500 kg", r }), -1.52e10);
    // At escape speed the total is zero, and in a circular orbit the energy still needed is minus the total.
    expect(Math.abs(calc("gravity.totalEnergy", { m: "500 kg", v: calc("gravity.escapeSpeed", { M: ME, r: RE }) + " m/s", M: ME, r: RE }))).toBeLessThan(1);
    near(calc("gravity.bindingEnergy", { M: ME, m: "500 kg", r }), -calc("gravity.totalEnergy", { m: "500 kg", v: calc("gravity.orbitSpeed", { M: ME, r }) + " m/s", M: ME, r }));
    // Zero where the two pulls cancel.
    expect(Math.abs(calc("gravity.netFieldBetween", { M1: "4e24 kg", r1: "2e8 m", M2: "1e24 kg", r2: "1e8 m" }))).toBeLessThan(1e-12);
  });
});

describe("physical laws", () => {
  it("force pairs sum to zero", () => {
    const cs = [{ x: 0, y: 0, q: 4e-6 }, { x: 0.3, y: 0.1, q: -1e-6 }, { x: -0.2, y: 0.4, q: 2e-6 }];
    const total = cs.map((_, i) => forceOn(cs, i)).reduce((a, b) => ({ x: a.x + b.x, y: a.y + b.y }));
    expect(len(total)).toBeLessThan(1e-12 * len(forceOn(cs, 0)) + 1e-15);
  });
  it("energy stays within 0.1% over 10 orbits", () => {
    const M = CONST.ME.value, r = 6.78e6, v = Math.sqrt((CONST.G.value * M) / r) * 1.15;
    const E = (b: Body) => 0.5 * (b.vel.x ** 2 + b.vel.y ** 2) - (CONST.G.value * M) / len(b.pos);
    let b: Body = { pos: { x: r, y: 0 }, vel: { x: 0, y: v } };
    const e0 = E(b), a = -(CONST.G.value * M) / (2 * e0), T = 2 * Math.PI * Math.sqrt(a ** 3 / (CONST.G.value * M));
    for (let i = 0; i < 20000; i++) {
      b = verlet(b, gravityAcc(M), (10 * T) / 20000);
      expect(Math.abs((E(b) - e0) / e0)).toBeLessThan(1e-3);
    }
    near(len(b.pos), r, 0.01);
  });
  it("doubling r quarters force and field", () => {
    const f = (r: string) => calc("electricity.force", { q1: "2 μC", q2: "3 μC", r });
    near(f("0.2 m") / f("0.4 m"), 4, 1e-9);
    near(calc("gravity.field", { M: ME, r: "7e6 m" }) / calc("gravity.field", { M: ME, r: "1.4e7 m" }), 4, 1e-9);
    near(len(electricField([{ x: 0, y: 0, q: 1e-6 }], { x: 1, y: 0 })) / len(electricField([{ x: 0, y: 0, q: 1e-6 }], { x: 0, y: 2 })), 4, 1e-9);
  });
  it("reversing a charge's sign reverses its force", () => {
    const f = (q: number) => forceOn([{ x: 0, y: 0, q }, { x: 1, y: 2, q: 3e-6 }], 0);
    expect(f(2e-6).x).toBeCloseTo(-f(-2e-6).x, 12);
    expect(calc("electricity.forceFromField", { q: "-2 μC", E: "500 N/C" })).toBeLessThan(0);
  });
  it("a neutral conductor is attracted by either sign of charge", () => {
    for (const q of ["1 μC", "-1 μC"]) expect(calc("electricity.neutralAttraction", { q, R: "5 cm", d: "12 cm" })).toBeLessThan(0);
  });
});

/** Middle-of-the-range inputs that give each function an ordinary answer. */
const mid = (key: string, i: { min: number; max: number }) => {
  if (i.min > 0) return Math.sqrt(i.min * Math.min(i.max, i.min * 1e8));
  if (/^theta/.test(key)) return 0.4;
  if (/^mu$/.test(key)) return 0.2;
  return Math.min(3, i.max / 2);
};
const TYPICAL: Record<string, Record<string, number>> = {
  "electricity.chargeFromForce": { Fe: 1, r: 0.1, q1: 1e-6 },
  "waves.brightAngle": { n: 1, lambda: 5e-7, d: 2e-6 },
  "waves.criticalAngle": { n1: 1.5, n2: 1 },
  "waves.refraction": { n1: 1, n2: 1.5, theta1: 0.5 },
  "waves.imageDistance": { f: 0.1, do: 0.3 },
  "waves.dopplerSource": { f: 440, v: 340, vs: 30 },
  "modern.photoelectric": { f: 1e15, W: 3.2e-19 },
  "modern.stoppingVoltage": { f: 1e15, W: 3.2e-19 },
  "modern.hydrogenLevel": { E1: 2.176e-18, n: 2 },
  "modern.hydrogenPhoton": { E1: 2.176e-18, n1: 2, n2: 3 },
  "modern.halfLife": { N0: 1000, t: 300, Th: 100 },
  "modern.timeDilation": { ts: 10, v: 2.4e8 },
  "modern.lengthContraction": { Ls: 10, v: 2.4e8 },
  "modern.relativisticKinetic": { m: 1.67e-27, v: 2.4e8 },
  "modern.deBroglie": { m: 9.11e-31, v: 1e6 },
  "electricity.forceOnLine": { q1: 1e-6, q2: 2e-6, q3: -1e-6, d: 0.5, x: 0.2 },
  "electricity.fieldOnLine": { q1: 1e-6, q2: 2e-6, d: 0.5, x: 0.2 },
  "electricity.potentialOnLine": { q1: 1e-6, q2: -2e-6, d: 0.5, x: 0.2 },
  "electricity.neutralAttraction": { q: 1e-6, R: 0.05, d: 0.12 },
  "motion.speedFromDistance": { v0: 3, a: 2, dx: 5 },
  "circuits.rcCharging": { V: 9, t: 2, R: 1e4, C: 1e-4 },
  "gravity.fieldAtAltitude": { M: 5.98e24, R: 6.38e6, h: 4e5 },
  "gravity.energyToMove": { M: 5.98e24, m: 500, r1: 6.38e6, r2: 6.78e6 },
  "gravity.surfaceRatio": { R: 6.38e6, h: 4e5 },
  "gravity.speedToReach": { M: 5.98e24, r1: 6.38e6, r2: 1.276e7 },
  "gravity.energyToOrbit": { M: 5.98e24, m: 500, R: 6.38e6, r: 6.58e6 },
  "electricity.inducedCharge": { q: -8e-9, R: 0.02, d: 0.1 },
};

describe("every engine function", () => {
  it("has at least one function in each area and unique ids", () => {
    expect(new Set(allFns().map((f) => f.id)).size).toBe(allFns().length);
    expect(allFns().length).toBeGreaterThan(110);
  });
  for (const fn of allFns()) {
    it(fn.id, () => {
      const values = TYPICAL[fn.id] ?? Object.fromEntries(Object.entries(fn.inputs).map(([k, i]) => [k, mid(k, i)]));
      const r = evaluate(fn.rhs, fnEnv(fn, values), true);
      expect(r.unknown).toEqual([]);
      expect(r.clash).toBeNull();
      expect(Number.isFinite(r.value), String(r.value)).toBe(true);
      expect(sameDim(r.dim!, parseUnit(fn.out.unit)!.dim), `dimensions of ${fn.eq}`).toBe(true);
      if (fn.out.show) expect(sameDim(parseUnit(fn.out.show)!.dim, parseUnit(fn.out.unit)!.dim)).toBe(true);
      if (fn.check) near(fn.check(values), evalFn(fn, values));
      expect(toLatex(fn.rhs)).not.toMatch(/undefined|NaN/);
      expect(fn.idea).not.toMatch(/simply|obviously|\bjust\b/i);
    });
  }
});

describe("zero", () => {
  const value = (fn: string, args: Record<string, string>) => runCall({ fn, args }).value;
  const which = (fn: string, args: Record<string, string>) => solveQuestion("q", { type: "which_way", prompt: "Which way does it go from rest?", concepts: ["force"], why: "It follows the force.", steps: [{ fn, args }], options: { positive: "right", negative: "left", zero: "it stays at rest" } }, {}).solved.correct;
  it("never takes a tiny real value for zero", () => {
    // The force on one electron in an ordinary field is about 1e-16 N, and it still decides which way the electron goes.
    expect(which("electricity.forceFromField", { q: "-1.6e-19 C", E: "4000 N/C" })).toBe("negative");
    expect(which("electricity.forceFromField", { q: "1.6e-19 C", E: "4000 N/C" })).toBe("positive");
    expect(which("electricity.signedForce", { q1: "1.6e-19 C", q2: "-1.6e-19 C", r: "1 m" })).toBe("negative");
    expect(which("electricity.energyChange", { q: "-1.6e-19 C", dV: "2 V" })).toBe("negative");
  });
  it("finds the zero when terms cancel", () => {
    expect(which("electricity.forceOnLine", { q1: "3.0 nC", q2: "3.0 nC", q3: "-1.6e-19 C", d: "0.3 m", x: "0.15 m" })).toBe("zero");
    expect(value("electricity.fieldOnLine", { q1: "1.0 uC", q2: "4.0 uC", d: "3.0 m", x: "1.0 m" })).toBe(0);
    expect(value("motion.component", { v: "10 m/s", theta: "90 deg" })).toBe(0);
  });
});

describe("calls are checked", () => {
  const bad = (fn: string, args: Record<string, string>) => () => runCall({ fn, args });
  it("rejects unknown functions, inputs, units and ranges", () => {
    expect(bad("electricity.magic", {})).toThrow(/Unknown function/);
    expect(bad("electricity.force", { q1: "1 μC", q2: "1 μC" })).toThrow(/missing r/);
    expect(bad("electricity.force", { q1: "1 μC", q2: "1 μC", r: "2 m", z: "1" })).toThrow(/no input called z/);
    expect(bad("electricity.force", { q1: "1 μC", q2: "1 μC", r: "2 s" })).toThrow(/needs a unit/);
    expect(bad("electricity.force", { q1: "1 μC", q2: "1 μC", r: "two metres" })).toThrow(/can't read/);
    expect(bad("electricity.force", { q1: "500 C", q2: "1 μC", r: "2 m" })).toThrow(/outside the allowed range/);
    expect(bad("electricity.speedThroughVoltage", { q: "1 e", V: "1e6 V", m: "9.11e-31 kg" })).toThrow(/light speed/);
    expect(bad("waves.refraction", { n1: "1.5", theta1: "80 deg", n2: "1.0" })).toThrow(/no real answer/);
  });
  it("chains steps and shows working", () => {
    const r = runChain([
      { id: "E", fn: "electricity.plateField", args: { V: "240 V", d: "2.0 cm" } },
      { fn: "electricity.forceFromField", args: { q: "-1.6e-19 C", E: "$E" } },
    ]);
    near(r[1].value, -1.92e-15);
    const w = working(r);
    expect(w[0].result).toBe("E = 1.20×10⁴ N/C");
    expect(w[1].filledLatex).toContain("10^{-19}");
    expect(() => runChain([{ fn: "electricity.forceFromField", args: { q: "1 μC", E: "$nope" } }])).toThrow(/no earlier step/);
  });
  it("checks that equations balance", () => {
    expect(checkUnits("F = k*q1*q2/r^2", { F: "N", q1: "C", q2: "C", r: "m" }).ok).toBe(true);
    expect(checkUnits("F = k*q1*q2/r", { F: "N", q1: "C", q2: "C", r: "m" }).ok).toBe(false);
    expect(checkUnits("v^2 = v0^2 + 2*a*d", { v: "m/s", v0: "m/s", a: "m/s^2", d: "m" }).ok).toBe(true);
    expect(checkUnits("E = F + q", { E: "N/C", F: "N", q: "C" }).ok).toBe(false);
  });
});

describe("reading quantities and maths", () => {
  it("knows the ways people say there is no unit", () => { for (const u of ["", "unitless", "no unit", "none", "dimensionless"]) expect(parseUnit(u), u).toMatchObject({ scale: 1 }); });
  it("reads what people type", () => {
    const v = (s: string) => parseQuantity(s)?.value;
    expect(v("2.0 μC")).toBeCloseTo(2e-6, 18);
    expect(v("-3.0×10^-6 C")).toBeCloseTo(-3e-6, 18);
    expect(v("1.2 x 10^4 N/C")).toBe(12000);
    expect(v("4.5×10⁻¹⁶ kg")).toBeCloseTo(4.5e-16, 28);
    expect(v("10^-9 m")).toBeCloseTo(1e-9, 20);
    expect(v("5,000 N")).toBe(5000);
    expect(v("86 164 s")).toBe(86164);
    expect(v("30 cm")).toBeCloseTo(0.3);
    expect(v("92.6 min")).toBeCloseTo(5556);
    expect(v("30°")).toBeCloseTo(Math.PI / 6);
    expect(v("9.8 m/s²")).toBeCloseTo(9.8);
    expect(v("3 e")).toBeCloseTo(4.8e-19, 30);
    expect(parseQuantity("3 bananas")).toBeNull();
  });
  it("knows ½mv² written several ways", () => {
    const env = { m: { value: 2, dim: [0, 1, 0, 0, 0, 0] }, v: { value: 3, dim: [1, 0, -1, 0, 0, 0] } };
    for (const s of ["1/2*m*v^2", "½mv²", "0.5 m v^2", "m v^2 / 2", "(m*v^2)/2"]) expect(evaluate(parseExpr(s, { symbols: ["m", "v"] }), env).value, s).toBeCloseTo(9);
  });
  it("formats numbers for people", () => {
    expect(formatQuantity(6e-1, "N")).toBe("0.600 N");
    expect(formatQuantity(9.37e6, "m/s")).toBe("9.37×10⁶ m/s");
    expect(formatQuantity(0.00351, "mm")).toBe("3.51 mm");
    expect(formatQuantity(0.1738, "deg")).toBe("9.96°");
    expect(formatQuantity(-0.5, "J")).toBe("−0.500 J");
  });
  it("finds slips from the shape of an equation", () => {
    const notes = getFn("electricity.force")!.slips.map((s) => s.note);
    expect(notes).toContain("r should be squared");
    expect(getFn("energy.kinetic")!.slips.map((s) => s.note).join()).toMatch(/1\/2/);
  });
});
