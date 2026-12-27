"use client";
// Everything the learner has lives in this browser: IndexedDB on disk, a Map in memory. A private site also keeps it on its server (sync.ts).
import { useSyncExternalStore } from "react";
import { z } from "zod";
import { addLesson, emptyGraph, findBubble, removeLesson, type Graph } from "./graph";
import { LessonS, QuestionS, ReviewS, ViewS, type AnyLesson, type Depth, type Lesson, type Plan } from "./lesson/schema";
import type { Response } from "./lesson/questions";
import { upgradeLesson, upgradeProgress } from "./lesson/upgrade";
import { merge } from "./merge";
import { makeSync, type Meta, type SyncState } from "./sync";
import type { PartName } from "./lesson-maker/prompts";
import type { PartResult } from "./lesson-maker/pipeline";

export type Saved = { right: boolean | null; tries: number; hints: number; response: Response; at: number; confidence?: number; firstRight?: boolean | null; /** false while the learner is still working on it */ shown?: boolean };
export type Progress = {
  screen: number;
  /** The screen's name, which finds it again if the order changes. Progress saved before version 2 lessons doesn't have it. */
  at?: string;
  /** The answer to "Have you learned this before?" */
  known?: "new" | "little" | "yes";
  route: "full" | "problems";
  depth: Depth;
  started: number;
  done?: number;
  answers: Record<string, Saved>;
  prediction?: { choice: string; reason: string; confidence: number; sketch?: { arrows?: number[]; path?: number[] } };
  notes: Record<string, string>;
  reports: { at: number; screen: string; text: string }[];
  /** Questions borrowed from earlier lessons, fixed when the lesson starts. */
  warmup: Ref[];
  mixed?: Ref;
  /** What was said with the coach, by question, with anything it showed. */
  coach?: Record<string, CoachTurn[]>;
  /** What was asked about this lesson, on any of its screens. */
  ask?: CoachTurn[];
};
export const CoachTurnS = z.object({ who: z.enum(["learner", "coach"]), text: z.string().max(3000), view: ViewS.optional(), question: QuestionS.optional(), /** a written hint, shown when the coach could not answer */ written: z.boolean().optional() });
export type CoachTurn = z.infer<typeof CoachTurnS>;
export type Ref = { lesson: string; question: string };
export type Mistake = { id: string; text: string; concepts: string[]; lesson: string; question: string; at: number };
export type Draft = {
  id: string; created: number; source: Lesson["source"]; text: string;
  stage: "plan" | "build"; plan?: Plan; parts: Partial<Record<PartName, PartResult>>;
};

const mem = new Map<string, unknown>();
let db: IDBDatabase | null = null;
let ready = false;
let version = 0;
const listeners = new Set<() => void>();
const changed = () => { version++; listeners.forEach((l) => l()); };

