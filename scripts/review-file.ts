// Puts test lessons into one file that Settings > Import opens, so a person can play and check them.
// Usage: npx tsx scripts/review-file.ts [start of a file name...]    Writes .data/lessons-to-review.json, which git ignores.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

const wanted = process.argv.slice(2);
const files = readdirSync("tests/lessons").filter((f) => !wanted.length || wanted.some((w) => f.startsWith(w)));
// My lessons shows the newest first, so the first file gets the latest time and the order here is the order there.
const lessons = files.map((f, i) => ({ ...JSON.parse(readFileSync(`tests/lessons/${f}`, "utf8")), createdAt: Date.now() - i * 60_000 }));
mkdirSync(".data", { recursive: true });
writeFileSync(".data/lessons-to-review.json", JSON.stringify({ app: "openpredict", version: 1, saved: Object.fromEntries(lessons.map((l) => [`lesson:${l.id}`, l])) }));
console.log(`${lessons.length} lessons are in .data/lessons-to-review.json:\n${lessons.map((l) => l.plan.title).join("\n")}`);
