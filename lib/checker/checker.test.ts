import { describe, expect, it } from "vitest";
import { allFns, formatQuantity, runCall, runChain, working } from "@/lib/physics";
import { checkAnswer, checkWork, mistakeText, shownAnswer } from "./steps";
import { checkArrows } from "./diagram";
import { checkSketch } from "./graph";

const coulomb = runChain([{ fn: "electricity.force", args: { q1: "2.0 μC", q2: "-3.0 μC", r: "30 cm" } }]);
const well = runChain([{ fn: "gravity.potentialEnergy", args: { M: "5.98e24 kg", m: "500 kg", r: "6.78e6 m" } }]);
const two = runChain([
  { id: "E", fn: "electricity.plateField", args: { V: "240 V", d: "2.0 cm" } },
  { fn: "electricity.forceFromField", args: { q: "-1.6e-19 C", E: "$E" } },
]);
const first = (lines: string[], r = coulomb) => { const w = checkWork(lines, r); return w.firstWrong === null ? null : { at: w.firstWrong, ...w.lines[w.firstWrong] }; };

describe("lines of work", () => {
  it("accepts equivalent forms, units and rounding", () => {
    for (const line of [
      "Fe = k*q1*q2/r^2".replace("q1*q2", "|q1 q2|"), "F = k|q1q2|/r²", "F r^2 = k |q1 q2|", "r = 30 cm = 0.30 m",
      "F = 9.0×10^9 × 2.0×10^-6 × 3.0×10^-6 / 0.30^2", "F = (9.0e9)(2.0e-6)(3.0e-6)/(0.3)^2 = 0.60 N", "Fe = 0.6 N", "F = 600 mN", "Fe = 0.60",
      "F = 9.0e9 N m^2/C^2 * 2.0e-6 C * 3.0e-6 C / (0.30 m)^2",
    ]) expect(checkWork([line], coulomb).lines[0], line).toMatchObject({ status: "right" });
  });
  it("reads angles the way people write them", () => {
    const bend = runChain([{ fn: "waves.refraction", args: { n1: "1.00", theta1: "35 deg", n2: "1.52" } }]);
    for (const line of [
      "n1 sin θ1 = n2 sin θ2", "sin(theta2) = sin(35)/1.52", "sinθ2 = 1.00*sin35°/1.52 = 0.377", "1.00 sin 35° = 1.52 sin θ₂", "θ2 = sin⁻¹(0.377) = 22.2°",
      "theta2 = 22.2", "θ = 22.2°", "θ2 = arcsin(sin(35)/1.52)", "θ2 = 0.387 rad", "sin(0.611)/1.52 = sin(theta2)",
    ]) expect(checkWork([line], bend).lines[0], line).toMatchObject({ status: "right" });
    for (const line of ["sin θ2 = 1.52 sin(35)", "θ2 = 35/1.52", "θ2 = 23.0°", "θ2 = 60.6"]) expect(checkWork([line], bend).firstWrong, line).toBe(0);
  });
  it("marks lines the way people type them, across topics", () => {
    const go = (fn: string, args: Record<string, string>, right: string[], wrong: string[]) => {
      const r = runChain([{ fn, args }]);
      for (const l of right) expect(checkWork([l], r).lines[0], l).toMatchObject({ status: "right" });
      for (const l of wrong) expect(checkWork([l], r).firstWrong, l).toBe(0);
    };
    go("gravity.orbitSpeed", { M: "5.98e24 kg", r: "6.78e6 m" }, ["v = √(GM/r) = 7670 m/s", "v² = (6.67×10⁻¹¹)(5.98×10²⁴)/(6.78×10⁶)", "v = 7.67 km/s"], ["v = GM/r", "v = sqrt(GM)/r", "v = sqrt(6.67e-11*5.98e24/400000)"]);
    go("electricity.speedThroughVoltage", { q: "1.6e-19 C", V: "250 V", m: "9.11e-31 kg" }, ["½mv² = qV", "v = 9.37e6 m/s", "v² = 2qV/m"], ["v = sqrt(qV/m)", "v = 2qV/m"]);
    go("electricity.plateAngle", { q: "1.6e-19 C", V: "200 V", L: "4.0 cm", m: "9.11e-31 kg", d: "2.0 cm", v: "2.0e7 m/s" }, ["tanθ = qVL/(mdv²)", "θ = tan⁻¹(qVL/(mdv^2))", "θ = 10°", "θ = tan^-1(0.176) = 9.96"], ["θ = 0.176°", "tanθ = 9.96", "θ = 80°"]);
    go("motion.projectileRange", { v0: "20 m/s", theta: "30 deg" }, ["R = v0² sin 2θ / g", "R = 20^2 sin(60)/9.8", "R = 2 v0^2 sinθ cosθ / g", "R = 35 m"], ["R = v0^2 sin(θ)/g", "R = 20^2 sin(30)/9.8"]);
    go("motion.inclineAcceleration", { theta: "25 deg", mu: "0.20" }, ["a = g(sinθ − μcosθ)", "a = 9.8 sin25 - 0.20*9.8*cos25", "a = 2.4 m/s^2"], ["a = g sinθ", "a = 9.8 cos25 - 0.2*9.8*sin25", "a = 2.37 m/s"]);
    go("circuits.parallel", { R1: "6.0 ohm", R2: "3.0 ohm" }, ["1/R = 1/6 + 1/3 = 0.5", "Rp = R1R2/(R1+R2)", "R = 2.0 Ω"], ["Rp = R1 + R2", "R = 9 Ω"]);
    go("energy.stickTogether", { m1: "2.0 kg", v1: "3.0 m/s", m2: "1.0 kg", v2: "0 m/s" }, ["(2)(3) + (1)(0) = 3 vf", "vf = 6/3 = 2.0 m/s", "m1v1 + m2v2 = (m1+m2)vf"], ["vf = m1v1/m2", "vf = 3.0 m/s"]);
    go("gravity.orbitPeriod", { M: "5.98e24 kg", r: "4.22e7 m" }, ["T = 2π√(r³/GM)", "T² = 4π²r³/(GM)", "T = 23.9 h"], ["T = 2π√(GM/r³)", "T = 24 min"]);
  });
  it("names the kind of error at the first wrong line", () => {
    expect(first(["F = k|q1q2|/r"])).toMatchObject({ at: 0, kind: "algebra" });
    expect(first(["F = k(q1+q2)/r^2"])).toMatchObject({ at: 0, kind: "principle" });
    expect(first(["F = k|q1q2|/r^2", "F = 9e9*2e-6*3e-6/0.3^2 = 0.45 N"])).toMatchObject({ at: 1, kind: "arithmetic" });
    expect(first(["F = k|q1q2|/r^2", "F = 9e9*2e-6*3e-6/30^2"])).toMatchObject({ at: 1, kind: "unit" });
    expect(first(["F = k|q1q2|/r^2", "F = 9e9*2e-6*3e-6/0.3 = 0.18 N"])).toMatchObject({ at: 1, kind: "algebra" });
    expect(first(["F = 0.60 J"])).toMatchObject({ at: 0, kind: "unit" });
    expect(first(["Eg = -G M m / r", "Eg = 2.94e10 J"], well)).toMatchObject({ at: 1, kind: "sign" });
    expect(first(["F r^2 = k|q1 q2|", "r^2 = F/(k|q1 q2|)"])).toMatchObject({ at: 1, kind: "algebra" });
  });
  it("follows several steps", () => {
    expect(first(["E = V/d = 240/0.020 = 1.2e4 N/C", "F = qE = -1.6e-19*1.2e4 = -1.92e-15 N"], two)).toBeNull();
    expect(first(["E = V/d", "E = V*d"], two)).toMatchObject({ at: 1 });
  });
  it("never marks what it can't read", () => {
    for (const line of ["I multiplied the charges first", "F = ??", "z = 4 + w"]) expect(["unread", "noted"]).toContain(checkWork([line], coulomb).lines[0].status);
  });
});

