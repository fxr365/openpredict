import type { Question } from "./schema";

/** Where the coach may help. Never the prediction, the pre-check, the warm-up, the transfer problem or the exit check. */
export const COACH_ROLES = ["again", "contradiction", "activity", "experiment", "faded", "practice"] as const;
export type CoachRole = (typeof COACH_ROLES)[number];
/** The coach waits for a real try, and only helps with problems the engine has solved. */
export const canCoach = (q: Question | undefined, role: string, tries: number): role is CoachRole =>
  !!q && tries > 0 && (COACH_ROLES as readonly string[]).includes(role) && q.spec.type !== "explain" && !!(q.solved.answer || q.solved.correct || q.solved.wrongLine !== undefined || q.spec.type === "draw_forces" || q.spec.type === "sketch");
