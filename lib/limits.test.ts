import { expect, it } from "vitest";
import { allow, costOf } from "./limits";

it("counts a cost even when the provider doesn't report one", () => {
  expect(costOf({ cost: 0.004 })).toBe(0.004);
  expect(costOf({ cost: 0 })).toBe(0);
  expect(costOf({ prompt_tokens: 10_000, completion_tokens: 1000 })).toBeCloseTo(0.045);
  expect(costOf(undefined)).toBeGreaterThan(0);
});
it("stops one visitor without stopping others", () => {
  expect([1, 2, 3].map(() => allow("t", "a", 2, 1000))).toEqual([true, true, false]);
  expect(allow("t", "b", 2, 1000)).toBe(true);
});
