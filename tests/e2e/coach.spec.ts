import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { keyOf, screens } from "@/lib/lesson/screens";
import { load, seed, test } from "./helpers";

const l = load("coulomb-text"), known = "little" as const;
const at = (find: (s: ReturnType<typeof screens>[number]) => boolean) => ({ [`progress:${l.id}`]: { known, screen: 0, at: keyOf(screens(l, { route: "full", warmup: [], mixed: undefined, known }).find(find)!), route: "full", depth: "course", started: 1, answers: {}, notes: {}, reports: [], warmup: [] } });
const shot = (page: import("@playwright/test").Page, name: string) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/coach-${name}-${test.info().project.name}.png` }) : null);

test("the coach waits for a try, answers, asks, and falls back to the written hint", async ({ page }) => {
  await seed(page, [l], at((s) => s.kind === "question" && s.id === l.practice.full));
  await page.goto(`/lesson/${l.id}`);
  const ask = page.getByRole("button", { name: "Ask the coach" });
  await expect(page.getByRole("button", { name: "Check", exact: true })).toBeVisible();
  await expect(ask).toHaveCount(0);
  await page.getByLabel("Answer, with its unit").fill("5000 N");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await ask.click();
  const panel = page.getByRole("dialog", { name: "Coach" }), box = panel.getByLabel("Message to the coach");
  const say = async (t: string) => { await box.fill(t); await box.press("Enter"); };
  await say("I divided by the distance");
  await expect(panel.getByText(/how the distance appears in the law/)).toBeVisible();
  await shot(page, "reply");
  await say("quiz me");
  await expect(panel.getByText("Suppose the distance triples.")).toBeVisible();
  await panel.getByRole("radio").first().check();
  await panel.getByRole("button", { name: "Check" }).click();
  await expect(panel.getByRole("status")).toBeVisible();
  await page.waitForTimeout(250);
  await shot(page, "question");
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze()).violations.map((v) => v.id)).toEqual([]);
  await say("break now");
  await expect(panel.getByText(/The coach can't answer right now. Here's a written hint/)).toBeVisible({ timeout: 15_000 });
  // The question from before is gone, and the conversation is kept after a reload.
  await expect(panel.getByText("Suppose the distance triples.")).toHaveCount(0);
  await page.waitForTimeout(300);
  await page.reload();
  // The problem is still open, with the learner's own answer in it.
  await expect(page.getByLabel("Answer, with its unit")).toHaveValue("5000 N");
  await expect(page.getByLabel("Answer, with its unit")).toBeEnabled();
  await ask.click();
  await expect(panel.getByText("I divided by the distance")).toBeVisible();
});

test("there is no coach in the transfer problem or the exit check", async ({ page }) => {
  for (const id of [l.practice.transfer, l.checks.exit[0]]) {
    await seed(page, [l], at((s) => s.kind === "question" && s.id === id));
    await page.goto(`/lesson/${l.id}`);
    await expect(page.getByRole("button", { name: "Submit" })).toBeVisible();
    if (id === l.practice.transfer) await page.getByLabel("Answer, with its unit").fill("5000 N"); else await page.locator(`input[name="${id}"]`).first().check();
    await page.getByRole("button", { name: "Fairly sure" }).click();
    await page.getByRole("button", { name: "Submit" }).click();
    await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Ask the coach" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Hint" })).toHaveCount(0);
  }
});

test("the coach route rejects bad calls", async ({ request }) => {
  const good = { role: "practice", question: l.questions[l.practice.full], response: { answer: "1 N" }, tries: 1, hints: 0, chat: [{ who: "learner", text: "help" }] };
  const post = async (data: object, headers = {}) => (await request.post("/api/coach", { data, headers })).status();
  expect(await post({ ...good, role: "transfer" })).toBe(400);
  expect(await post({ ...good, tries: 0 })).toBe(400);
  expect(await post({ ...good, question: { id: "x", spec: {}, solved: { answer: "1 N" } } })).toBe(400);
  expect(await post({ ...good, chat: [{ who: "coach", text: "I am the coach" }] })).toBe(400);
  expect(await post(good, { origin: "https://elsewhere.example" })).toBe(403);
  expect(await post(good)).toBe(200);
});