describe("final answers", () => {
  it("accepts any reasonable unit and rounding", () => {
    for (const t of ["0.60 N", "0.6 N", "600 mN", "6.0×10^-1 N", "0.605 N"]) expect(checkAnswer(t, coulomb).status, t).toBe("right");
    expect(checkAnswer("-2.94×10^10 J", well).status).toBe("right");
    expect(checkAnswer("-29 GJ", well).status).toBe("right");
  });
  it("says what kind of mistake it was", () => {
    expect(checkAnswer("0.6", coulomb)).toMatchObject({ kind: "unit" });
    expect(checkAnswer("0.6 C", coulomb)).toMatchObject({ kind: "unit" });
    expect(checkAnswer("0.18 N", coulomb)).toMatchObject({ kind: "algebra" });
    expect(checkAnswer("6.0e-5 N", coulomb)).toMatchObject({ kind: "unit" });
    expect(checkAnswer("2.94e10 J", well)).toMatchObject({ kind: "sign" });
    expect(checkAnswer("lots", coulomb)).toMatchObject({ status: "unread" });
  });
  it("checks direction separately", () => {
    const d = (given: string | null) => checkAnswer("0.60 N", coulomb, { given, correct: "toward the other charge" });
    expect(d("toward the other charge").status).toBe("right");
    expect(d("away from the other charge")).toMatchObject({ status: "wrong", kind: "direction", parts: { size: true, direction: false } });
    expect(d(null).message).toMatch(/choose a direction/);
  });
  it("describes mistakes by situation", () => expect(mistakeText("sign", coulomb[0])).toBe("Reversed the sign: electric force between two point charges"));
});

