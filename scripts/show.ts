// Prints a saved lesson for a person to read. Usage: tsx scripts/show.ts <case>
import { readFileSync } from "node:fs";
import { isReview, type AnyLesson } from "../lib/lesson/schema";
for (const name of process.argv.slice(2)) {
  const l: AnyLesson = JSON.parse(readFileSync(`tests/lessons/${name}.json`, "utf8"));
  const p = (...x: unknown[]) => console.log(...x);
  if (isReview(l)) p(`# ${l.plan.title} [${l.status}]\n${JSON.stringify(l.review, null, 1)}`);
  else {
  p(`# ${l.plan.title} [${l.status}]\nMain: ${l.plan.mainIdea}\nWrong: ${l.plan.misconception.wrong}\nRight: ${l.plan.misconception.right}\nNeeds: ${l.plan.needs.join("; ")}\nNot covered: ${l.plan.notCovered.join("; ")}`);
  p(`\nOPEN ${l.open.question} view ${l.open.view}`, l.open.explanation, l.open.students);
  p("\nMODEL", { ...l.model, equation: `${l.model.equation.text} | ${l.model.equation.symbols.map((s) => `${s.symbol}: ${s.meaning}`).join("; ")}` });
  p("\nPRACTICE", l.practice, "\nCHECKS", l.checks);
  }
  for (const q of Object.values(l.questions)) {
    p(`\n## ${q.id} ${q.spec.type} ${q.spec.view ?? ""} (${q.spec.concepts.join(", ")})\n${q.spec.prompt}`);
    p("  →", q.solved.options?.map((o) => (o.key === q.solved.correct ? "*" : "") + (o.key === q.solved.temptingKey ? "~" : "") + o.text).join(" | ") ?? `${q.solved.answer ?? ""} ${q.solved.direction ?? ""} ${q.solved.lines ? `wrong line ${q.solved.wrongLine! + 1}: ${q.solved.lines.map((x) => x.text).join(" ; ")}` : ""}`);
    p("  why:", q.spec.why, q.spec.hint ? `\n  hint: ${q.spec.hint}` : "", "extra_info" in q.spec && q.spec.extra_info ? `\n  extra: ${q.spec.extra_info}` : "");
  }
  p("\nVIEWS"); for (const v of Object.values(l.views)) p(JSON.stringify(v));
  p("\nIDEAS", l.ideas.map((i) => `${i.name} [${i.area}]: ${i.sentence}`).join("\n")); p("LINKS", l.links.map((k) => `${k.from} --${k.type}--> ${k.to}: ${k.sentence}`).join("\n"));
  if (l.reviewNotes?.length) p("REVIEW NOTES", l.reviewNotes);
}
