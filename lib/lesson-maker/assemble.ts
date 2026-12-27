import { handsOnFor } from "@/data/hands-on";
import { LESSON_VERSION, type Lesson, type Plan } from "@/lib/lesson/schema";
import { upgradeLesson } from "@/lib/lesson/upgrade";
import type { Opening, PartResult } from "./pipeline";
import type { PartName } from "./prompts";

/** The first part holds both the basics and the prediction. The later parts are told about them. */
export function opening(p: PartResult): Opening {
  const { ready, ...open } = p.data as Lesson["open"] & { ready?: Lesson["ready"] };
  return { ready, open, questions: p.questions };
}

/** Puts the finished parts together. */
export function assemble(id: string, plan: Plan, parts: Record<PartName, PartResult>, source: Lesson["source"], createdAt: number): Lesson {
  const all = Object.values(parts), { ready, open } = opening(parts.open);
  const lesson = {
    version: LESSON_VERSION, id, createdAt, source, plan, status: plan.notCovered.length ? "partly" : "calculated",
    ready, open, model: parts.model.data as Lesson["model"], practice: parts.practice.data as Lesson["practice"], checks: parts.checks.data as Lesson["checks"],
    views: Object.assign({}, ...all.map((p) => p.views)), questions: Object.assign({}, ...all.map((p) => p.questions)), calcs: all.flatMap((p) => p.calcs),
    ideas: parts.checks.ideas, links: parts.checks.links, handsOn: handsOnFor(plan.functions),
  };
  // A draft begun before lessons taught the basics first has no Get ready part.
  return (ready ? lesson : upgradeLesson({ ...lesson, version: 1 })) as Lesson;
}