function open(): Promise<void> {
  return new Promise((resolve) => {
    const req = indexedDB.open("openpredict", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    // Private windows can refuse storage. The site still works until the tab closes.
    req.onerror = () => resolve();
    req.onsuccess = () => {
      db = req.result;
      const store = db.transaction("kv").objectStore("kv");
      const keys = store.getAllKeys(), values = store.getAll();
      values.onsuccess = () => { keys.result.forEach((k, i) => mem.set(String(k), values.result[i])); upgradeAll(); resolve(); };
      values.onerror = () => resolve();
    };
  });
}
/** Lessons and places kept from the old format are changed once, when the browser's storage opens. */
function upgradeAll() {
  for (const [k, v] of [...mem]) if (k.startsWith("lesson:")) { const n = upgradeLesson(v); if (n !== v) put(k, n); }
  for (const [k, v] of [...mem]) if (k.startsWith("progress:")) { const l = lesson(k.slice(9)), n = l && upgradeProgress(l, v as Progress); if (n && n !== v) put(k, n); }
}
let opening: Promise<void> | null = null;
export const loadStore = () => (opening ??= open().then(async () => {
  // What other computers saved comes first, so nothing starts from the beginning. A slow server isn't waited for: its copy is joined when it comes.
  sync.start();
  const first = sync.run();
  await Promise.race([first, new Promise((r) => setTimeout(r, 4000))]);
  ready = true;
  changed();
  void first.then(addMine);
  if (sync.isOff()) return;
  const look = () => { if (document.visibilityState === "visible") void sync.run(); };
  setInterval(look, 30_000);
  window.addEventListener("focus", look);
  window.addEventListener("online", look);
  document.addEventListener("visibilitychange", () => { if (sync.pending()) void sync.run(); else look(); });
  window.addEventListener("pagehide", () => { if (sync.pending()) void sync.run(); });
}));

// ---------- The server's copy ----------
let state: SyncState = "starting", timer: ReturnType<typeof setTimeout> | undefined;
/** How often each item was changed from outside, so a page that shows one can start again from the new copy. */
const arrived = new Map<string, number>();
export const arrivals = (key: string) => arrived.get(key) ?? 0;
export const saving = () => state;
const sync = makeSync({
  keys: () => [...mem.keys()].filter((k) => k !== "sync"), get: (k) => mem.get(k),
  set: (k, v) => { write(k, v); arrived.set(k, arrivals(k) + 1); changed(); },
  check: valid, merge: (k, theirs, mine) => merge(k, theirs, mine, lesson),
  meta: () => mem.get("sync") as Meta | undefined, saveMeta: (m) => write("sync", m),
  post: async (x) => {
    const body = JSON.stringify(x);
    // A small save still goes out while the page is closing.
    const r = await fetch("/saved", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: body.length < 60_000, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error("Not saved");
    return r.json();
  },
  onState: (s) => { if (s !== state) { state = s; changed(); } },
});

/** Whoever runs this copy of the site can put a Settings export in public/my-lessons.json. Each item is added to a browser once, so one that is deleted stays deleted. A lesson the browser still has is replaced by a newer copy. Progress is kept apart, so it stays. */
async function addMine() {
  try {
    const r = await fetch("/my-lessons.json");
    if (!r.ok) return;
    const file = FileS.parse(await r.json()), had = get<string[]>("added") ?? [];
    const newer = (k: string) => k.startsWith("lesson:") && (file.saved[k] as AnyLesson).createdAt > (get<AnyLesson>(k)?.createdAt ?? Infinity);
    const wanted = Object.entries(file.saved).filter(([k]) => (mem.has(k) ? newer(k) : !had.includes(k)));
    if (wanted.length) importAll(JSON.stringify({ ...file, saved: Object.fromEntries(wanted) }));
    const fresh = Object.keys(file.saved).filter((k) => !had.includes(k));
    if (fresh.length) put("added", [...had, ...fresh]);
  } catch { /* no file, or not an export: the site starts empty */ }
}
/** Works on a plain http address too, where crypto.randomUUID is missing. */
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

/** Changes this browser's copy only. */
function write(key: string, value: unknown) {
  if (value === undefined) mem.delete(key); else mem.set(key, value);
  const s = db?.transaction("kv", "readwrite").objectStore("kv");
  if (value === undefined) s?.delete(key); else s?.put(value, key);
}
export function put(key: string, value: unknown) {
  write(key, value);
  changed();
  sync.touch(key);
  // Typing changes things many times a second, so wait for a pause.
  clearTimeout(timer);
  if (ready && !sync.isOff()) timer = setTimeout(() => void sync.run(), 500);
}
export const get = <T,>(key: string): T | undefined => mem.get(key) as T | undefined;
const list = <T,>(prefix: string): T[] => [...mem].filter(([k]) => k.startsWith(prefix)).map(([, v]) => v as T);

/** Re-renders when anything saved changes. False until the browser's storage has loaded. */
export function useStoreReady(): boolean {
  useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => version, () => 0);
  return ready;
}

export const lessons = () => list<AnyLesson>("lesson:").sort((a, b) => b.createdAt - a.createdAt);
export const lesson = (id: string) => get<AnyLesson>(`lesson:${id}`);
export const progress = (id: string) => get<Progress>(`progress:${id}`);
export const mistakes = () => get<Mistake[]>("mistakes") ?? [];
export const graph = () => get<Graph>("graph") ?? emptyGraph();
export const drafts = () => list<Draft>("draft:").sort((a, b) => b.created - a.created);

export function saveMistake(m: Omit<Mistake, "id" | "at">) {
  put("mistakes", [{ ...m, id: newId(), at: Date.now() }, ...mistakes()].slice(0, 200));
}
export function finishLesson(id: string) {
  const l = lesson(id), p = progress(id);
  if (!l || !p) return;
  if (!p.done) put(`progress:${id}`, { ...p, done: Date.now() });
  put("graph", addLesson(graph(), l));
}
export function deleteLesson(id: string) {
  put(`lesson:${id}`, undefined);
  put(`progress:${id}`, undefined);
  put("mistakes", mistakes().filter((m) => m.lesson !== id));
  put("graph", removeLesson(graph(), id));
}

/** Solved unaided: a worked problem on this idea was right the first time, with no hints. */
export function solvedIdeas(g: Graph = graph()): Set<string> {
  const out = new Set<string>();
  for (const l of lessons()) {
    const p = progress(l.id);
    for (const [qid, a] of Object.entries(p?.answers ?? {})) {
      const q = l.questions[qid.split("/").pop()!];
      if (!q || a.hints || !a.firstRight || ["compare", "change", "which_way", "value"].includes(q.spec.type)) continue;
      for (const c of q.spec.concepts) { const b = findBubble(g, c); if (b) out.add(b.id); }
    }
  }
  return out;
}

/** Choices about the site, not things the learner made. */
const ABOUT_HERE = ["added", "hide-ask", "theme"];
export function exportAll(): string {
  return JSON.stringify({ app: "openpredict", version: 1, saved: Object.fromEntries([...mem].filter(([k]) => !k.startsWith("draft:") && !["pace", "sync", ...ABOUT_HERE].includes(k))) }, null, 1);
}
const FileS = z.object({ app: z.literal("openpredict"), version: z.literal(1), saved: z.record(z.string(), z.unknown()) });
const ProgressS = z.object({ screen: z.number(), at: z.string().max(90).optional(), known: z.enum(["new", "little", "yes"]).optional(), route: z.enum(["full", "problems"]), depth: z.enum(["plain", "course", "deeper"]), started: z.number(), answers: z.record(z.string(), z.any()), notes: z.record(z.string(), z.string()), reports: z.array(z.any()), warmup: z.array(z.object({ lesson: z.string(), question: z.string() })), coach: z.record(z.string(), z.array(CoachTurnS)).optional(), ask: z.array(CoachTurnS).optional() }).loose();
const GraphS = z.object({ bubbles: z.array(z.object({ id: z.string(), name: z.string(), aka: z.array(z.string()), sentence: z.string(), area: z.string(), lessons: z.array(z.string()), x: z.number(), y: z.number() }).loose()), edges: z.array(z.object({ id: z.string(), from: z.string(), to: z.string(), type: z.string(), sentence: z.string(), lessons: z.array(z.string()) }).loose()) });
const MistakesS = z.array(z.object({ id: z.string(), text: z.string(), concepts: z.array(z.string()), lesson: z.string(), question: z.string(), at: z.number() }));

const DraftS = z.object({ id: z.string(), created: z.number(), text: z.string(), stage: z.enum(["plan", "build"]), parts: z.record(z.string(), z.unknown()) }).loose();
/** A saved item, brought up to date, or undefined if it can't be used. */
function valid(key: string, value: unknown): unknown {
  const schema = key.startsWith("lesson:") ? z.union([LessonS, ReviewS]) : key.startsWith("progress:") ? ProgressS : key.startsWith("draft:") ? DraftS : key === "graph" ? GraphS : key === "mistakes" ? MistakesS : key === "added" ? z.array(z.string()) : z.unknown();
  const p = schema.safeParse(key.startsWith("lesson:") ? upgradeLesson(value) : value);
  if (!p.success || (key.startsWith("lesson:") && key !== `lesson:${(p.data as AnyLesson).id}`)) return undefined;
  const its = key.startsWith("progress:") ? lesson(key.slice(9)) : undefined;
  return its ? upgradeProgress(its, p.data as Progress) : p.data;
}

/** Reads a saved file. Anything that isn't a valid lesson or record is skipped and counted. */
export function importAll(text: string): { lessons: number; skipped: number } {
  const file = FileS.parse(JSON.parse(text));
  let count = 0, skipped = 0;
  // Lessons first, because old progress is read against its lesson.
  for (const [key, value] of Object.entries(file.saved).sort(([a], [b]) => Number(b.startsWith("lesson:")) - Number(a.startsWith("lesson:")))) {
    const v = /^(lesson:|progress:|graph$|mistakes$)/.test(key) ? valid(key, value) : undefined;
    if (v === undefined) { skipped++; continue; }
    put(key, v);
    if (key.startsWith("lesson:")) count++;
  }
  return { lessons: count, skipped };
}
/** Every lesson and nothing about the learner, to give to someone else. */
export const exportLessons = () => JSON.stringify({ app: "openpredict", version: 1, saved: Object.fromEntries([...mem].filter(([k]) => k.startsWith("lesson:"))) }, null, 1);
/** Adds the lessons in a shared file, or in a whole export, and nothing else from it. Progress on a lesson the learner already has stays. */
export function importLessons(text: string): { added: number; updated: number; same: number; skipped: number } {
  const file = FileS.parse(JSON.parse(text)), n = { added: 0, updated: 0, same: 0, skipped: 0 };
  for (const [key, value] of Object.entries(file.saved)) {
    if (!key.startsWith("lesson:")) continue;
    const v = valid(key, value) as AnyLesson | undefined, had = get<AnyLesson>(key);
    if (!v) n.skipped++;
    else if (had && had.createdAt >= v.createdAt) n.same++;
    else { put(key, v); n[had ? "updated" : "added"]++; }
  }
  return n;
}
export function deleteAll() {
  for (const k of [...mem.keys()]) if (k !== "settings" && k !== "sync" && !ABOUT_HERE.includes(k)) put(k, undefined);
}
