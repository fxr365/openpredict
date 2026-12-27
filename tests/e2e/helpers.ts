import { expect, test as base, type Page } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { curve, normalized, startSettings, templateOf } from "@/lib/lesson/views";
import { isChoice } from "@/lib/lesson/questions";
import { screens, UNSURE } from "@/lib/lesson/screens";
import { upgradeLesson } from "@/lib/lesson/upgrade";
import { isReview, type AnyLesson, type Lesson, type Question, type View } from "@/lib/lesson/schema";

/** Every test starts as a new visitor to a site with no lessons file, unless it asks for the real one. */
export const test = base.extend({ context: async ({ context }, use) => { await context.route("**/my-lessons.json", (r) => r.fulfill({ json: { app: "openpredict", version: 1, saved: {} } })); await use(context); } });

export const lessonNames = () => readdirSync("tests/lessons").filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
/** A lesson as it was saved, which may be in an older format. */
export const raw = (name: string): AnyLesson => JSON.parse(readFileSync(`tests/lessons/${name}.json`, "utf8"));
export const loadAny = (name: string) => upgradeLesson(raw(name)) as AnyLesson;

export const load = (name: string): Lesson => { const l = loadAny(name); if (isReview(l)) throw new Error(`${name} is a review`); return l; };

/** Puts lessons into this browser the way a learner would: by importing a file. */
export async function seed(page: Page, lessons: AnyLesson[], extra: Record<string, unknown> = {}) {
  await page.goto("/settings");
  const saved = { ...Object.fromEntries(lessons.map((l) => [`lesson:${l.id}`, l])), ...extra };
  await page.getByLabel("Import file").setInputFiles({ name: "export.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ app: "openpredict", version: 1, saved })) });
  await expect(page.getByText(`Added ${lessons.length} lesson`)).toBeVisible();
  // Let the browser finish writing to its storage before leaving the page.
  await page.waitForTimeout(150);
}
const press = async (page: Page, key: string, n: number) => { for (let i = 0; i < n; i++) await page.keyboard.press(key); };

async function slide(page: Page, label: string, from: number, to: number, step: number) {
  await page.getByRole("slider", { name: label, exact: true }).focus();
  const n = Math.round((to - from) / step);
  await press(page, n > 0 ? "ArrowRight" : "ArrowLeft", Math.abs(n));
}

/** Answers a question correctly (or picks a wrong option) using only what the learner has. */
export async function answer(page: Page, q: Question, view: View | undefined, right = true) {
  const s = q.solved, spec = q.spec;
  if (isChoice(q)) {
    const key = right ? s.correct! : (s.temptingKey ?? s.options!.find((o) => o.key !== s.correct)!.key);
    return page.locator(`input[name="${q.id}"]`).nth(s.options!.findIndex((o) => o.key === key)).check();
  }
  switch (spec.type) {
    case "calculate":
      await page.getByLabel(/^Answer, /).fill(right ? s.answer!.replace("−", "-") : "1e30 N");
      if (s.direction) await page.locator(`input[name="${q.id}-dir"]`).nth(s.direction === spec.direction!.positive ? 0 : 1).check();
      return;
    case "measure":
      for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Take a reading" }).click();
      return page.getByLabel(/^Answer, /).fill(s.answer!.replace("−", "-"));
    case "rank": {
      const order = spec.items.map((_, i) => i);
      for (let i = 0; i < order.length; i++) for (let j = order.indexOf(s.order![i]); j > i; j--) {
        const up = page.locator("ol > li").nth(j).getByRole("button").first();
        await up.click();
        [order[j], order[j - 1]] = [order[j - 1], order[j]];
      }
      return;
    }
    case "set": {
      const v = view as Extract<View, { kind: "sim" | "scene" }>, t = templateOf(v), from = startSettings(v);
      for (const c of spec.controls) {
        const p = t.params[c];
        if (p.options) await page.getByRole("button", { name: p.options[s.goal!.example[c]], exact: true }).click();
        // Something dragged has a handle on the picture in place of a slider.
        else if (p.drag) { await page.getByRole("slider", { name: `Move ${p.drag}` }).focus(); const n = Math.round((s.goal!.example[c] - from[c]) / p.step); await press(page, n > 0 ? "ArrowRight" : "ArrowLeft", Math.abs(n)); }
        else await slide(page, p.label, from[c], s.goal!.example[c], p.step);
      }
      return;
    }
    case "fix": return page.locator(`input[name="${q.id}"]`).nth(s.wrongLine!).check();
    case "sketch": {
      const c = normalized(curve(view as Extract<View, { kind: "graph" }>));
      for (let i = 0; i < 7; i++) {
        const y = c[Math.round((i / 6) * (c.length - 1))].y, n = Math.round((y - 0.5) / 0.05);
        await page.getByRole("slider", { name: `Your line, point ${i + 1} of 7` }).focus();
        await press(page, n > 0 ? "ArrowUp" : "ArrowDown", Math.abs(n));
      }
      return;
    }
    case "draw_forces": {
      const v = view as Extract<View, { kind: "forces" }>, top = Math.max(...v.forces.map((f) => f.size));
      for (const [i, f] of v.forces.entries()) {
        await page.getByRole("button", { name: f.name, exact: true }).click();
        await page.getByRole("slider", { name: new RegExp(`^${f.name}:`) }).focus();
        const turn = ((Math.round((f.angle - (45 + i * 70)) / 15) % 24) + 24) % 24;
        await press(page, "ArrowLeft", turn);
        const len = Math.round((f.size / top - 0.6) / 0.1);
        await press(page, len > 0 ? "ArrowUp" : "ArrowDown", Math.abs(len));
      }
      return;
    }
    case "explain": return page.getByLabel("Your explanation").fill("Because the forces are a pair, they match.");
  }
}

/** Plays a whole lesson. `onScreen` runs on every screen before it is answered. */
export async function play(page: Page, l: AnyLesson, opts: { /** What they say about the topic. "A little" unless this is set. */ known?: "new" | "little" | "yes"; pass?: boolean; /** Picks "I'm not sure" instead of guessing. */ unsure?: boolean; onScreen?: (kind: string, i: number) => Promise<void>; onAnswered?: (i: number) => Promise<void> } = {}) {
  await page.goto(`/lesson/${l.id}`);
  const known = opts.pass ? "yes" : (opts.known ?? "little");
  const list = screens(l, { route: opts.pass ? "problems" : "full", warmup: [], mixed: undefined, known, prediction: { choice: opts.unsure ? UNSURE : "", reason: "", confidence: 0 } });
  const go = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" }).click();
  const why = "Because of how the distance and the charges set the force";
  for (const [i, s] of list.entries()) {
    await expect(page.getByRole("main")).toBeVisible();
    await opts.onScreen?.(s.kind === "question" ? s.role : s.kind, i);
    const ask = async (id: string, right = true) => {
      const q = l.questions[id];
      await answer(page, q, q.spec.view ? l.views[q.spec.view] : undefined, right);
    };
    if (s.kind === "start") { if (!isReview(l)) await page.getByLabel({ new: "New to me", little: "A little", yes: "Yes" }[known], { exact: true }).check(); await go("Start"); continue; }
    if (s.kind === "question") {
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(s.title);
        await ask(s.id);
        if (s.role === "transfer" || s.role === "exit") await go("Fairly sure");
        await go(/^(Submit|Check)$/);
        if (s.role === "precheck") continue;
        if (l.questions[s.id].spec.type !== "explain") await expect(page.getByRole("status").filter({ hasText: /right|got it|fits|every force|wrong line|same shape|matches|planted|line/i }).first()).toBeVisible();
        await opts.onAnswered?.(i);
        if (s.role === "experiment") await page.getByLabel(/What result would have shown/).fill(why);
        await go("Continue");
        continue;
    }
    if (s.kind === "compare") { await page.getByLabel(/What changes on the hidden side/).fill(why); await go("Compare"); await go("Start the problems"); continue; }
    if (s.kind === "connect") {
      if (await page.getByRole("button", { name: "Show me the links" }).isVisible()) await go("Show me the links");
      await go("Finish");
      continue;
    }
    if (isReview(l)) { await go("Continue"); continue; }
    switch (s.kind) {
      case "ready": case "explain": await go("Continue"); break;
      case "predict": {
        if (opts.unsure) { await page.getByLabel("I'm not sure").check(); await opts.onAnswered?.(i); await go("Show me what happens"); break; }
        await ask(l.open.question, false);
        await page.getByLabel(/Why do you think so/).fill(why);
        await go("Certain");
        await go("Lock in my prediction");
        break;
      }
      case "run": if (opts.unsure) { await expect(page.getByText("You predicted")).toHaveCount(0); await go("Continue"); break; } await expect(page.getByText("You predicted")).toBeVisible(); await page.getByLabel("No", { exact: true }).check(); await go("Continue"); break;
      case "gap": await page.locator('input[name="student"]').first().check(); await page.getByLabel("What makes it fit?").fill(why); await go("Compare"); await go("Continue"); break;
      case "again": await ask(l.open.question); await go("Check"); await go("Continue"); break;
      case "model": await page.getByLabel(/Say the main idea/).fill(why); await go("Continue"); break;
      case "graph":
        if (l.views[l.model.graph].kind === "graph") { await page.getByRole("slider", { name: "Your line, point 1 of 7" }).focus(); await page.keyboard.press("ArrowUp"); await go("Show the graph"); }
        await go("Continue"); break;
      case "equations": await go("Continue"); break;
      case "worked": case "worked2":
        for (let n = 0; n < 40; n++) {
          if (await page.getByRole("button", { name: "Compare" }).isVisible()) { await page.locator("#why").fill(why); await go("Compare"); }
          else if (await page.getByRole("button", { name: "Next line" }).isVisible()) await go("Next line");
          else break;
        }
        await go("Continue"); break;
      case "faded": await ask(l.practice.faded); await go("Check"); await go("Continue"); break;
      case "summary": if (!opts.unsure) await expect(page.getByText("Your prediction").first()).toBeVisible({ visible: !opts.pass }); await go("Continue"); break;
    }
  }
  await expect(page).toHaveURL("/");
}
