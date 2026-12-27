// The whole pipeline in one call, for scripts and tests. The site runs the same steps as separate requests.
import type { Idea, Lesson } from "@/lib/lesson/schema";
import { checkLesson, type Problem } from "./check";
import { assemble, opening } from "./assemble";
import { dropUntaught } from "@/lib/lesson/taught";
import { makePart, makePlan, reviewLesson, type PartResult, type PlanAnswer, type Tell } from "./pipeline";
import { PARTS, type PartName } from "./prompts";

export type Made = { answer: PlanAnswer; lesson?: Lesson; problems: Problem[]; log: string[] };

export async function makeLesson(text: string, source: Lesson["source"], opts: { id: string; existing?: Idea[]; tell?: Tell; now?: number } ): Promise<Made> {
  const log: string[] = [];
  const say = (s: string) => { log.push(s); opts.tell?.(s); };
  say("Finding the main idea");
  const answer = await makePlan(text, source.kind === "topic", (opts.existing ?? []).map((i) => i.name));
  if (answer.status !== "ok" || !answer.plan) return { answer, problems: [], log };
  const plan = answer.plan;
  const parts = {} as Record<PartName, PartResult>;
  const build = async (part: PartName, problems: string[] = []) => {
    const open = parts.open && part !== "open" ? opening(parts.open) : undefined;
    parts[part] = await makePart(part, plan, text, { open, existing: opts.existing, problems }, (l) => say(`${part}: ${l}`));
  };
  await build("open");
  await Promise.all(PARTS.filter((p) => p !== "open").map((p) => build(p)));
  const put = () => assemble(opts.id, plan, parts, source, opts.now ?? Date.now());
  let lesson = put(), problems = checkLesson(lesson);
  for (let retry = 0; retry < 2; retry++) {
    if (!problems.length) {
      say("Checking the physics");
      const r = await reviewLesson(lesson, text);
      say(`review: ${r.fixed} fixed, ${r.redo.length} to redo ${r.redo.map((x) => x.message).join(" | ")}`);
      lesson = r.lesson;
      // Keep the reviewed wording in the parts, so a later rebuild doesn't undo it.
      if (!r.redo.length || retry === 1) { lesson.reviewNotes = r.redo.map((x) => x.message); problems = checkLesson(lesson); break; }
      problems = r.redo;
    }
    say(`redo: ${problems.map((p) => `${p.part}: ${p.message}`).join(" | ")}`);
    const again = [...new Set(problems.map((p) => (p.part === "whole" ? "practice" : p.part)))];
    for (const part of again) await build(part, problems.filter((p) => p.part === part || p.part === "whole").map((p) => p.message));
    lesson = dropUntaught(put());
    problems = checkLesson(lesson);
  }
  return { answer, lesson, problems, log };
}
