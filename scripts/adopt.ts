// Rebuilds a saved run with today's checks, without calling the AI. Usage: tsx scripts/adopt.ts <case>
import { readFileSync, writeFileSync } from "node:fs";
import { solveQuestion } from "../lib/lesson/questions";
import { cleanWords } from "../lib/lesson/text";
import { checkLesson, setText, textFields } from "../lib/lesson-maker/check";
import type { Lesson } from "../lib/lesson/schema";

for (const name of process.argv.slice(2)) {
  const l: Lesson = JSON.parse(readFileSync(`.data/runs/${name}.json`, "utf8")).lesson;
  l.checks.refreshers = l.checks.refreshers.map((r) => r.toLowerCase()) as typeof l.checks.refreshers;
  // Runs from before calculations were saved: put back the one the text relies on.
  l.calcs ??= [[{ fn: "electricity.force", args: { q1: "2.0 uC", q2: "-3.0 uC", r: "60 cm" } }]];
  for (const [path, text] of Object.entries(textFields(l))) setText(l, path, cleanWords(text));
  for (const q of Object.values(l.questions)) l.questions[q.id] = solveQuestion(q.id, q.spec, l.views);
  const problems = checkLesson(l);
  console.log(name, problems.length ? problems : "ok");
  if (!problems.length) writeFileSync(`tests/lessons/${name}.json`, JSON.stringify(l, null, 1));
}
