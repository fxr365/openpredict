import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { addLesson, emptyGraph } from "@/lib/graph";
import type { Lesson } from "@/lib/lesson/schema";
import { load, seed, test } from "./helpers";

const shot = (page: import("@playwright/test").Page, name: string) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/graph-${name}-${test.info().project.name}.png` }) : null);
const two = () => { const a = load("orbits-topic"), b = load("coulomb-text"); return { lessons: [a, b], graph: addLesson(addLesson(emptyGraph(), a), b) }; };

test("bubbles open their ideas, links and shared problem", async ({ page }, info) => {
  const { lessons, graph } = two(), phone = info.project.name === "phone";
  await seed(page, lessons, { graph });
  await page.goto("/");
  await page.waitForTimeout(400);
  await shot(page, "home");
  await page.goto("/graph");
  await page.waitForTimeout(400);
  await shot(page, "full");
  if (phone) await expect(page.getByRole("heading", { level: 3 }).first()).toBeVisible();
  const e = graph.edges.find((x) => !x.missing)!, b = graph.bubbles.find((x) => x.id === e.from)!, to = graph.bubbles.find((x) => x.id === e.to)!;
  await page.getByRole("button", { name: phone ? new RegExp(`^${b.name}`) : new RegExp(`^${b.name}\\. `) }).first().click();
  const panel = page.getByRole("complementary", { name: "Details" });
  await expect(panel.getByRole("heading", { name: b.name })).toBeVisible();
  await page.waitForTimeout(250);
  await expect(panel.getByRole("heading", { name: b.name })).toBeInViewport();
  await shot(page, "bubble");
  await panel.getByRole("button", { name: `${e.type} ${to.name}` }).click();
  await expect(panel.getByRole("button", { name: "Edit" })).toBeVisible();
  const problem = panel.getByRole("button", { name: "Try a problem using both" });
  if (await problem.isVisible()) { await problem.click(); await expect(panel.getByRole("button", { name: "Check" })).toBeVisible(); await page.waitForTimeout(200); await shot(page, "problem"); }
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze()).violations.map((v) => v.id)).toEqual([]);
  // A lesson can point at one idea.
  await page.goto(`/graph?idea=${to.id}`);
  await expect(panel.getByRole("heading", { name: to.name })).toBeVisible();
});

test("links can be added by the learner, but not in a circle", async ({ page }) => {
  const { lessons, graph } = two(), needs = graph.edges.find((e) => e.type === "needs" && !e.missing)!;
  await seed(page, lessons, { graph });
  await page.goto("/graph");
  await page.getByRole("button", { name: "Connect ideas" }).click();
  const [from, how, to] = [page.getByRole("combobox", { name: "This idea" }), page.getByLabel("Relationship"), page.getByRole("combobox", { name: "This one" })];
  const other = graph.bubbles.filter((b) => b.area !== graph.bubbles[0].area)[0];
  await from.selectOption(graph.bubbles[0].id); await how.selectOption("is like"); await to.selectOption(other.id);
  await page.getByLabel("How, in one sentence").fill("Both follow an inverse-square pattern.");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(page.getByText("Both follow an inverse-square pattern.")).toBeVisible();
  // One idea already needs a second. Make the second need a third, then try to close the circle.
  const third = graph.bubbles.find((b) => !graph.edges.some((e) => [e.from, e.to].includes(b.id) && [needs.from, needs.to].some((n) => [e.from, e.to].includes(n))) && b.id !== needs.from && b.id !== needs.to)!;
  for (const [a, b] of [[needs.to, third.id], [third.id, needs.from]]) {
    await page.reload();
    await page.getByRole("button", { name: "Connect ideas" }).click();
    await from.selectOption(a); await to.selectOption(b);
    await page.getByLabel("How, in one sentence").fill("This one rests on the other.");
    await page.getByRole("button", { name: "Connect", exact: true }).click();
  }
  await expect(page.getByText(/That would make a circle/)).toBeVisible();
});

test("an area with ten ideas can be rebuilt from memory", async ({ page }) => {
  const names = ["Net force", "Mass", "Acceleration", "Velocity", "Displacement", "Friction", "Normal force", "Weight", "Free fall", "Projectile motion", "Air resistance", "Terminal speed"];
  const l = { ...load("orbits-topic"), id: "motion-many", ideas: names.map((name) => ({ name, aka: [], sentence: `${name} is part of motion.`, area: "motion" as const })), links: names.slice(1).map((n, i) => ({ from: n, to: names[Math.floor(i / 2)], type: "needs" as const, sentence: `You need ${names[Math.floor(i / 2)].toLowerCase()} for ${n.toLowerCase()}.` })) } satisfies Lesson;
  await seed(page, [l], { graph: addLesson(emptyGraph(), l) });
  await page.goto("/graph");
  await page.waitForTimeout(400);
  await shot(page, "motion");
  await page.getByRole("button", { name: /Rebuild .* from memory/ }).click();
  const add = async (a: string, b: string) => { await page.getByLabel("This idea").selectOption({ label: a }); await page.getByLabel("This one").selectOption({ label: b }); await page.getByRole("button", { name: "Add link" }).click(); };
  await add("Mass", "Net force");
  await add("Friction", "Free fall");
  await shot(page, "rebuild");
  await page.getByRole("button", { name: "Compare" }).click();
  await expect(page.getByRole("heading", { name: "You both have" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "New links you added here" })).toBeVisible();
  await shot(page, "compare");
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("button", { name: /Rebuild .* from memory/ })).toBeVisible();
});
