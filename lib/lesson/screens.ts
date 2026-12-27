// Works out which screens a lesson has, and which earlier problems come back in it.
import type { Mistake, Progress, Ref } from "@/lib/store";
import { isReview, type AnyLesson, type Lesson, type Question } from "./schema";

export const STEPS = ["Get ready", "Predict", "Run", "Explain the gap", "Build the model", "Practise", "Transfer", "Exit check"] as const;
const PER_STEP = 5;
/** The names on the progress bar. */
export const stepsOf = (l: AnyLesson): readonly string[] => {
  if (!isReview(l)) return STEPS;
  const n = l.review.problems.length;
  return ["Compare", ...Array.from({ length: Math.ceil(n / PER_STEP) }, (_, i) => `Problems ${i * PER_STEP + 1} to ${Math.min(n, (i + 1) * PER_STEP)}`), "What to go back to"];
};

export type Screen =
  | { step: number; kind: "start" }
  | { step: number; kind: "question"; id: string; role: "precheck" | "ready" | "warmup" | "contradiction" | "activity" | "experiment" | "practice" | "transfer" | "exit"; title: string }
  | { step: number; kind: "ready" | "predict" | "run" | "explain" | "gap" | "again" | "model" | "graph" | "equations" | "worked" | "worked2" | "faded" | "compare" | "summary" | "connect" };

/** The answer "I'm not sure" to the prediction. */
export const UNSURE = "unsure";
/** Someone new to the topic, or with no guess to test, hears the explanation before judging anyone else's. */
export const isGentle = (p: Pick<Progress, "known" | "prediction">) => p.known === "new" || p.prediction?.choice === UNSURE;

export function screens(l: AnyLesson, p: Pick<Progress, "route" | "warmup" | "mixed" | "known" | "prediction">): Screen[] {
  const q = (step: number, id: string, role: Extract<Screen, { kind: "question" }>["role"], title: string): Screen => ({ step, kind: "question", id, role, title });
  if (isReview(l)) {
    const last = stepsOf(l).length - 1, n = l.review.problems.length;
    return [{ step: 0, kind: "start" }, { step: 0, kind: "compare" }, ...l.review.problems.map((x, i) => q(1 + Math.floor(i / PER_STEP), x.question, "practice", `Problem ${i + 1} of ${n}`)), { step: last, kind: "summary" }, { step: last, kind: "connect" }];
  }
  const ref = (r: Ref) => (r.lesson === l.id ? r.question : `${r.lesson}/${r.question}`);
  const gentle = isGentle(p), judge = (step: number): Screen[] => [{ step, kind: "gap" }, { step, kind: "again" }];
  const pre: Screen[] = [{ step: 0, kind: "start" }, ...(p.known === "yes" ? l.checks.precheck.map((id) => q(0, id, "precheck", "Where to start")) : [])];
  const teach: Screen[] = [
    { step: 0, kind: "ready" }, ...l.ready.questions.map((id) => q(0, id, "ready", "Check the basics")), ...p.warmup.map((r) => q(0, ref(r), "warmup", "Warm-up")),
    { step: 1, kind: "predict" }, { step: 2, kind: "run" }, ...(gentle ? [{ step: 3, kind: "explain" } as const] : judge(3)),
    q(4, l.model.contradictionQuestion, "contradiction", "Test the idea"), { step: 4, kind: "model" }, { step: 4, kind: "graph" }, ...(l.model.equations?.length ? [{ step: 4, kind: "equations" } as const] : []),
    q(4, l.model.activity, "activity", "Try it"), ...(l.model.experiment ? [q(4, l.model.experiment, "experiment", "Experiment")] : []), ...(gentle ? judge(4) : []),
    { step: 5, kind: "worked" }, ...(l.practice.worked2 ? [{ step: 5, kind: "worked2" } as const] : []), { step: 5, kind: "faded" },
  ];
  const all: Screen[] = [
    ...pre, ...(p.route === "full" ? teach : []),
    q(5, l.practice.full, "practice", "Practise"), ...(l.practice.extra ? [q(5, l.practice.extra, "practice", "Practise")] : []), ...(l.practice.more ?? []).map((id) => q(5, id, "practice", "Practise")), ...(p.mixed ? [q(5, ref(p.mixed), "practice", "Practise")] : []),
    q(6, l.practice.transfer, "transfer", "On your own"), ...l.checks.exit.map((id) => q(7, id, "exit", "Exit check")),
    { step: 7, kind: "summary" }, { step: 7, kind: "connect" },
  ];
  return l.dropped?.length ? all.filter((s) => !l.dropped!.includes(s.kind === "question" ? s.id : s.kind === "faded" ? l.practice.faded : "")) : all;
}

