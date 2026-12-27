// The learner's concept graph: merging, placing and removing ideas. Pure functions.
import type { AnyLesson, Idea, Link } from "./lesson/schema";
import type { Question } from "./lesson/schema";
import { findLoop, sameIdea, sameName } from "./tools/bench";

export type Bubble = Idea & { id: string; lessons: string[]; x: number; y: number };
export type Edge = Link & { id: string; lessons: string[]; /** left for the learner to find */ missing?: boolean; by?: "learner" };

type Area = Idea["area"];
type Spot = { x: number; y: number };
export type Graph = { bubbles: Bubble[]; edges: Edge[]; /** where each area began, so it never moves */ homes?: Partial<Record<Area, Spot>> };
export const emptyGraph = (): Graph => ({ bubbles: [], edges: [], homes: {} });
/** Areas that follow the same patterns share a row, so matching ideas can sit level with each other. */
const ROW: Record<Area, number> = { gravity: 0, electricity: 0, magnetism: 0, circuits: 0, motion: 1, energy: 1, waves: 1, modern: 1 };
const AREA_W = 640, AREA_H = 540;
/** An area's place: fixed once used, otherwise the free place nearest to what is already there. */
function homeOf(g: Graph, area: Area): Spot {
  const homes = (g.homes ??= {});
  if (homes[area]) return homes[area];
  const used = Object.values(homes);
  const first = used[0] ?? { x: 0, y: ROW[area] * AREA_H }, y = ROW[area] * AREA_H;
  for (const n of [0, 1, -1, 2, -2, 3, -3, 4]) { const x = first.x + n * AREA_W; if (!used.some((u) => u.x === x && u.y === y)) return (homes[area] = { x, y }); }
  return (homes[area] = { x: first.x, y: y + 2 * AREA_H });
}
export const SPACING = 150;
/** Starts a name with a capital, but leaves symbols such as "g" alone. */
const capital = (n: string) => (/^[a-z]{2,}/.test(n) ? n[0].toUpperCase() + n.slice(1) : n);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const findBubble = (g: Graph, name: string) => g.bubbles.find((b) => sameName(b.name, name)) ?? g.bubbles.find((b) => sameIdea(b, name));

function freeSpot(g: Graph, area: Idea["area"], near: Bubble[], row?: number): { x: number; y: number } {
  const home = homeOf(g, area);
  const target = near.length ? { x: near.reduce((s, b) => s + b.x, 0) / near.length, y: near.reduce((s, b) => s + b.y, 0) / near.length } : { x: home.x + 210, y: home.y + (ROW[area] ? 40 : 300) };
  let best = { x: home.x, y: home.y }, cost = Infinity;
  for (let grid = 0; cost === Infinity && grid < 4; grid++)
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4 + grid * 2; r++) {
      const p = { x: home.x + 60 + c * SPACING + (r % 2) * 75, y: home.y + 40 + r * 130 };
      if (g.bubbles.some((b) => Math.hypot(b.x - p.x, b.y - p.y) < 118)) continue;
      const k = Math.hypot(p.x - target.x, p.y - target.y) + (row === undefined ? 0 : Math.abs(p.y - row) * 6);
      if (k < cost) { cost = k; best = p; }
    }
  return best;
}

/** Adds a finished lesson's ideas. Placed bubbles never move. A few links are left for the learner to make. */
export function addLesson(graph: Graph, lesson: AnyLesson, leave = 2): Graph {
  const g: Graph = structuredClone(graph);
  if (g.bubbles.some((b) => b.lessons.includes(lesson.id))) return g;
  // An idea that is the same as one already there joins it, under any of its names.
  const match = (i: Idea) => g.bubbles.find((b) => [i.name, ...i.aka].some((n) => sameIdea(b, n)) && b.area === i.area) ?? g.bubbles.find((b) => sameName(b.name, i.name));
  for (const idea of lesson.ideas) {
    const old = match(idea);
    if (old) {
      old.lessons.push(lesson.id);
      old.aka = [...new Set([...old.aka, ...idea.aka, ...(sameName(old.name, idea.name) ? [] : [idea.name])])].slice(0, 8);
      continue;
    }
    const touching = lesson.links.filter((l) => sameIdea(idea, l.from) || sameIdea(idea, l.to)).map((l) => ({ l, b: findBubble(g, sameIdea(idea, l.from) ? l.to : l.from) })).filter((x) => x.b);
    const twin = touching.find((t) => t.l.type === "is like" && t.b!.area !== idea.area)?.b;
    const spot = freeSpot(g, idea.area, touching.map((t) => t.b!).filter((b) => b.area === idea.area), twin && ROW[twin.area] === ROW[idea.area] ? twin.y : undefined);
    let id = slug(idea.name) || "idea";
    while (g.bubbles.some((b) => b.id === id)) id += "-2";
    g.bubbles.push({ ...idea, name: capital(idea.name), id, lessons: [lesson.id], ...spot });
  }
  const added: Edge[] = [];
  for (const l of lesson.links) {
    const a = findBubble(g, l.from), b = findBubble(g, l.to);
    if (!a || !b || a === b) continue;
    const old = g.edges.find((e) => (e.from === a.id && e.to === b.id) || (e.from === b.id && e.to === a.id));
    if (old) { if (!old.lessons.includes(lesson.id)) old.lessons.push(lesson.id); continue; }
    const edge: Edge = { ...l, from: a.id, to: b.id, id: `${a.id}~${b.id}`, lessons: [lesson.id] };
    if (l.type === "needs" && findLoop([...g.edges, edge].filter((e) => e.type === "needs"))) continue;
    g.edges.push(edge);
    added.push(edge);
  }
  // Leave links between different ideas, never every link a bubble has.
  const n = Math.min(leave, Math.floor(added.length / 2));
  for (const e of added.slice().reverse()) {
    if (added.filter((x) => x.missing).length >= n) break;
    const others = (id: string) => g.edges.filter((x) => x !== e && !x.missing && (x.from === id || x.to === id)).length;
    if (others(e.from) && others(e.to)) e.missing = true;
  }
  if (n && !added.some((e) => e.missing)) added.at(-1)!.missing = true;
  return g;
}

