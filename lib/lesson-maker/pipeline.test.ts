import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import type { Lesson } from "@/lib/lesson/schema";
import { upgradeLesson } from "@/lib/lesson/upgrade";
import { solveQuestion } from "@/lib/lesson/questions";
import { brokenCharge, newBench, runTool } from "@/lib/tools/bench";
import { checkLesson } from "./check";
import { makeLesson } from "./make";
import { follow, kept, reviewLesson } from "./pipeline";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("hands the reviewer's notes back when its reply is cut off, so a find isn't lost", async () => {
  vi.stubEnv("OPENCODE_API_KEY", "test"); vi.stubEnv("OPENCODE_TOTAL_USD_LIMIT", "99"); vi.stubEnv("OPENCODE_DAILY_USD_LIMIT", "99");
  const lesson: Lesson = upgradeLesson(JSON.parse(readFileSync("tests/lessons/coulomb-text.json", "utf8"))) as Lesson;
  const old = lesson.model.model.plain, first = old.split(/(?<=\.) /)[0];
  const replies = [
    { finish_reason: "length", message: { content: null, reasoning_content: "The plain model starts badly. That is wrong physics." } },
    { finish_reason: "tool_calls", message: { content: null, tool_calls: [{ id: "a", type: "function", function: { name: "report", arguments: JSON.stringify({ issues: [{ path: "model.model.plain", problem: "Starts badly", find: first, replacement: "Two charges always push or pull on each other equally hard.", severity: "wrong" }] }) } }] } },
  ];
  const sent: string[] = [];
  vi.stubGlobal("fetch", async (_: string, init: { body: string }) => { sent.push(init.body); return Response.json({ choices: [replies[sent.length - 1]], usage: { cost: 0 } }); });
  const r = await reviewLesson(lesson, "");
  expect(sent).toHaveLength(2);
  expect(JSON.parse(sent[1]).messages.at(-2).content).toContain("That is wrong physics");
  expect(r.fixed).toBe(1);
  expect(r.lesson.model.model.plain).toMatch(/^Two charges always push or pull/);
});

it("drops cut-off thinking in a long tool loop, where it would be paid for every turn", () => {
  const cut = { finish: "length", message: { role: "assistant" as const, content: null, reasoning_content: "long ".repeat(100) } };
  expect(kept(cut).content).not.toContain("long long");
  expect(kept({ ...cut, finish: "stop" })).toBe(cut.message);
});

it("changes the calculation when a correction changes a number in the story, or refuses the correction", () => {
  const before: Lesson = upgradeLesson(JSON.parse(readFileSync("tests/lessons/coulomb-text.json", "utf8"))) as Lesson;
  const id = before.practice.full, prompt = "Two beads carry 3.0 μC and 5.0 μC, 25 cm apart. How strong is the force?";
  before.questions[id] = solveQuestion(id, { type: "calculate", prompt, concepts: ["force"], why: "It follows Coulomb's law.", steps: [{ fn: "electricity.force", args: { q1: "3.0 uC", q2: "5.0 uC", r: "25 cm" } }] }, {});
  const edit = (to: string) => {
    const after = structuredClone(before);
    after.questions[id].spec.prompt = to;
    return follow(before, after, `questions.${id}.spec.prompt`) && solveQuestion(id, after.questions[id].spec, {}).solved.answer;
  };
  expect(before.questions[id].solved.answer).toBe("2.16 N");
  expect(edit(prompt.replace("beads", "small beads"))).toBe("2.16 N");
  expect(edit(prompt.replace("25 cm", "50 cm"))).toBe("0.540 N");
  expect(edit(prompt.replace("25 cm", "50 cm").replace("3.0", "4.0"))).toBe(false); // two at once: which is which?
  expect(edit(prompt.replace(", 25 cm apart", ""))).toBe(false); // the learner needs that number
  expect(edit(prompt.replace("How", "They weigh 2.0 g. How"))).toBe(false); // a new number from nowhere
});

