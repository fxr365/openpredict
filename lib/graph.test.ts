import { describe, expect, it } from "vitest";
import { addLesson, connect, dependents, emptyGraph, removeLesson } from "./graph";
import type { Lesson } from "./lesson/schema";

const idea = (name: string, area = "electricity", aka: string[] = []) => ({ name, area, aka, sentence: `About ${name}.` });
const link = (from: string, to: string, type = "needs") => ({ from, to, type, sentence: `${from} and ${to} connect.` });
const lesson = (id: string, ideas: object[], links: object[]) => ({ id, ideas, links, questions: {} }) as unknown as Lesson;

const one = lesson("one", [idea("Coulomb's law"), idea("electric charge"), idea("inverse square law", "electricity", ["1/r² rule"]), idea("Newton's third law", "motion")],
  [link("Coulomb's law", "electric charge"), link("Coulomb's law", "inverse square law"), link("Coulomb's law", "Newton's third law"), link("inverse square law", "electric charge", "is like")]);
const two = lesson("two", [idea("electric field"), idea("the electric charge"), idea("universal gravitation", "gravity")], [link("electric field", "electric charge"), link("electric field", "Coulomb's law", "comes from"), link("Coulomb's law", "universal gravitation", "is like")]);

describe("concept graph", () => {
  const g1 = addLesson(emptyGraph(), one), g2 = addLesson(g1, two);
  it("starts empty and never adds a lesson twice", () => {
    expect(emptyGraph().bubbles).toHaveLength(0);
    expect(addLesson(g1, one)).toEqual(g1);
  });
  it("merges ideas that are already there and never moves them", () => {
    expect(g2.bubbles.filter((b) => /charge/.test(b.name))).toHaveLength(1);
    for (const b of g1.bubbles) expect(g2.bubbles.find((x) => x.id === b.id)).toMatchObject({ x: b.x, y: b.y });
  });
  it("keeps bubbles apart", () => {
    for (const a of g2.bubbles) for (const b of g2.bubbles) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(100);
  });
  it("places a matching idea in another area on the same row", () => {
    const c = g2.bubbles.find((b) => b.name === "Coulomb's law")!, u = g2.bubbles.find((b) => b.name === "Universal gravitation")!;
    expect(Math.abs(c.y - u.y)).toBeLessThan(1);
  });
  it("points every link at real bubbles, with a sentence and no loops", () => {
    const ids = new Set(g2.bubbles.map((b) => b.id));
    for (const e of g2.edges) { expect(ids.has(e.from) && ids.has(e.to)).toBe(true); expect(e.sentence.length).toBeGreaterThan(7); }
    const step = connect(g2, { from: "electric-charge", to: "newton-s-third-law", type: "needs", sentence: "Charge needs the third law." }).graph;
    expect(connect(step, { from: "newton-s-third-law", to: "coulomb-s-law", type: "needs", sentence: "The third law needs Coulomb." }).problem).toMatch(/circle/);
  });
  it("leaves some links for the learner", () => {
    expect(g1.edges.filter((e) => e.missing).length).toBeGreaterThan(0);
    const m = g1.edges.find((e) => e.missing)!;
    const done = connect(g1, { from: m.from, to: m.to, type: m.type, sentence: "I think these connect." });
    expect(done.graph.edges.find((e) => e.id === m.id)).toMatchObject({ by: "learner" });
    expect(done.graph.edges.find((e) => e.id === m.id)!.missing).toBeUndefined();
  });
  it("removes only what no other lesson uses", () => {
    const g = removeLesson(g2, "two");
    expect(g.bubbles.map((b) => b.name)).toContain("Electric charge");
    expect(g.bubbles.map((b) => b.name)).not.toContain("Electric field");
    expect(removeLesson(g, "one").bubbles).toHaveLength(0);
  });
  it("sizes bubbles by what depends on them", () => expect(dependents(g2, "electric-charge")).toBeGreaterThanOrEqual(dependents(g2, "electric-field")));
});
