// Takes pictures of every screen for a person to look at. Run with: npx playwright test shots
import { loadAny, play, seed, test } from "./helpers";

test.skip(!process.env.SHOTS, "Only when SHOTS is set to a folder");
for (const name of (process.env.SHOT_LESSON ?? "coulomb-text").split(","))
test(`every screen of ${name}`, async ({ page }, info) => {
  const dir = `${process.env.SHOTS}/${name}/${info.project.name}`, shot = async (n: string) => { await page.waitForTimeout(250); await page.screenshot({ path: `${dir}/${n}.png`, fullPage: true }); };
  const l = loadAny(name);
  if (process.env.SHOT_THEME) await page.addInitScript((t) => localStorage.setItem("theme", t), process.env.SHOT_THEME);
  await page.goto("/");
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${dir}/00-empty.png`, fullPage: true });
  await seed(page, [l]);
  await play(page, l, { onScreen: (kind, i) => shot(`${String(i + 1).padStart(2, "0")}-${kind}`), onAnswered: (i) => shot(`${String(i + 1).padStart(2, "0")}-z`) });
  for (const p of ["", "lessons", "graph", "settings"]) { await page.goto(`/${p}`); await page.waitForTimeout(500); await page.screenshot({ path: `${dir}/z-${p || "home"}.png`, fullPage: true }); }
});
