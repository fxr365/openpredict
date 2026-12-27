// Every saved lesson must still pass every check, whenever the prompts, model or engine change.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseQuantity } from "@/lib/physics";
import { checkLesson } from "@/lib/lesson-maker/check";
import { hintsFor, isChoice, mark, type Response } from "@/lib/lesson/questions";
import { pickWarmup, screens } from "@/lib/lesson/screens";
import { isReview, type AnyLesson, type Lesson, type Question, type View } from "@/lib/lesson/schema";
import { curve, normalized } from "@/lib/lesson/views";
import { untaught } from "@/lib/lesson/taught";
import { upgradeLesson } from "@/lib/lesson/upgrade";
import type { Progress } from "@/lib/store";
import { WORKED } from "./worked";

const names = existsSync("tests/lessons") ? readdirSync("tests/lessons").filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)) : [];
const load = (n: string): AnyLesson => upgradeLesson(JSON.parse(readFileSync(`tests/lessons/${n}.json`, "utf8"))) as AnyLesson;

/** What a learner who knows the answer would send. */
export function rightAnswer(q: Question, view?: View): Response {
  const s = q.solved;
  if (isChoice(q)) return { choice: s.correct };
  switch (q.spec.type) {
    case "rank": return { order: s.order };
    case "fix": return { line: s.wrongLine };
    case "set": return { settings: s.goal!.example };
    case "draw_forces": return { arrows: (view as Extract<View, { kind: "forces" }>).forces.map((f, _, a) => ({ name: f.name, angle: f.angle, size: f.size / Math.max(...a.map((x) => x.size)) })) };
    case "sketch": return { points: normalized(curve(view as Extract<View, { kind: "graph" }>)).filter((_, i) => i % 27 === 0) };
    case "explain": return { text: "The forces are a pair." };
    default: return { answer: s.answer!.replace("−", "-"), direction: s.direction };
  }
}

describe.each(names)("%s", (name) => {
  const l = load(name), qs = Object.values(l.questions), viewOf = (q: Question) => (q.spec.view ? l.views[q.spec.view] : undefined);
  it("passes every lesson check", () => expect(checkLesson(l)).toEqual([]));
  if (isReview(l)) it("asks every problem once and says which lesson it came from", () => {
    expect(screens(l, { route: "full", warmup: [] }).flatMap((s) => (s.kind === "question" ? [s.id] : []))).toEqual(l.review.problems.map((p) => p.question));
    for (const p of l.review.problems) expect(l.review.lessons[p.from]).toBeDefined();
  });
  else it("has all eight steps", () => expect(new Set(screens(l, { route: "full", warmup: [] }).map((s) => s.step)).size).toBe(8));
  it.each(qs.map((q) => [q.id, q.spec.type, q] as const))("%s (%s) accepts the right answer", (_, type, q) => {
    expect(mark(q, rightAnswer(q, viewOf(q)), viewOf(q)).right).toBe(type === "explain" ? null : true);
  });
  it("rejects every wrong option", () => { for (const q of qs) if (isChoice(q)) for (const o of q.solved.options!) if (o.key !== q.solved.correct) expect(mark(q, { choice: o.key }).right).toBe(false); });
  it("rejects a calculated answer that is 20% off", () => { for (const q of qs) if (q.spec.type === "calculate") { const a = parseQuantity(q.solved.answer!)!; expect(mark(q, { answer: `${a.raw * 1.2} ${a.unit}`, direction: q.solved.direction }).right).toBe(false); } });
  it("has hints for each practice problem", () => { for (const id of isReview(l) ? l.review.problems.map((p) => p.question).filter((id) => l.questions[id].spec.type === "calculate") : [l.practice.faded, l.practice.full]) expect(hintsFor(l.questions[id])).toHaveLength(3); });
  it.each(Object.entries(WORKED[name] ?? {}))("%s agrees with the solution worked by hand", (id, [value, unit]) => {
    const got = parseQuantity(l.questions[id].solved.answer!.replace("−", "-"))!, want = parseQuantity(`${value} ${unit}`)!;
    expect(Math.abs(Math.abs(got.value) / Math.abs(want.value) - 1)).toBeLessThan(0.01);
    expect(got.dim).toEqual(want.dim);
  });
  it("has a hand-worked solution for every calculated answer", () => expect(qs.filter((q) => q.spec.type === "calculate" && !WORKED[name]?.[q.id]).map((q) => q.id)).toEqual([]));
});
// These need lessons written by hand in the newer format, which aren't in this repository. They run when the files are in tests/lessons.
if (names.includes("lesson-5-coulombs-law")) describe("the first questions", () => {
  const five = load("lesson-5-coulombs-law") as Lesson, six = load("lesson-6-electric-fields") as Lesson;
  it("never come from a lesson that was only opened", () => {
    const opened = { answers: { [five.checks.precheck[0]]: { right: false } } } as unknown as Progress;
    const slip = [{ id: "1", text: "", concepts: five.questions[five.checks.later[0]].spec.concepts, lesson: five.id, question: five.checks.precheck[0], at: 1 }];
    expect(pickWarmup(six, [{ lesson: five, progress: opened }], slip, new Set())).toEqual([]);
    expect(pickWarmup(six, [{ lesson: five, progress: { ...opened, done: 1 } }], slip, new Set()).map((r) => r.lesson)).toEqual([five.id]);
  });
  it("can't have the prediction's answer given away by the words explained before it", () => {
    const l = structuredClone(six), q = l.questions[l.open.question].solved;
    l.ready.words[0].meaning = `At any point, ${q.options!.find((o) => o.key === q.correct)!.text.toLowerCase()}`;
    expect(checkLesson(l).map((p) => p.message).join()).toMatch(/gives the prediction's answer away/);
  });
  it.each(names.filter((n) => n.startsWith("lesson-")))("are taught before they're asked in %s", (n) => {
    const l = load(n) as Lesson;
    expect(l.upgraded).toBeUndefined();
    expect(l.ready.words.length).toBeGreaterThan(2);
    expect(l.views[l.ready.view!].kind).toBe("picture");
    expect(untaught(l)).toEqual([]);
    expect(l.dropped ?? []).toEqual([]);
  });
});
describe("the site", () => {
  it("only offers its own lessons, if it has any, when they pass the same checks", () => {
    const mine = existsSync("public/my-lessons.json") ? Object.entries(JSON.parse(readFileSync("public/my-lessons.json", "utf8")).saved) : [];
    for (const [key, l] of mine) { expect(key).toBe(`lesson:${(l as AnyLesson).id}`); expect(checkLesson(l), key).toEqual([]); }
  });
  it("has no lesson built into its code", () => {
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? walk(`${d}/${f.name}`) : [`${d}/${f.name}`]));
    for (const f of [...walk("app"), ...walk("components"), ...walk("lib"), ...walk("data")].filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith(".test.ts"))) expect(readFileSync(f, "utf8"), f).not.toMatch(/tests\/(lessons|recorded)/);
  });
});
