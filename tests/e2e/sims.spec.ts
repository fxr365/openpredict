import { expect } from "@playwright/test";
import { test } from "./helpers";
import { build } from "esbuild";
import { mkdirSync } from "node:fs";
import type { Scene } from "@/lib/lesson/schema";

const SCENES: Scene[] = [
  { width: 4, height: 3, seconds: 2.5, laws: ["springs", "gravity"], sliders: [], parts: [{ id: "s", type: "spring", x: 2, y: 2.9, to: "b", k: 20, length: 1 }, { id: "b", type: "object", label: "bucket", x: 2.4, y: 1.3, mass: 1, moves: true }, { id: "t", type: "trace", of: "b" }, { id: "g", type: "graph", of: "b", quantity: "height" }] },
  { width: 0.1, height: 0.06, seconds: 5e-9, laws: ["regions"], sliders: [], parts: [{ id: "p", type: "plates", label: "charged plates", x: 0.02, y: 0.02, w: 0.05, h: 0.02, strength: 1e4, angle: 270 }, { id: "e", type: "charge", label: "electron", charge: -1.6e-19, mass: 9.11e-31, x: 0.005, y: 0.03, vx: 1.8e7, moves: true }, { id: "t", type: "trace", of: "e" }] },
  { width: 10, height: 10, seconds: 4, laws: ["regions"], sliders: [], parts: [{ id: "B", type: "region", field: "magnetic", strength: 1, x: 1, y: 1, w: 8, h: 8 }, { id: "q", type: "charge", label: "ion", charge: 1, mass: 1, x: 5, y: 7, vx: 2, moves: true }, { id: "t", type: "trace", of: "q" }] },
  { width: 1, height: 0.6, seconds: 1, laws: [], sliders: [{ part: "p", property: "x", label: "Probe", unit: "cm", min: 25, max: 75, step: 1 }], parts: [{ id: "a", type: "charge", label: "left", charge: 2e-6, x: 0.2, y: 0.3 }, { id: "c", type: "charge", label: "right", charge: -2e-6, x: 0.8, y: 0.3 }, { id: "f", type: "surface", y: 0.05 }, { id: "p", type: "probe", x: 0.4, y: 0.45 }] },
];

test("every sim draws at its start, its limits and before the reveal", async ({ page }, info) => {
  const out = await build({ stdin: { contents: `export { DRAW, sketchHandles } from "@/components/sims/draw"; export { TEMPLATES, si, defaults, sceneTemplate } from "@/lib/sims"; export { sceneProblem } from "@/lib/sims/scene";`, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "iife", globalName: "Sims", tsconfig: "tsconfig.json" });
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await page.addScriptTag({ content: out.outputFiles[0].text });
  const w = info.project.name === "phone" ? 342 : 544;
  const ids = await page.evaluate(({ w, scenes }) => {
    const { DRAW, TEMPLATES, si, defaults, sceneTemplate, sceneProblem } = (window as never as { Sims: typeof import("@/components/sims/draw") & typeof import("@/lib/sims") & typeof import("@/lib/sims/scene") }).Sims;
    for (const s of scenes) { const bad = sceneProblem(s); if (bad) throw new Error(bad); }
    const all = [...TEMPLATES, ...scenes.map(sceneTemplate)];
    const css = getComputedStyle(document.documentElement), v = (n: string) => css.getPropertyValue(n).trim();
    const c = { text: v("--foreground"), quiet: v("--muted-foreground"), line: v("--border"), panel: v("--card"), raised: v("--secondary"), pos: v("--positive"), neg: v("--negative"), pred: v("--prediction") };
    document.body.innerHTML = "";
    document.body.style.cssText = "display:grid;grid-template-columns:repeat(2,max-content);gap:12px;padding:12px;height:auto;overflow:visible";
    for (const t of all) {
      const h = Math.round(Math.max(230, Math.min(460, w * (t.world ? (t.world.y1 - t.world.y0) / (t.world.x1 - t.world.x0) : 0.6))));
      const paint = (settings: Record<string, number>, at: number, reveal: boolean, keep: boolean) => {
        const el = document.createElement("canvas"), s = si(t, settings), track = t.track?.(s), i = track ? Math.floor((track.frames.length - 1) * at) : 0;
        el.width = w * 2; el.height = h * 2; el.style.cssText = `width:${w}px;height:${h}px;background:${c.panel};border-radius:16px`;
        const ctx = el.getContext("2d")!; ctx.scale(2, 2);
        const W = t.world, u = W ? Math.min(w / (W.x1 - W.x0), h / (W.y1 - W.y0)) : 1;
        DRAW[t.id]({ ctx, w, h, s, t, show: new Set(Object.keys(t.shows)), reveal, c, u, frame: track?.frames[i], past: track?.frames.slice(0, i + 1), frames: track?.frames,
          X: (m: number) => w / 2 + (m - (W ? (W.x0 + W.x1) / 2 + (t.mid?.(s) ?? 0) : 0)) * u, Y: (m: number) => h / 2 - (m - (W ? (W.y0 + W.y1) / 2 : 0)) * u });
        if (keep) { el.id = t.id; document.body.append(el); }
      };
      paint(defaults(t), 0.6, true, true);
      paint(defaults(t), 0, false, false);
      for (const [k, p] of Object.entries(t.params)) for (const x of [p.min, p.max]) for (const at of [0, 1]) paint({ ...defaults(t), [k]: x }, at, true, false);
    }
    return all.map((t) => t.id);
  }, { w, scenes: SCENES });
  expect(ids.length).toBeGreaterThan(5);
  if (process.env.SHOTS) {
    mkdirSync(process.env.SHOTS, { recursive: true });
    await page.setViewportSize({ width: w * 2 + 40, height: 800 });
    const all = await page.locator("canvas").all();
    for (let i = 0; i < all.length; i += 8) {
      const a = (await all[i].boundingBox())!, z = (await all[Math.min(i + 7, all.length - 1)].boundingBox())!;
      await page.screenshot({ path: `${process.env.SHOTS}/sims-${info.project.name}-${i / 8}.png`, fullPage: true, clip: { x: 0, y: a.y - 6, width: w * 2 + 40, height: z.y + z.height - a.y + 12 } });
    }
  }
});
