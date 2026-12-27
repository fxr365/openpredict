import { describe, expect, it } from "vitest";
import { allFns, evalFn, getFn, parseUnit } from "@/lib/physics";
import { DATA, dataPower, getData } from "./index";
import { HANDS_ON, handsOnFor } from "./hands-on";

describe("real data", () => {
  it.each(DATA.map((d) => [d.id, d] as const))("%s is complete and says where it came from", (_, d) => {
    expect(d.url).toMatch(/^https:\/\//);
    expect(d.licence.length).toBeGreaterThan(20);
    for (const c of d.columns) { expect(parseUnit(c.unit), c.unit).not.toBeNull(); for (const r of d.rows) expect(r.values[c.key], `${r.name} ${c.key}`).toBeGreaterThan(0); }
  });
  it.each(DATA.map((d) => [d.id, d] as const))("%s follows Kepler's third law, so the columns were read correctly", (_, d) => {
    expect(dataPower(d, "r", "T")).toBeCloseTo(1.5, 2);
    const k = d.rows.map((r) => r.values.T ** 2 / r.values.r ** 3);
    // NASA prints 59,800 days and 4515 million km for Neptune, which sit 2.6% off the exact law.
    for (const x of k) expect(Math.abs(x / k[0] - 1)).toBeLessThan(0.03);
  });
  it("planet masses and radii give the printed escape speeds", () => {
    for (const r of getData("planets")!.rows) expect(Math.abs(evalFn(getFn("gravity.escapeSpeed")!, { M: r.values.M, r: r.values.R * 1000 }) / (r.values.ve * 1000) - 1), r.name).toBeLessThan(0.03);
  });
  it("links every hands-on idea to something the engine calculates", () => { for (const h of HANDS_ON) expect(allFns().some((f) => h.fns.test(f.id)), h.id).toBe(true); expect(handsOnFor(["electricity.force"])).toBe("comb"); expect(handsOnFor(["modern.timeDilation"])).toBeUndefined(); });
  it("suggests nothing dangerous", () => { for (const h of HANDS_ON) expect(JSON.stringify(h)).not.toMatch(/mains|flame|candle|match(es)?\b|laser|magnet|throw|launch|boil|hot\b|knife|battery/i); });
});
