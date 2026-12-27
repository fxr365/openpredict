// Opens lessons and progress saved in the old format, where a lesson began with questions.
import type { Progress } from "@/lib/store";
import { keyOf, screens } from "./screens";
import { isReview, LESSON_VERSION, type AnyLesson, type Ready } from "./schema";

type Old = { version?: number; review?: unknown; plan: { needs: string[] }; checks?: { basics?: Ready["words"]; warmup?: string[] } };

/** Turns a version 1 lesson into version 2. Anything else comes back as it was, for the schema to judge. */
export function upgradeLesson(raw: unknown): unknown {
  const old = raw as Old | null;
  if (!old || typeof old !== "object" || old.version !== 1) return raw;
  if (old.review) return { ...old, version: LESSON_VERSION, upgraded: true };
  if (!old.checks || !Array.isArray(old.plan?.needs)) return raw;
  const { basics, warmup = [], ...checks } = old.checks;
  // An old lesson that explained no words had taught nothing its warm-up could ask about.
  const ready: Ready = { intro: basics ? "These are the words this lesson uses. Read them before you make your guess." : `This lesson was made before lessons began with the basics. It helps to know: ${old.plan.needs.join("; ")}.`.slice(0, 500), words: basics ?? [], symbols: [], questions: basics ? warmup : [] };
  return { ...old, version: LESSON_VERSION, upgraded: true, ready, checks };
}

/** Old progress held a place in the old order. This finds the same screen in the new one. */
export function upgradeProgress(l: AnyLesson, p: Progress): Progress {
  if (p.at !== undefined) return p;
  if (isReview(l)) { const all = screens(l, p); return { ...p, at: keyOf(all[Math.min(p.screen, all.length - 1)]) }; }
  const ref = (r: { lesson: string; question: string }) => (r.lesson === l.id ? r.question : `${r.lesson}/${r.question}`), some = (...x: (string | undefined)[]) => x.filter((y) => y !== undefined);
  const { model: m, practice: c } = l;
  const order = ["start", ...l.checks.precheck,
    ...(p.route === "full" ? some(...p.warmup.map(ref), "predict", "run", "gap", "again", m.contradictionQuestion, "model", "graph", m.activity, m.experiment, m.equations?.length ? "equations" : undefined, "worked", c.worked2 && "worked2", "faded") : []),
    ...some(c.full, c.extra, ...(c.more ?? []), p.mixed && ref(p.mixed), c.transfer, ...l.checks.exit, "summary", "connect")];
  const i = Math.min(p.screen, order.length - 1), key = order[i];
  if (i === 0) return { ...p, screen: 0, at: "start", warmup: p.warmup.filter((r) => r.lesson !== l.id) };
  const next: Progress = { ...p, known: p.route === "problems" || l.checks.precheck.includes(key) ? "yes" : "little", warmup: p.warmup.filter((r) => r.lesson !== l.id) };
  const all = screens(l, next), found = all.findIndex((s) => keyOf(s) === key), screen = found >= 0 ? found : all.findIndex((s) => s.kind === "ready");
  return { ...next, screen, at: keyOf(all[screen]) };
}
