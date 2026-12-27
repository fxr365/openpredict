// Works out every saved test lesson's answers again with the current engine. Free: no AI. Usage: npx tsx scripts/resolve.ts
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { solveQuestion } from "../lib/lesson/questions";
import type { Lesson } from "../lib/lesson/schema";

for (const f of readdirSync("tests/lessons")) {
  const l: Lesson = JSON.parse(readFileSync(`tests/lessons/${f}`, "utf8"));
  let changed = 0;
  for (const [id, q] of Object.entries(l.questions)) { const n = solveQuestion(id, q.spec, l.views); if (JSON.stringify(n.solved) !== JSON.stringify(q.solved)) changed++; l.questions[id] = n; }
  writeFileSync(`tests/lessons/${f}`, JSON.stringify(l, null, 1));
  console.log(`${f}: ${changed} of ${Object.keys(l.questions).length} questions changed`);
}
