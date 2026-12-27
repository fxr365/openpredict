import { expect } from "@playwright/test";
import { answer, load, seed, test } from "./helpers";

const l = load("coulomb-text"), predict = l.questions[l.open.question], view = predict.spec.view ? l.views[predict.spec.view] : undefined;

test("back returns to the screen before, with the guess kept and locked", async ({ page }) => {
  await seed(page, [l]);
  await page.goto(`/lesson/${l.id}`);
  const back = page.getByRole("button", { name: "Back", exact: true }), h1 = page.getByRole("heading", { level: 1 });
  const go = (name: string) => page.getByRole("button", { name, exact: true }).click();
  await expect(h1).toBeVisible();
  await expect(back).toHaveCount(0);
  await page.getByLabel("A little", { exact: true }).check();
  await go("Start");
  await go("Continue");
  await expect(h1).toHaveText("What do you think will happen?");
  await back.click();
  await expect(h1).toHaveText("Start with the basics");
  await go("Continue");
  await answer(page, predict, view, false);
  await page.getByLabel(/Why do you think so/).fill("The bigger one pushes harder");
  await go("Fairly sure");
  await go("Lock in my prediction");
  await expect(h1).toHaveText("Now watch what happens");
  for (const reload of [false, true]) {
    if (reload) { await page.waitForTimeout(200); await page.reload(); }
    await back.click();
    await expect(h1).toHaveText("What do you think will happen?");
    await expect(page.getByLabel(/Why do you think so/)).toHaveValue("The bigger one pushes harder");
    await expect(page.getByLabel(/Why do you think so/)).toBeDisabled();
    await expect(page.locator(`input[name="${predict.id}"]:checked`)).toBeDisabled();
    if (process.env.SHOTS && !reload) await page.screenshot({ path: `${process.env.SHOTS}/back-${test.info().project.name}.png` });
    await go("Continue");
    await expect(h1).toHaveText("Now watch what happens");
  }
});

test("back never opens the pre-check again", async ({ page }) => {
  await seed(page, [l]);
  await page.goto(`/lesson/${l.id}`);
  const back = page.getByRole("button", { name: "Back", exact: true }), start = async () => { await page.getByLabel("Yes", { exact: true }).check(); await page.getByRole("button", { name: "Start" }).click(); };
  await start();
  await back.click();
  await start();
  for (const id of l.checks.precheck) { const q = l.questions[id]; await answer(page, q, q.spec.view ? l.views[q.spec.view] : undefined, false); await page.getByRole("button", { name: "Submit" }).click(); }
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Start with the basics");
  await expect(back).toHaveCount(0);
});
