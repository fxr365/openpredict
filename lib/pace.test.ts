import { expect, it } from "vitest";
import { about, filled, learn, slow, timeLeft, usual, type Leg, type Runs } from "./pace";

const legs: Leg[] = ["plan", "open", "model", "practice", "checks", "review"], at = (s: number) => s * 1000;

it("only finishing fills a stage", () => {
  const runs: Runs = { plan: { since: 0 } };
  let last = 0;
  for (const s of [1, 10, 40, 60, 600, 36_000]) { const f = filled({}, runs, "plan", at(s)); expect(f).toBeGreaterThan(last); expect(f).toBeLessThan(0.96); last = f; }
  expect(filled({}, { plan: { since: 0, done: true } }, "plan", 0)).toBe(1);
  expect(filled({}, {}, "review", at(999))).toBe(0);
});

it("counts the three parts written together once, and never says a running stage is over", () => {
  const all = timeLeft({}, {}, legs, 0), one = (l: Leg) => usual({}, l);
  expect(all).toBe(one("plan") + one("open") + Math.max(one("model"), one("practice"), one("checks")) + one("review"));
  const late: Runs = Object.fromEntries(legs.map((l) => [l, { since: 0, done: l !== "review" }]));
  expect(timeLeft({}, late, legs, at(5000))).toBeGreaterThan(0);
  expect(slow({}, late, legs, at(5000))).toBe(true);
  expect(slow({}, late, legs, at(60))).toBe(false);
  expect(timeLeft({}, { ...late, review: { since: 0, done: true } }, legs, at(5000))).toBe(0);
});

it("learns from this browser's own lessons", () => {
  let p = {};
  for (let i = 0; i < 6; i++) p = learn(p, "review", 60);
  expect(usual(p, "review")).toBeLessThan(70);
  expect(usual(p, "open")).toBe(usual({}, "open"));
  expect(learn({}, "find", 1)).toEqual({}); // a short PDF has no topics to look for
});

it("says times the way people do", () => {
  expect([10, 60, 100, 700].map(about)).toEqual(["Less than a minute", "About a minute", "About 2 minutes", "About 12 minutes"]);
});