/** Removes a lesson's ideas, unless another lesson uses them. */
export function removeLesson(graph: Graph, lessonId: string): Graph {
  const bubbles = graph.bubbles.map((b) => ({ ...b, lessons: b.lessons.filter((l) => l !== lessonId) })).filter((b) => b.lessons.length);
  const ids = new Set(bubbles.map((b) => b.id));
  const edges = graph.edges.map((e) => ({ ...e, lessons: e.lessons.filter((l) => l !== lessonId) })).filter((e) => ids.has(e.from) && ids.has(e.to) && (e.lessons.length || e.by === "learner"));
  return { ...graph, bubbles, edges };
}

/** Adds or replaces a link the learner made. Returns why it can't be added, if it can't. */
export function connect(graph: Graph, link: { from: string; to: string; type: Link["type"]; sentence: string }): { graph: Graph; problem?: string } {
  if (link.from === link.to) return { graph, problem: "Choose two different ideas." };
  if (link.sentence.trim().length < 8) return { graph, problem: "Write a short sentence saying how they connect." };
  const edges = graph.edges.filter((e) => !((e.from === link.from && e.to === link.to) || (e.from === link.to && e.to === link.from)));
  const old = graph.edges.find((e) => !edges.includes(e));
  const edge: Edge = { ...link, sentence: link.sentence.trim().slice(0, 240), id: `${link.from}~${link.to}`, lessons: old?.lessons ?? [], by: "learner" };
  if (link.type === "needs" && findLoop([...edges, edge].filter((e) => e.type === "needs"))) return { graph, problem: "That would make a circle: each idea would need the other first. Try the other direction or another relationship." };
  return { graph: { ...graph, edges: [...edges, edge] } };
}

/** How many ideas depend on this one, directly or through others. Sets the bubble's size. */
export function dependents(g: Graph, id: string): number {
  const seen = new Set<string>();
  const visit = (x: string) => { for (const e of g.edges) if (!e.missing && e.to === x && (e.type === "needs" || e.type === "comes from") && !seen.has(e.from) && e.from !== id) { seen.add(e.from); visit(e.from); } };
  visit(id);
  return seen.size;
}

/** A problem that uses both ends of a link. */
export function sharedProblem(g: Graph, e: Edge, lessons: AnyLesson[]): { lesson: AnyLesson; question: Question } | null {
  const a = g.bubbles.find((b) => b.id === e.from), b = g.bubbles.find((x) => x.id === e.to);
  if (!a || !b) return null;
  const has = (q: Question, i: Idea) => q.spec.concepts.some((c) => sameIdea(i, c));
  const all = lessons.flatMap((lesson) => Object.values(lesson.questions).map((question) => ({ lesson, question })));
  return all.find((x) => has(x.question, a) && has(x.question, b)) ?? null;
}

/** The earlier idea most likely behind a wrong answer: something this one needs, not yet solved unaided. */
export function likelyCause(g: Graph, concepts: string[], solved: (id: string) => boolean): Bubble | null {
  for (const c of concepts) {
    const b = findBubble(g, c);
    if (!b) continue;
    const needs = g.edges.filter((e) => e.from === b.id && (e.type === "needs" || e.type === "comes from")).map((e) => g.bubbles.find((x) => x.id === e.to)!).filter(Boolean);
    const weak = needs.find((n) => !solved(n.id));
    if (weak) return weak;
  }
  return null;
}

/** How a graph rebuilt from memory compares with the saved one. */
export function compareGraphs(mine: Graph, real: Graph) {
  const pair = (a: Edge, b: Edge) => (a.from === b.from && a.to === b.to) || (a.from === b.to && a.to === b.from);
  const alike = (a: Edge, b: Edge) => pair(a, b) && a.type === b.type && (a.type === "is like" || a.from === b.from);
  return {
    same: mine.edges.filter((m) => real.edges.some((r) => alike(m, r))),
    different: mine.edges.filter((m) => real.edges.some((r) => pair(m, r)) && !real.edges.some((r) => alike(m, r))),
    missed: real.edges.filter((r) => !mine.edges.some((m) => pair(m, r))),
    extra: mine.edges.filter((m) => !real.edges.some((r) => pair(m, r))),
  };
}
