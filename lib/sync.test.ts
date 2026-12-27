import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addLesson, connect, emptyGraph, type Graph } from "./graph";
import type { AnyLesson } from "./lesson/schema";
import { upgradeLesson } from "./lesson/upgrade";
import { merge, mergeProgress } from "./merge";
import { exchange, ExchangeS } from "./saved";
import type { Progress } from "./store";
import { makeSync, type Meta } from "./sync";

const open = (f: string) => upgradeLesson(JSON.parse(readFileSync(`tests/lessons/${f}.json`, "utf8"))) as AnyLesson;
const l = open("coulomb-text"), other = open("gravity-topic"), P = `progress:${l.id}`;
const saved = (at: number) => ({ right: true, tries: 1, hints: 0, response: {}, at, firstRight: true });
const progress = (more: Partial<Progress> = {}): Progress => ({ screen: 0, at: "start", route: "full", depth: "course", started: 5, answers: {}, notes: {}, reports: [], warmup: [], known: "little", ...more });

let dir = "", down = false;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "op-")); down = false; });
afterEach(() => rmSync(dir, { recursive: true, force: true }));
/** A browser with its own storage. Closing it and opening it again keeps the storage. */
function browser(mem = new Map<string, unknown>()) {
  const lesson = (id: string) => mem.get(`lesson:${id}`) as AnyLesson | undefined;
  const s = makeSync({
    keys: () => [...mem.keys()].filter((k) => k !== "sync"), get: (k) => mem.get(k), set: (k, v) => void (v === undefined ? mem.delete(k) : mem.set(k, v)), check: (_, v) => v,
    merge: (k, t, m) => merge(k, t, m, lesson), meta: () => structuredClone(mem.get("sync")) as Meta | undefined, saveMeta: (m) => void mem.set("sync", structuredClone(m)),
    post: async (x) => { if (down) throw new Error("no network"); return JSON.parse(JSON.stringify(exchange(ExchangeS.parse(JSON.parse(JSON.stringify(x))), dir))); }, onState: () => {},
  });
  s.start();
  return { mem, run: s.run, pending: s.pending, put: (k: string, v: unknown) => { if (v === undefined) mem.delete(k); else mem.set(k, v); s.touch(k); }, reopen: () => browser(mem) };
}
const all = (b: { mem: Map<string, unknown> }) => Object.fromEntries([...b.mem].filter(([k]) => k !== "sync").sort(([a], [z]) => a.localeCompare(z)));

describe("two computers", () => {
  it("a new one gets every kind of data", async () => {
    const a = browser(), g = addLesson(emptyGraph(), l);
    const everything = { [`lesson:${l.id}`]: l, [P]: progress({ at: "model", screen: 9, ask: [{ who: "learner", text: "why?" }] }), graph: g, mistakes: [{ id: "m", text: "t", concepts: [], lesson: l.id, question: "q", at: 1 }], "draft:d1": { id: "d1", created: 1, text: "x", stage: "plan", parts: {} }, depth: "deeper", theme: "light", "hide-ask": true, pace: { plan: 30 }, added: ["x"], "seen-effort-note": true };
    for (const [k, v] of Object.entries(everything)) a.put(k, v);
    await a.run();
    const b = browser();
    await b.run();
    expect(all(b)).toEqual(all(a));
    expect(Object.keys(all(b)).length).toBe(Object.keys(everything).length);
  });
  it("work from before saving was added is sent, and beats a fresh start on the other computer", async () => {
    const b = browser(new Map<string, unknown>([[`lesson:${l.id}`, l], [P, progress({ at: "predict", answers: { b1: saved(9) } })]]));
    await b.run();
    const a = browser(new Map<string, unknown>([[`lesson:${l.id}`, l], [P, progress({ at: "worked", answers: { a1: saved(2) } })]]));
    await a.run(); await b.run();
    expect(all(a)).toEqual(all(b));
    expect(a.mem.get(P)).toMatchObject({ at: "worked", answers: { a1: {}, b1: {} } });
  });
  it("going back on one computer goes back on the other", async () => {
    const a = browser(), b = browser();
    a.put(P, progress({ at: "worked", screen: 9 })); await a.run(); await b.run();
    b.put(P, progress({ at: "model", screen: 7 })); await b.run(); await a.run();
    expect(a.mem.get(P)).toMatchObject({ at: "model" });
  });
  it("deleting removes it everywhere, but not work done elsewhere since", async () => {
    const a = browser(), b = browser();
    a.put("depth", "plain"); a.put(P, progress()); await a.run(); await b.run();
    a.put("depth", undefined); a.put(P, undefined); b.put(P, progress({ at: "worked" }));
    await a.run(); await b.run(); await a.run();
    expect(b.mem.has("depth")).toBe(false);
    expect(a.mem.get(P)).toMatchObject({ at: "worked" });
  });
  it("changes made while the server can't be reached are sent later, even after closing the page", async () => {
    const a = browser(), b = browser();
    await a.run();
    down = true;
    a.put("depth", "plain"); await a.run();
    expect(a.pending()).toBe(1);
    down = false;
    await a.reopen().run(); await b.run();
    expect(b.mem.get("depth")).toBe("plain");
  });
  it("fills an emptied or damaged server again", async () => {
    const a = browser();
    a.put("depth", "plain"); a.put("pace", { plan: 9 }); await a.run();
    rmSync(join(dir, "depth.json")); writeFileSync(join(dir, "pace.json"), "{half a fi");
    await a.run(); a.put("pace", { plan: 10 }); await a.run();
    const b = browser(); await b.run();
    expect(all(b)).toEqual({ depth: "plain", pace: { plan: 10 } });
  });
  it("sends nothing more once both sides are the same", async () => {
    const a = browser();
    a.put("depth", "plain"); await a.run();
    const files = () => readdirSync(dir).map((f) => readFileSync(join(dir, f), "utf8")).join();
    const before = files();
    await a.run(); await a.reopen().run();
    expect(files()).toBe(before);
  });
});

describe("joining two copies", () => {
  it("gives the same place whichever side asks, and a finished lesson stays finished", () => {
    const done = progress({ at: "connect", done: 50, answers: { x: saved(1) } }), fresh = progress({ at: "ready", notes: { model: "mine" }, answers: { x: { ...saved(9), firstRight: false } } });
    for (const m of [mergeProgress(l, done, fresh), mergeProgress(l, fresh, done)]) { expect(m).toMatchObject({ done: 50, at: "connect", notes: { model: "mine" } }); expect(m.answers.x.firstRight).toBe(true); }
  });
  it("keeps both computers' lessons and the learner's own links in the graph", () => {
    const get = (id: string) => [l, other].find((x) => x.id === id), one = addLesson(emptyGraph(), l), two = addLesson(emptyGraph(), other);
    const own = connect(one, { from: one.bubbles[0].id, to: one.bubbles.at(-1)!.id, type: "is like", sentence: "They follow the same pattern." }).graph;
    const g = merge("graph", two, own, get) as Graph;
    expect(new Set(g.bubbles.flatMap((b) => b.lessons))).toEqual(new Set([l.id, other.id]));
    expect(g.edges.some((e) => e.by === "learner")).toBe(true);
  });
});

it("is off unless a folder is set, and keeps file names safe", () => {
  expect(exchange({ have: {}, put: [{ key: "depth", base: null, value: 1 }] }, "")).toEqual({ off: true });
  for (const key of ["../x", "a/b", "a.b", ""]) expect(ExchangeS.safeParse({ have: {}, put: [{ key, base: null, value: 1 }] }).success).toBe(false);
});
