import { describe, expect, it } from "vitest";
import { runScene, sceneEnergy } from "@/lib/physics";
import { newBench, runTool } from "@/lib/tools/bench";
import { solveQuestion } from "@/lib/lesson/questions";
import type { Scene } from "@/lib/lesson/schema";
import { defaults, sceneTemplate, si } from "./index";
import { sceneParts, setup } from "./scene";

const build = (more: object) => { const b = newBench("m"), r = runTool("build_scene", JSON.stringify({ width: "10 m", height: "6 m", seconds: "1 s", laws: ["gravity"], parts: [{ id: "ball", type: "object", x: "1 m", y: "5 m", mass: "2 kg", vx: "3 m/s", moves: true }, { id: "h", type: "meter", of: "ball", quantity: "speed" }], ask: "Where does the ball go?", ...more }), b, ["build_scene"]).result as Record<string, string>; return { b, r, scene: (b.views[r.view] as { scene: Scene } | undefined)?.scene }; };

describe("custom scenes", () => {
  it("a thrown ball matches the projectile equations", () => {
    const { scene } = build({}), f = runScene(setup(scene!, scene!.parts)).at(-1)!;
    expect(f[0]).toBeCloseTo(4, 6);
    expect(f[1]).toBeCloseTo(5 - 4.9, 4);
    const t = sceneTemplate(scene!), s = si(t, defaults(t));
    expect(t.readouts.h.of(s, t.track!(s).frames.at(-1))).toBeCloseTo(Math.hypot(3, 9.8), 4);
  });
  it("a spring swings with the right period and keeps its energy", () => {
    const { scene, r } = build({ seconds: `${2 * Math.PI * Math.sqrt(2 / 50)} s`, laws: ["springs"], parts: [{ id: "s", type: "spring", x: "0 m", y: "3 m", to: "m", k: "50 N/m", length: "3 m" }, { id: "m", type: "object", x: "4 m", y: "3 m", mass: "2 kg", moves: true }] });
    expect(r.error).toBeUndefined();
    const set = setup(scene!, scene!.parts), f = runScene(set);
    expect(f.at(-1)![0]).toBeCloseTo(4, 2);
    for (const q of f) expect(Math.abs(sceneEnergy(set, q) / sceneEnergy(set, f[0]) - 1)).toBeLessThan(0.001);
  });
  it("a charge circles in a magnetic region at a steady speed", () => {
    const { scene, r } = build({ width: "10 m", height: "10 m", laws: ["regions"], seconds: "6.283185 s", parts: [{ id: "B", type: "region", field: "magnetic", strength: "1 T", x: "0 m", y: "0 m", w: "10 m", h: "10 m" }, { id: "q", type: "charge", charge: "1 C", mass: "1 kg", x: "5 m", y: "7 m", vx: "2 m/s", moves: true }] });
    expect(r.error).toBeUndefined();
    const f = runScene(setup(scene!, scene!.parts));
    // Out of the page turns a positive charge clockwise: radius 2 m, so half a turn later it is 4 m lower.
    expect(f[100][1]).toBeCloseTo(3, 1);
    expect(Math.hypot(f.at(-1)![0] - 5, f.at(-1)![1] - 7)).toBeLessThan(0.05);
    for (const q of f) expect(Math.hypot(q[2], q[3])).toBeCloseTo(2, 6);
  });
  it("a still scene can hold a set question that has a solution", () => {
    const { b, r, scene } = build({ width: "1 m", height: "0.6 m", laws: [], parts: [{ id: "a", type: "charge", charge: "2 uC", x: "0.2 m", y: "0.3 m" }, { id: "c", type: "charge", charge: "2 uC", x: "0.8 m", y: "0.3 m" }, { id: "p", type: "probe", x: "0.3 m", y: "0.3 m" }, { id: "E", type: "meter", of: "p", quantity: "field_x" }], sliders: [{ part: "p", property: "x", label: "Probe position", unit: "cm", min: 25, max: 75, step: 1 }] });
    expect(r.error).toBeUndefined();
    const q = solveQuestion("q", { type: "set", prompt: "Put the probe where the field is zero", concepts: ["field"], why: "They cancel halfway.", view: r.view, controls: ["p.x"], readout: "E", goal: "0 N/C" }, b.views);
    expect(q.solved.goal!.example["p.x"]).toBeCloseTo(50, 6);
    expect(sceneParts(scene!, { "p.x": 0.4 }).find((p) => p.id === "p")!.x).toBe(0.4);
  });
  it.each([
    ["nothing pushes a moving part", { laws: [] }, /No law/],
    ["a moving part without a mass", { parts: [{ id: "a", type: "object", x: "1 m", y: "1 m", moves: true }] }, /mass/],
    ["an unknown part", { parts: [{ id: "a", type: "rocket", x: "1 m", y: "1 m" }] }, /./],
    ["code in a label is only text, but a wrong unit is refused", { parts: [{ id: "a", type: "object", x: "1 kg", y: "1 m", mass: "1 kg", moves: true }] }, /needs a value in m/],
    ["charges that smash together", { seconds: "5 s", laws: ["electric"], parts: [{ id: "a", type: "charge", charge: "1 mC", x: "4 m", y: "3 m", mass: "0.001 kg", moves: true }, { id: "b", type: "charge", charge: "-1 mC", x: "5 m", y: "3 m" }] }, /quickly|light/],
    ["a ball that leaves the picture", { seconds: "9 s", height: "6 m" }, /outside the picture/],
    ["a slider that misses its start", { sliders: [{ part: "ball", property: "vx", label: "Speed", unit: "m/s", min: 5, max: 9, step: 0.5 }] }, /starting value/],
    ["a slider on something fixed by code", { sliders: [{ part: "ball", property: "moves", label: "Speed", unit: "m/s", min: 5, max: 9, step: 0.5 }] }, /can't change/],
  ])("refuses %s", (_, more, msg) => expect(build(more).r.error).toMatch(msg));
});
describe("real data tool", () => {
  it("finds Kepler's pattern and refuses invented data", () => {
    const b = newBench("m"), r = runTool("show_real_data", JSON.stringify({ dataset: "planets", x: "r", y: "T", ask: "How does the period grow?" }), b, ["show_real_data"]).result as Record<string, string>;
    const q = solveQuestion("q", { type: "pattern", prompt: "How does the period depend on distance?", concepts: ["orbits"], why: "Kepler's third law.", view: r.view, change: "r", measure: "T" }, b.views);
    expect(q.solved.correct).toBe("p1.5");
    expect(runTool("show_real_data", JSON.stringify({ dataset: "my-data", x: "r", y: "T", ask: "How does it grow?" }), b, ["show_real_data"]).result.error).toMatch(/no data set/);
  });
});

it("ties questions and bubbles to the plan's idea names", () => {
  const b = newBench("p", { names: ["Refraction", "Refractive index"] });
  const ask = (concepts: string[]) => runTool("ask_question", { type: "explain", prompt: "Why does the light bend at the surface?", concepts, why: "Its speed changes there.", model_answer: "Light travels slower in water, so its path turns toward the normal.", look_for: ["the speed changes"] }, b).result;
  expect(ask(["bending"]).error).toMatch(/Refractive index/);
  const id = ask(["refractive index", "bending"]).question as string;
  expect(b.questions[id].spec.concepts).toEqual(["Refractive index"]);
  const idea = (name: string) => ({ name, aka: [], sentence: "Light changes direction where its speed changes.", area: "waves" });
  expect(runTool("update_graph", { ideas: [idea("Refraction"), idea("Light")], links: [{ from: "Refraction", to: "Light", type: "needs", sentence: "You need to know light travels as rays to follow its bend." }] }, b).result.error).toMatch(/Refractive index/);
});
