import { expect, type Browser } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { load, seed, test } from "./helpers";

// A copy of the site with saving turned on. The other tests use one where it's off.
const l = load("coulomb-text"), h1 = "heading";
let site: ChildProcess, url = "", dir = "";
test.beforeAll(async () => {
  const port = 3240 + test.info().parallelIndex;
  url = `http://localhost:${port}`; dir = mkdtempSync(join(tmpdir(), "op-e2e-"));
  site = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { env: { ...process.env, NEXT_DIST_DIR: ".next-test", OPENPREDICT_SAVE_DIR: dir, OPENCODE_API_KEY: "" }, stdio: "ignore" });
  await expect(async () => expect((await fetch(url)).ok).toBe(true)).toPass({ timeout: 60_000 });
});
test.afterAll(() => { site.kill(); rmSync(dir, { recursive: true, force: true }); });

const computer = async (browser: Browser) => { const c = await browser.newContext({ baseURL: url, viewport: test.info().project.use.viewport }); await c.route("**/my-lessons.json", (r) => r.fulfill({ json: { app: "openpredict", version: 1, saved: {} } })); return c.newPage(); };

test("another computer carries on from the same place", async ({ browser }) => {
  const a = await computer(browser), title = (p: typeof a) => p.getByRole(h1, { level: 1 });
  await seed(a, [l]);
  await expect(a.getByText("Everything is saved.")).toBeVisible();
  await a.getByRole("button", { name: "light" }).click();
  await a.goto(`/lesson/${l.id}`);
  await a.getByLabel("A little", { exact: true }).check();
  await a.getByRole("button", { name: "Start" }).click();
  await a.getByRole("button", { name: "Continue" }).click();
  await expect(title(a)).toHaveText("What do you think will happen?");
  await a.waitForTimeout(1000);

  const b = await computer(browser);
  await b.goto("/lessons");
  await b.goto(`/lesson/${l.id}`);
  await expect(title(b)).toHaveText("What do you think will happen?");
  await expect(b.locator("html")).toHaveClass(/light/);
  // The first one, still open, follows what happens on the second.
  await b.getByRole("button", { name: "Back", exact: true }).click();
  await b.waitForTimeout(1000);
  await a.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(title(a)).toHaveText("Start with the basics");
  // With the server out of reach the lesson goes on, and what was done is sent later.
  await b.route("**/saved", (r) => r.abort());
  await b.getByRole("button", { name: "Continue" }).click();
  await expect(title(b)).toHaveText("What do you think will happen?");
  await b.waitForTimeout(800);
  await b.unroute("**/saved");
  await b.evaluate(() => window.dispatchEvent(new Event("online")));
  await b.waitForTimeout(500);
  await a.reload();
  await expect(title(a)).toHaveText("What do you think will happen?");
  // Deleting is for every computer.
  await a.goto("/settings");
  await a.getByRole("button", { name: "Delete everything" }).click();
  await expect(a.getByRole("dialog").getByText(/every computer/)).toBeVisible();
  await a.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await a.waitForTimeout(1000);
  await b.goto("/lessons");
  await expect(b.getByText("Lessons you make will be kept here")).toBeVisible();
});

test("a site without saving says everything stays in the browser", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByText(/kept in this browser only/)).toBeVisible();
  await expect(page.getByText("Everything is saved.")).toHaveCount(0);
});
