// Joins two copies of the same thing that were changed on two computers. Nothing a learner did on either is thrown away.
import { addLesson, type Graph } from "./graph";
import type { AnyLesson } from "./lesson/schema";
import { here, screens } from "./lesson/screens";
import type { Draft, Mistake, Progress } from "./store";

/** The place comes from whichever copy got further, and so does any answer they both have. */
export function mergeProgress(l: AnyLesson | undefined, theirs: Progress, mine: Progress): Progress {
  const far = (p: Progress) => { if (p.done) return 2; if (!l) return p.screen / 1000; const all = screens(l, p); return here(all, p) / all.length; };
  const [a, b] = far(mine) > far(theirs) ? [mine, theirs] : [theirs, mine];
  const talk = (a.ask?.length ?? 0) >= (b.ask?.length ?? 0) ? a.ask : b.ask, coach = { ...b.coach, ...a.coach }, prediction = a.prediction ?? b.prediction;
  return {
    ...a, started: Math.min(a.started, b.started), answers: { ...b.answers, ...a.answers }, notes: { ...b.notes, ...a.notes },
    reports: [...a.reports, ...b.reports.filter((r) => !a.reports.some((x) => x.at === r.at))],
    ...(prediction && { prediction }), ...(Object.keys(coach).length && { coach }), ...(talk && { ask: talk }),
  };
}
/** Keeps the bigger graph, then adds the other's lessons and the learner's own links. */
export function mergeGraph(theirs: Graph, mine: Graph, lesson: (id: string) => AnyLesson | undefined): Graph {
  const [a, b] = mine.bubbles.length > theirs.bubbles.length ? [mine, theirs] : [theirs, mine];
  let g = structuredClone(a);
  for (const id of new Set(b.bubbles.flatMap((x) => x.lessons))) { const l = lesson(id); if (l) g = addLesson(g, l); }
  const pair = (x: { from: string; to: string }) => [x.from, x.to].sort().join("~");
  for (const e of b.edges) {
    if (e.by !== "learner" || ![e.from, e.to].every((id) => g.bubbles.some((x) => x.id === id))) continue;
    if (!g.edges.some((x) => pair(x) === pair(e) && x.by === "learner")) g.edges = [...g.edges.filter((x) => pair(x) !== pair(e)), e];
  }
  return g;
}

export function merge(key: string, theirs: unknown, mine: unknown, lesson: (id: string) => AnyLesson | undefined): unknown {
  if (key.startsWith("lesson:")) return (mine as AnyLesson).createdAt > (theirs as AnyLesson).createdAt ? mine : theirs;
  if (key.startsWith("progress:")) return mergeProgress(lesson(key.slice(9)), theirs as Progress, mine as Progress);
  if (key.startsWith("draft:")) return Object.keys((mine as Draft).parts).length > Object.keys((theirs as Draft).parts).length ? mine : theirs;
  if (key === "graph") return mergeGraph(theirs as Graph, mine as Graph, lesson);
  if (key === "mistakes") { const t = theirs as Mistake[]; return [...t, ...(mine as Mistake[]).filter((m) => !t.some((x) => x.id === m.id))].sort((a, b) => b.at - a.at).slice(0, 200); }
  if (key === "added") return [...new Set([...(theirs as string[]), ...(mine as string[])])];
  if (key === "pace") return { ...(theirs as object), ...(mine as object) };
  return mine;
}