describe("diagrams and sketches", () => {
  const want = [{ name: "gravity", angle: 270, size: 10 }, { name: "normal force", angle: 90, size: 10 }];
  it("finds missing, extra and reversed forces", () => {
    expect(checkArrows(want, want, { lengths: true })).toEqual([]);
    expect(checkArrows([want[0]], want)[0]).toMatchObject({ kind: "missing", name: "normal force" });
    expect(checkArrows([...want, { name: "force of motion", angle: 0 }], want)[0]).toMatchObject({ kind: "extra" });
    expect(checkArrows([{ name: "gravity", angle: 88 }, want[1]], want)[0]).toMatchObject({ kind: "reversed" });
    expect(checkArrows([{ name: "gravity", angle: 275, size: 40 }, want[1]], want, { lengths: true })[0]).toMatchObject({ kind: "length" });
  });
  it("compares the shape of a sketch", () => {
    const curve = Array.from({ length: 41 }, (_, i) => ({ x: i / 40, y: 1 / (1 + 3 * (i / 40)) ** 2 }));
    expect(checkSketch(curve, curve).right).toBe(true);
    expect(checkSketch([{ x: 0, y: 1 }, { x: 1, y: 0.06 }], curve).message).toMatch(/straight/);
    expect(checkSketch([{ x: 0, y: 0 }, { x: 1, y: 1 }], curve).message).toMatch(/rises/);
    expect(checkSketch([{ x: 0, y: 1 }, { x: 0.3, y: 1 }], curve).message).toMatch(/whole graph/);
  });
});

it("for every engine function, accepts the site's own working and refuses answers that are off", () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const fn of allFns()) {
    let ok = 0;
    for (let k = 0; k < 400 && ok < 10; k++) {
      const args = Object.fromEntries(Object.entries(fn.inputs).map(([n, i]) => {
        const v = i.min > 0 ? i.min * (i.max / i.min) ** (0.15 + 0.7 * rnd()) : i.max * (i.max > 100 ? 10 ** (-4 * rnd()) : rnd()) * (i.min < 0 && rnd() < 0.5 ? -1 : 1);
        return [n, `${/^(N|n|n1|n2)$/.test(n) && !i.unit ? Math.max(1, Math.round(i.max > 100 ? 1 + rnd() * 9 : v)) : Number(v.toPrecision(3))} ${i.unit}`.trim()];
      }));
      let r;
      try { r = runCall({ fn: fn.id, args }); } catch { continue; } // inputs that don't go together
      if (Math.abs(r.value) < 1e-30) continue;
      ok++;
      const w = working([r])[0], about = `${fn.id} ${JSON.stringify(args)}`;
      for (const l of [w.symbolic, w.filled, w.result]) expect(checkWork([l], [r]).lines[0].status, `${about}: ${l}`).toBe("right");
      expect(checkAnswer(shownAnswer(r), [r]).status, about).toBe("right");
      for (const f of [0.8, 1.25, 2, 10]) expect(checkAnswer(formatQuantity(r.value * f, r.fn.out.show || r.unit), [r]).status, `${about} times ${f}`).toBe("wrong");
    }
    expect(ok, fn.id).toBeGreaterThan(0);
  }
});
