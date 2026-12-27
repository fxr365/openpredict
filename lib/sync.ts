// Keeps this browser and the server the same. The browser always has its own full copy, so the site works while the server can't be reached.
import type { Exchange, Exchanged } from "./saved";

export type Meta = { /** the server's version of each item this browser has seen */ revs: Record<string, string>; /** changed here and not stored on the server yet */ dirty: string[] };
/** off: this site doesn't save on its server. */
export type SyncState = "starting" | "off" | "saved" | "waiting";
type Host = {
  keys: () => string[]; get: (k: string) => unknown;
  /** Puts something from the server in this browser. Undefined deletes it. */
  set: (k: string, v: unknown) => void;
  /** Checks something from the server, and gives undefined if it can't be used. */
  check: (k: string, v: unknown) => unknown;
  merge: (k: string, theirs: unknown, mine: unknown) => unknown;
  meta: () => Meta | undefined; saveMeta: (m: Meta) => void;
  post: (x: Exchange) => Promise<Exchanged>; onState: (s: SyncState) => void;
};
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** Lessons first, because progress and the graph are joined with the help of their lessons. */
const rank = (k: string) => (k.startsWith("lesson:") ? 0 : k === "graph" ? 2 : 1);
const BATCH = 2_000_000;

export function makeSync(h: Host) {
  let revs: Record<string, string> = {}, n = 0, off = false, started = false, running: Promise<void> | null = null;
  const dirty = new Map<string, number>(), keep = () => h.saveMeta({ revs, dirty: [...dirty.keys()] });

  /** Reads what this browser knew last time. Anything the server has never seen counts as changed. */
  const start = () => {
    const m = h.meta();
    started = true;
    revs = { ...m?.revs };
    for (const k of [...(m?.dirty ?? []), ...h.keys().filter((k) => !(k in revs))]) dirty.set(k, ++n);
  };
  // Before the start, what was known last time hasn't been read yet, so it mustn't be written over.
  const touch = (k: string) => { dirty.set(k, ++n); if (started && !off) keep(); };

  async function round() {
    const sent = new Map<string, number>(), put: Exchange["put"] = [];
    let size = 0;
    for (const [key, at] of [...dirty].sort(([a], [b]) => rank(a) - rank(b))) {
      if (size > BATCH) break;
      const value = h.get(key) ?? null;
      size += JSON.stringify(value).length;
      put.push({ key, base: revs[key] ?? null, value });
      sent.set(key, at);
    }
    const a = await h.post({ have: revs, put });
    if ("off" in a) { off = true; return; }
    for (const [k, rev] of Object.entries(a.done)) { revs[k] = rev; if (dirty.get(k) === sent.get(k)) dirty.delete(k); }
    for (const [k, { rev, value }] of Object.entries(a.changed).sort(([x], [y]) => rank(x) - rank(y))) {
      const mine = h.get(k), theirs = value === null ? undefined : h.check(k, value);
      revs[k] = rev;
      if (value !== null && theirs === undefined) continue;
      if (!dirty.has(k)) { if (!same(mine, theirs)) h.set(k, theirs); continue; }
      // Changed in both places. A deletion made here stands. One made elsewhere doesn't remove work done here.
      const both = mine === undefined ? undefined : theirs === undefined ? mine : h.merge(k, theirs, mine);
      if (!same(both, mine)) h.set(k, both);
      if (same(both, value)) dirty.delete(k);
    }
    for (const k of a.missing) { delete revs[k]; if (h.get(k) !== undefined) dirty.set(k, ++n); }
    keep();
  }
  /** Sends and fetches until both sides are the same. */
  const run = (): Promise<void> => {
    if (off) return Promise.resolve();
    return (running ??= (async () => {
      try { for (let i = 0; i === 0 || (dirty.size && !off && i < 200); i++) await round(); h.onState(off ? "off" : "saved"); }
      catch { h.onState("waiting"); }
      finally { running = null; }
    })());
  };
  return { start, touch, run, isOff: () => off, pending: () => dirty.size };
}