/** A screen's name, which stays the same when the order around it changes. */
export const keyOf = (s: Screen) => (s.kind === "question" ? s.id : s.kind);
/** Where the learner is. The order can change under them: by their answers, or when a corrected copy replaces the lesson. */
export function here(all: Screen[], p: Pick<Progress, "screen" | "at">): number {
  const i = all.findIndex((s) => keyOf(s) === p.at);
  return i >= 0 ? i : Math.min(p.screen, all.length - 1);
}

/** The screen the back button goes to. Never into the pre-check: its answers stay hidden, and the questions it chose the route by can't be taken twice. */
export function before(all: Screen[], i: number, p: Pick<Progress, "answers">): Screen | undefined {
  const pre = (s: Screen) => s.kind === "question" && s.role === "precheck", taken = Object.keys(p.answers).length > 0 && all.some((s) => pre(s) && p.answers[keyOf(s)]);
  const to = all.slice(0, i).findLast((s) => !pre(s));
  return to?.kind === "start" && taken ? undefined : to;
}

type Earlier = { lesson: AnyLesson; progress?: Progress };
/** Warm-ups come from lessons. A review keeps its problems to itself. */
const taught = (e: Earlier): e is { lesson: Lesson; progress?: Progress } => !isReview(e.lesson);

/** One or two problems from finished lessons, starting with ideas that went wrong before. A lesson that was only opened has taught nothing yet. */
export function pickWarmup(l: AnyLesson, earlier: Earlier[], mistakes: Mistake[], used: Set<string>): Ref[] {
  if (isReview(l)) return [];
  const pool = earlier.filter(taught).filter((e) => e.lesson.id !== l.id && e.progress?.done);
  const out: Ref[] = [], most = l.ready.questions.length > 1 ? 1 : 2;
  const add = (lesson: Lesson, ids: string[]) => {
    for (const id of ids) if (out.length < most && lesson.questions[id] && !lesson.dropped?.includes(id) && !used.has(`${lesson.id}/${id}`) && !out.some((r) => r.lesson === lesson.id && r.question === id)) { out.push({ lesson: lesson.id, question: id }); return; }
  };
  for (const m of mistakes) {
    const e = pool.find((x) => x.lesson.id === m.lesson);
    if (!e) continue;
    const about = (q: Question) => q.spec.concepts.some((c) => m.concepts.includes(c));
    add(e.lesson, [...e.lesson.checks.later, ...e.lesson.checks.exit].filter((id) => e.lesson.questions[id] && about(e.lesson.questions[id])));
  }
  for (const e of pool) add(e.lesson, e.lesson.checks.later);
  for (const e of pool) add(e.lesson, e.lesson.checks.later);
  return out;
}

/** One calculation from an earlier lesson, preferring one that went wrong. */
export function pickMixed(l: AnyLesson, earlier: Earlier[], mistakes: Mistake[]): Ref | undefined {
  if (isReview(l)) return undefined;
  const pool = earlier.filter(taught).filter((e) => e.lesson.id !== l.id && e.progress?.done);
  const wrong = mistakes.find((m) => pool.some((e) => e.lesson.id === m.lesson && e.lesson.questions[m.question]?.spec.type === "calculate"));
  if (wrong) return { lesson: wrong.lesson, question: wrong.question };
  const e = pool[0];
  return e && { lesson: e.lesson.id, question: e.lesson.practice.full };
}