it("refuses a question that asks for one unit and is marked in another", () => {
  const ask = (end: string) => () => solveQuestion("q", { type: "calculate", prompt: `Two beads carry 3.0 μC and 5.0 μC, 25 cm apart. ${end}`, concepts: ["force"], why: "It follows Coulomb's law.", steps: [{ fn: "electricity.force", args: { q1: "3.0 uC", q2: "5.0 uC", r: "25 cm" } }] }, {});
  expect(ask("Find the force. Give your answer in N/kg.")).toThrow(/asks for an answer in N\/kg/);
  for (const fine of ["Find the force. Give your answer in newtons.", "Find the force in mN.", "What is the force between them in air?", "The ruler is marked in cm. Find the force."]) expect(ask(fine), fine).not.toThrow();
});

it("won't draw an object held still with forces that don't balance", () => {
  const draw = (ask: string, forces: object[]) => {
    const b = newBench("m", { existing: [], names: [] });
    runTool("calculate", JSON.stringify({ steps: [{ fn: "electricity.forceFromField", args: { q: "1.60e-19 C", E: "4000 N/C" } }] }), b, ["calculate"]);
    return { b, out: JSON.stringify(runTool("draw_diagram", JSON.stringify({ kind: "forces", object: "electron between two plates", forces, ask }), b, ["draw_diagram"]).result) };
  };
  const pull = { name: "Electric force", angle: 180, size: "6.40e-16 N" }, hold = { name: "Holding force", angle: 0, size: "6.40e-16 N" };
  expect(draw("Draw the forces on the electron while it is held still.", [pull]).out).toMatch(/don't add to zero/);
  expect(draw("Draw the forces on the electron while it is held still.", [pull, hold]).out).toContain("view");
  const { b, out } = draw("Draw the force on the electron as it is let go.", [pull]);
  expect(out).toContain("view");
  expect(JSON.stringify(b.views)).toContain("6.40×10⁻¹⁶ N");
});

it("fails a lesson whose text gives away the value an experiment hides", () => {
  const l: Lesson = upgradeLesson(JSON.parse(readFileSync("tests/lessons/coulomb-text.json", "utf8"))) as Lesson, h = l.questions[l.model.experiment!].solved.hidden!;
  expect(checkLesson(l)).toEqual([]);
  l.model.contradiction += ` Even a charge of ${h.value * 1e6} μC gives equal arrows.`;
  expect(checkLesson(l).map((p) => p.message).join()).toMatch(/hidden value/);
});

it("refuses a charge that is a fraction of an electron's", () => {
  const q = (t: string) => brokenCharge({ steps: [{ args: { q: t } }] });
  for (const bad of ["-4.0e-19 C", "2.4e-19 C", "1.0e-19 C"]) expect(q(bad), bad).toBe(bad);
  for (const fine of ["1.60e-19 C", "-1.6e-19 C", "3.2e-19 C", "4.8e-19 C", "1.1e-18 C", "1 e", "-3 e", "2.0 uC", "3.0 nC", "4 N/C", "1.07e-19 C"]) expect(q(fine), fine).toBeUndefined();
  expect(brokenCharge({ wrong: ["2.4e-19 C"] })).toBeUndefined(); // a wrong option may be impossible
});

it("makes a whole lesson that teaches before it asks, from recorded replies", async () => {
  vi.stubEnv("OPENCODE_API_KEY", "test"); vi.stubEnv("OPENCODE_TOTAL_USD_LIMIT", "99"); vi.stubEnv("OPENCODE_DAILY_USD_LIMIT", "99");
  vi.stubGlobal("fetch", async (_: string, init: { body: string }) => {
    const { messages } = JSON.parse(init.body) as { messages: { role: string; content: string }[] };
    const task = messages[0].content.match(/^TASK (\w+)/)![1], turn = messages.filter((m) => m.role === "assistant").length;
    return Response.json({ choices: [JSON.parse(readFileSync(`tests/recorded/coulomb-text/${task}-${turn}.json`, "utf8"))], usage: { cost: 0 } });
  });
  const { lesson, problems } = await makeLesson("Coulomb's law: F = k q1 q2 / r^2.", { kind: "text" }, { id: "replayed" });
  expect(problems).toEqual([]);
  expect(lesson!.version).toBe(2);
  expect(lesson!.upgraded).toBeUndefined();
  expect(lesson!.views[lesson!.ready.view!].kind).toBe("picture");
  expect(lesson!.ready.questions.length).toBeGreaterThan(0);
});
