// The order of a lesson: teach first, then ask. Also old lessons, and the pictures.
import { existsSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PICTURES } from "@/data/pictures";
import { checkLesson, guessProblem } from "@/lib/lesson-maker/check";
import type { Progress } from "@/lib/store";
import { solveQuestion } from "./questions";
import { LessonS, type Lesson } from "./schema";
import { keyOf, screens, UNSURE } from "./screens";
import { dropUntaught, untaught } from "./taught";
import { upgradeLesson, upgradeProgress } from "./upgrade";

const raw = (n: string) => JSON.parse(readFileSync(`tests/lessons/${n}.json`, "utf8"));
const four = (): Lesson => raw("lesson-4-electric-charge");
const order = (l: Lesson, p: Partial<Progress>) => screens(l, { route: "full", warmup: [], ...p } as Progress).map(keyOf);

// These need lessons written by hand in the newer format, which aren't in this repository. They run when the files are in tests/lessons.
const byHand = existsSync("tests/lessons/lesson-4-electric-charge.json");
if (byHand) describe("what a lesson has taught", () => {
  it("finds a word, a unit, a symbol, an idea and an equation nobody explained, and leaves the question out", () => {
    const l = four(), id = l.checks.exit[1];
    l.questions[id] = solveQuestion(id, { type: "value", prompt: "The voltage $V$ between two plates is 9.0 V, and they are 3.0 cm apart. How strong is the electric field?", concepts: ["Voltage and uniform field"], why: "Divide the voltage by the gap.", steps: [{ fn: "electricity.plateField", args: { V: "9.0 V", d: "3.0 cm" } }], wrong: ["30 N/C", "3000 N/C"] }, l.views);
    const found = untaught(l);
    expect(found.map((q) => q.id)).toEqual([id]);
    expect(found[0].needs.map((n) => n.kind)).toEqual(expect.arrayContaining(["word", "symbol", "idea", "equation"]));
    expect(checkLesson(l).map((p) => p.message).join()).toMatch(/hasn't taught by then/);
    const kept = dropUntaught(l);
    expect(kept.dropped).toEqual([id]);
    expect(order(kept, {})).not.toContain(id);
    expect(checkLesson(kept)).toEqual([]);
  });
  it("counts what the learner said they know", () => {
    const l = four(), id = l.checks.exit[1];
    l.questions[id] = solveQuestion(id, { type: "change", prompt: "The electric field where a small charge sits is doubled. What happens to the force on the charge?", concepts: ["Electric field"], why: "The force is the charge times the field.", quantity: "the force", before: [{ fn: "electricity.forceFromField", args: { q: "3.2e-19 C", E: "100 N/C" } }], after: [{ fn: "electricity.forceFromField", args: { q: "3.2e-19 C", E: "200 N/C" } }] }, l.views);
    expect(untaught(l)).toHaveLength(1);
    l.plan.known = ["Electric field"];
    expect(untaught(l)).toEqual([]);
  });
  it("won't take a prediction that needs a formula, a symbol or a number", () => {
    const l = four(), q = l.questions[l.open.question], ask = (prompt: string) => guessProblem({ ...q, spec: { ...q.spec, prompt } } as typeof q);
    expect(guessProblem(q)).toBeNull();
    for (const bad of ["What does the formula say about the can?", "The charge is $q$. Which way does the can go?", "Calculate which way the can rolls."]) expect(ask(bad), bad).not.toBeNull();
  });
});

if (byHand) describe("the order of a lesson", () => {
  const l = four(), at = (list: string[], k: string) => { expect(list).toContain(k); return list.indexOf(k); };
  it("teaches everyone the basics before the first guess, and only checks those who said yes", () => {
    for (const known of ["new", "little"] as const) { const x = order(l, { known }); expect(x.slice(0, 2)).toEqual(["start", "ready"]); for (const id of l.checks.precheck) expect(x).not.toContain(id); }
    expect(order(l, { known: "yes" }).slice(0, 5)).toEqual(["start", ...l.checks.precheck, "ready"]);
    expect(order(l, { known: "yes", route: "problems" } as Partial<Progress>)).not.toContain("predict");
  });
  it("goes from the result to the explanation for a beginner, and asks which student is right after the model", () => {
    const little = order(l, { known: "little" }), prediction = { choice: UNSURE } as Progress["prediction"];
    expect(at(little, "gap")).toBe(at(little, "run") + 1);
    for (const x of [order(l, { known: "new" }), order(l, { known: "little", prediction })]) {
      expect(at(x, "explain")).toBe(at(x, "run") + 1);
      expect(at(x, "gap")).toBeGreaterThan(at(x, "model"));
      expect(at(x, "worked2")).toBeLessThan(at(x, "faded"));
    }
  });
});

describe("lessons and progress in the old format", () => {
  const old = raw("coulomb-text");
  it("still open", () => {
    expect(old.version).toBe(1);
    const l = LessonS.parse(upgradeLesson(old));
    expect(l.upgraded).toBe(true);
    expect(checkLesson(l)).toEqual([]);
    expect(upgradeLesson(l)).toBe(l);
  });
  it("keep the learner's place", () => {
    const l = LessonS.parse(upgradeLesson(old));
    // Old order: start, three checks, two warm-ups, predict, run.
    const warmup = old.checks.warmup.map((question: string) => ({ lesson: l.id, question }));
    const was = { route: "full", warmup, answers: {}, notes: {}, screen: 7 } as unknown as Progress;
    expect(upgradeProgress(l, was).at).toBe("run");
    expect(upgradeProgress(l, { ...was, screen: 0 }).at).toBe("start");
    expect(upgradeProgress(l, { ...was, route: "problems", screen: 4 } as Progress).at).toBe(l.practice.full);
  });
});

it.each(PICTURES.map((p) => [p.id, p] as const))("picture %s has a file, a description, a maker, a licence and a source", (id, p) => {
  const file = `public/pictures/${id}.webp`;
  expect(existsSync(file)).toBe(true);
  expect(statSync(file).size).toBeLessThan(250_000);
  expect(p.alt.length).toBeGreaterThan(20);
  expect(p.by.length).toBeGreaterThan(1);
  expect(p.licence).toMatch(/^(Public domain|CC0|CC BY)/);
  if (p.licence.startsWith("CC")) expect(p.licenceUrl).toMatch(/^https:\/\/creativecommons\.org\//);
  expect(p.source).toMatch(/^https:\/\//);
});
