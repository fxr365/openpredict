// Says in words what is on the learner's screen, so the AI they ask knows exactly where they are.
import type { Progress } from "@/lib/store";
import { UNSURE, type Screen } from "./screens";
import { isReview, type AnyLesson, type Lesson } from "./schema";

/** Screens where the learner works alone. Asking opens once they have answered. */
export const ALONE = ["precheck", "transfer", "exit"];

const list = (xs: string[]) => xs.map((x) => `- ${x}`).join("\n");

/** What the screen shows, apart from the question and the interactive, which are sent as they are. Something still hidden is named, never described. */
export function onScreen(saved: AnyLesson, p: Progress, s: Screen, revealed: boolean): string {
  if (isReview(saved)) {
    const r = saved.review;
    if (s.kind === "compare") return [r.ask, ...r.rows.map((x) => `${x.name}: ${r.columns[0]}: ${x.cells[0]}${p.notes.compare ? ` ${r.columns[1]}: ${x.cells[1]}` : ""}`), p.notes.compare ? r.differs : `Still hidden: the "${r.columns[1]}" column. They are asked to say what changes there before they see it.`].join("\n");
    if (s.kind === "question") { const from = r.problems.find((x) => x.question === s.id); return revealed && from ? `This one uses ${r.lessons[from.from].title}.` : ""; }
    if (s.kind === "summary") return results(saved, p);
    return s.kind === "start" ? `The start page of a unit review with ${r.problems.length} mixed problems. It helps to know:\n${list(saved.plan.needs)}` : ideas(saved);
  }
  const l = saved, open = l.open.explanation[p.depth];
  const guess = p.prediction?.choice === UNSURE ? "They said they weren't sure what would happen." : p.prediction ? `Their prediction was: ${l.questions[l.open.question].solved.options?.find((o) => o.key === p.prediction!.choice)?.text ?? ""}. Their reason: ${p.prediction.reason}` : "";
  switch (s.kind) {
    case "start": return "The start page. It asks whether they have learned this before.";
    case "ready": return [l.ready.intro, ...l.ready.words.map((w) => `${w.term}: ${w.meaning}`), ...l.ready.symbols.map(symbol), l.ready.example].filter(Boolean).join("\n");
    case "predict": return revealed ? `They went back to look at their guess. They have seen what happens. ${guess}` : "They are asked for a guess, which is never graded. What really happens is still hidden.";
    case "run": return `The interactive now shows what really happens. ${guess}`;
    case "explain": return open;
    case "gap": return `Two students explain what happened, and the learner chooses whose explanation fits.\n${l.open.students.map((x) => `${x.name}: ${x.says}`).join("\n")}\n${revealed ? `It has been shown that ${l.open.students.find((x) => x.picks === l.questions[l.open.question].solved.correct)?.name}'s explanation fits. ${open}` : "Still hidden: which student is right. Don't say or hint at it."}`;
    case "again": return `The first question, asked again after seeing what happens. ${guess}`;
    case "model": return `${l.model.model[p.depth]}\nEquation: ${l.model.equation.text}\n${l.model.equation.symbols.map(symbol).join("\n")}`;
    case "graph": return revealed ? "The calculated graph is shown." : "They are asked to sketch the line they expect. The calculated graph is still hidden. Don't describe its shape.";
    case "equations": return [...(l.model.equations ?? []).map((e) => `${e.text}. ${e.when}`), l.model.slip && `Easy to get wrong: ${l.model.slip}`].filter(Boolean).join("\n");
    case "worked": case "worked2": return "A worked example, shown one line at a time.";
    case "faded": return revealed ? "" : "The first lines of the working are shown, and they finish it.";
    case "summary": return results(l, p);
    case "connect": return ideas(l);
    case "compare": return "";
    case "question": return s.role === "contradiction" ? `A tempting idea: ${l.model.wrongIdea}${revealed ? `\n${l.model.contradiction}` : ""}` : "";
  }
}
const symbol = (x: Lesson["ready"]["symbols"][number]) => `${x.symbol}: ${x.meaning}${x.unit ? ` (${x.unit})` : ""}`;
const ideas = (l: AnyLesson) => `They connect this lesson's ideas on their concept graph:\n${list(l.ideas.map((i) => `${i.name}: ${i.sentence}`))}`;
/** How each problem went, so "why did I get that wrong?" has an answer. */
const results = (l: AnyLesson, p: Progress) => `How it went:\n${list(Object.entries(p.answers).filter(([k, a]) => l.questions[k] && a.shown !== false).slice(-20).map(([k, a]) => {
  const q = l.questions[k], chose = q.solved.options?.find((o) => o.key === a.response.choice)?.text ?? a.response.answer;
  return `${q.spec.prompt.slice(0, 300)} ${chose ? `They answered: ${chose}. ` : ""}${a.firstRight ? "Right first time." : a.firstRight === false ? `Not right first time. The answer: ${q.solved.options?.find((o) => o.key === q.solved.correct)?.text ?? q.solved.answer ?? ""}. ${q.spec.why}` : ""}`;
}))}`;
