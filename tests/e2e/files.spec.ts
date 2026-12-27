import { expect, type Page } from "@playwright/test";
import { test } from "./helpers";
import { existsSync, readdirSync } from "node:fs";

const book = (re: RegExp) => (existsSync("reference") ? readdirSync("reference").find((f) => re.test(f)) : undefined);
const bodies = (page: Page) => { const out: Record<string, unknown>[] = []; page.on("request", (r) => { if (r.url().includes("/api/lesson")) out.push(JSON.parse(r.postData()!)); }); return out; };
const attach = async (page: Page, files: Parameters<ReturnType<Page["locator"]>["setInputFiles"]>[0]) => { await page.goto("/"); await page.getByLabel("PDF or photos", { exact: true }).setInputFiles(files); await page.getByRole("button", { name: "Make a lesson" }).click(); };

for (const [name, re, page0] of [["Nelson 12", /nelson/i, 301], ["the OVS e-book", /ebook/i, 220]] as const)
  test(`${name}: finds topics, reads the chosen pages and shows the equations`, async ({ page }, info) => {
    const file = book(re);
    test.skip(!file || info.project.name === "phone", "Needs the textbook in /reference");
    test.setTimeout(240_000);
    const sent = bodies(page), blanks: string[] = [];
    page.on("console", (m) => { if (/wasmUrl|decode image|Dependent image/.test(m.text())) blanks.push(m.text()); });
    await attach(page, `reference/${file}`);
    await expect(page.getByRole("heading", { name: "Choose one topic" })).toBeVisible({ timeout: 200_000 });
    const heads = sent.find((b) => b.step === "topics")!.headings as { page: number; text: string }[];
    expect(heads.some((h) => /coulomb/i.test(h.text) && Math.abs(h.page - page0) <= 2), JSON.stringify(heads.filter((h) => /coulomb/i.test(h.text)))).toBe(true);
    await page.getByRole("button", { name: "Coulomb's law" }).click();
    await expect(page.getByRole("heading", { name: "Are these equations right?" })).toBeVisible({ timeout: 60_000 });
    const images = sent.find((b) => b.step === "read")!.images as string[];
    expect(images.length).toBeLessThanOrEqual(4);
    expect(blanks, "pictures left out of the pages").toEqual([]);
    expect(JSON.stringify(sent.find((b) => b.step === "read")).length).toBeLessThan(4_200_000);
    if (process.env.SHOTS) { const { writeFileSync, mkdirSync } = await import("node:fs"); mkdirSync(process.env.SHOTS, { recursive: true }); writeFileSync(`${process.env.SHOTS}/${name}.jpg`, Buffer.from(images[0].split(",")[1], "base64")); writeFileSync(`${process.env.SHOTS}/${name}.json`, JSON.stringify(heads)); }
    await page.getByLabel("Equation 1").fill("F_E = \\frac{kq_1q_2}{r^2}");
    await page.getByRole("button", { name: "These are right" }).click();
    await expect(page.getByRole("heading", { name: "Here's the plan" })).toBeVisible({ timeout: 20_000 });
    const text = sent.find((b) => b.step === "plan")!.text as string;
    expect(text).toMatch(/F_E = /);
    expect(text).toMatch(/coulomb/i);
  });

test("a photo is shrunk, read and checked", async ({ page }) => {
  const sent = bodies(page);
  await page.goto("/");
  // A photo of handwritten notes, drawn here so that nothing copyrighted is needed.
  const b64 = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 3000; c.height = 2200; const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, 3000, 2200); g.fillStyle = "#123"; g.font = "120px serif"; g.fillText("F = k q1 q2 / r²", 300, 600); return c.toDataURL("image/png").split(",")[1]; });
  await page.getByLabel("PDF or photos", { exact: true }).setInputFiles({ name: "notes.png", mimeType: "image/png", buffer: Buffer.from(b64, "base64") });
  await page.getByRole("button", { name: "Make a lesson" }).click();
  await expect(page.getByRole("heading", { name: "Are these equations right?" })).toBeVisible({ timeout: 20_000 });
  expect((sent[0].images as string[])[0]).toMatch(/^data:image\/jpeg/);
  await page.getByRole("button", { name: "These are right" }).click();
  await expect(page.getByRole("button", { name: "Make this lesson" })).toBeVisible({ timeout: 20_000 });
});

test("an unreadable photo says so", async ({ page }) => {
  await page.goto("/");
  const b64 = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = c.height = 60; c.getContext("2d")!.fillRect(0, 0, 60, 60); return c.toDataURL("image/png").split(",")[1]; });
  await attach(page, { name: "dark.png", mimeType: "image/png", buffer: Buffer.from(b64, "base64") });
  await expect(page.getByText(/too hard to read/)).toBeVisible({ timeout: 20_000 });
});

test("a damaged file says so", async ({ page }) => {
  await attach(page, { name: "broken.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 nothing here") });
  await expect(page.getByText(/couldn't be opened/)).toBeVisible({ timeout: 20_000 });
});
