import { expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { load, loadAny, test } from "./helpers";

const MOCK = "http://localhost:3218";

test("a learner adds their own key, uses it, and can remove it", async ({ page }) => {
  const sent: (string | undefined)[] = [];
  await page.route("**/api/**", (r) => { sent.push(r.request().headers()["x-own-ai"]); return r.continue(); });
  await page.goto("/");
  await page.getByRole("link", { name: "Add yours in Settings" }).click();
  await page.getByLabel("Provider").selectOption("other");
  await page.getByLabel("Address").fill(MOCK);
  await page.getByLabel("Key", { exact: true }).fill("my-own-key");
  await page.getByRole("button", { name: "Find models" }).click();
  await expect(page.getByText("Found 2 models")).toBeVisible();
  await page.getByLabel("Model", { exact: true }).fill("no-tools");
  await page.getByRole("button", { name: "Save and test" }).click();
  await expect(page.getByText(/didn't use the site's tools/)).toBeVisible();
  await page.getByLabel("Model", { exact: true }).fill("good-model");
  await page.getByRole("button", { name: "Save and test" }).click();
  await expect(page.getByText("It works, and it's saved in this browser.")).toBeVisible();
  // It goes with the requests that need it, and into nothing that is exported.
  await page.goto("/");
  await expect(page.getByText("Making lessons needs an AI key")).toHaveCount(0);
  await page.getByLabel("What physics do you want to learn?").fill("sourdough");
  await page.keyboard.press("Enter");
  await expect(page.getByText("This is about baking bread, not physics.")).toBeVisible();
  expect(JSON.parse(sent.at(-1)!)).toEqual({ base: MOCK, key: "my-own-key", model: "good-model" });
  await page.goto("/settings");
  await expect(page.getByLabel("Model", { exact: true })).toHaveValue("good-model");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export everything" }).click()]);
  expect(readFileSync((await file.path())!, "utf8")).not.toContain("my-own-key");
  await page.getByRole("button", { name: "Remove key" }).click();
  await page.reload();
  await expect(page.getByLabel("Key", { exact: true })).toHaveValue("");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("my-own-key");
});

test("lessons downloaded by one person open for another, without their progress", async ({ page, browser }) => {
  const a = load("coulomb-text"), b = loadAny("gravity-topic");
  await page.goto("/lessons");
  await page.getByLabel("Lessons file").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ app: "openpredict", version: 1, saved: { [`lesson:${a.id}`]: a, [`lesson:${b.id}`]: b } })) });
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(2);
  await page.goto(`/lesson/${a.id}`);
  await page.getByLabel("A little", { exact: true }).check();
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForTimeout(200);
  await page.goto("/settings");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download my lessons" }).click()]);
  const other = await (await browser.newContext({ baseURL: test.info().project.use.baseURL })).newPage();
  await other.goto("/");
  await other.getByLabel("Lessons file").setInputFiles((await file.path())!);
  await expect(other).toHaveURL(/\/lessons$/);
  await expect(other.getByRole("main").getByRole("listitem")).toHaveCount(2);
  await expect(other.getByText(/^Not started/)).toHaveCount(2);
});
