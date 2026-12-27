import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { keyOf, screens } from "@/lib/lesson/screens";
import { load, seed, test } from "./helpers";

const l = load("coulomb-text"), known = "little" as const;
const at = (find: (s: ReturnType<typeof screens>[number]) => boolean) => ({ [`progress:${l.id}`]: { known, screen: 0, at: keyOf(screens(l, { route: "full", warmup: [], mixed: undefined, known }).find(find)!), route: "full", depth: "course", started: 1, answers: {}, notes: {}, reports: [], warmup: [] } });

test("the learner can ask about the screen they are on, and the AI knows which it is", async ({ page }) => {
  await seed(page, [l], at((s) => s.kind === "ready"));
  await page.goto(`/lesson/${l.id}`);
  const side = page.getByRole("button", { name: "Ask AI" }), panel = page.getByRole("dialog", { name: "Ask about this" }), box = panel.getByLabel("Message to the AI");
  await expect(side).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ask-button-${test.info().project.name}.png` });
  // The AI is only called when a question is sent, never by opening a lesson or the panel.
  let calls = 0;
  page.on("request", (r) => { if (r.url().includes("/api/")) calls++; });
  await page.reload();
  await side.click();
  await expect(side).toHaveCount(0);
  await box.press("Enter");
  await box.fill("What is a charge");
  await page.waitForTimeout(500);
  expect(calls).toBe(0);
  await box.fill("What is a charge?");
  await box.press("Enter");
  await expect(panel.getByText(`You are in ${l.plan.title}, at Get ready, step 1 of 8, on Start with the basics.`)).toBeVisible();
  expect(calls).toBe(1);
  await page.waitForTimeout(250);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ask-panel-${test.info().project.name}.png` });
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze()).violations.map((v) => v.id)).toEqual([]);
  // The next screen is another place, and the conversation is kept.
  await panel.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  if (await page.getByRole("heading", { name: "Check the basics" }).count()) return;
  await side.click();
  await expect(panel.getByText("What is a charge?")).toBeVisible();
  await box.fill("What are they asking me?");
  await box.press("Enter");
  await expect(panel.getByText(/at Predict, step 2 of 8/)).toBeVisible();
  await box.fill("break now");
  await box.press("Enter");
  await expect(panel.getByText(/The AI service had a problem|check its key/)).toBeVisible({ timeout: 15_000 });
});

test("asking waits until the learner has answered the problem they do alone", async ({ page, request }) => {
  await seed(page, [l], at((s) => s.kind === "question" && s.id === l.practice.transfer));
  await page.goto(`/lesson/${l.id}`);
  const side = page.getByRole("button", { name: "Ask AI" }), panel = page.getByRole("dialog", { name: "Ask about this" });
  await side.click();
  await expect(panel.getByText(/try alone/)).toBeVisible();
  await expect(panel.getByLabel("Message to the AI")).toHaveCount(0);
  await panel.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "I don't know yet" }).click();
  await side.click();
  const box = panel.getByLabel("Message to the AI");
  await box.fill("Why is it that?");
  await box.press("Enter");
  await expect(panel.getByText(/at Transfer, step 7 of 8/)).toBeVisible();
  expect((await request.post("/api/ask", { data: { chat: [] } })).status()).toBe(400);
  expect((await request.post("/api/ask", { data: {}, headers: { origin: "https://elsewhere.example" } })).status()).toBe(403);
});

test("settings can turn the button off and on again", async ({ page }) => {
  await seed(page, [l], at((s) => s.kind === "ready"));
  const choice = page.getByRole("group", { name: "Ask AI button" }), side = page.getByRole("button", { name: "Ask AI" });
  await expect(choice.getByRole("button", { name: "On" })).toHaveAttribute("aria-pressed", "true");
  await choice.getByRole("button", { name: "Off" }).click();
  await expect(choice.getByRole("button", { name: "Off" })).toHaveAttribute("aria-pressed", "true");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ask-setting-${test.info().project.name}.png` });
  await page.waitForTimeout(150);
  await page.goto(`/lesson/${l.id}`);
  await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
  await expect(side).toHaveCount(0);
  await page.goto("/settings");
  await choice.getByRole("button", { name: "On" }).click();
  await page.waitForTimeout(150);
  await page.goto(`/lesson/${l.id}`);
  await expect(side).toBeVisible();
});
