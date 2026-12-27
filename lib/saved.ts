// Keeps everything a learner has on this server, so any computer that opens the site carries on from the same place.
// Off unless OPENPREDICT_SAVE_DIR is set. There are no accounts: everyone who can open the site shares one set of data, so turn it on only for a private site.
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const Key = z.string().regex(/^[\w:-]{1,120}$/), Rev = z.string().max(60);
export const ExchangeS = z.object({
  /** The version this browser has of each item. */
  have: z.record(Key, Rev),
  /** What changed in this browser, and the version it was changed from. A null value is a deletion. */
  put: z.array(z.object({ key: Key, base: Rev.nullable(), value: z.unknown() })).max(3000),
});
export type Exchange = z.infer<typeof ExchangeS>;
export type Exchanged = { off: true } | {
  /** New versions of what was stored. */
  done: Record<string, string>;
  /** Items this browser doesn't have the newest version of, including any it tried to store over one it hadn't seen. */
  changed: Record<string, { rev: string; value: unknown }>;
  /** Items it once stored here that are gone, because the server's copy was lost. */
  missing: string[];
};

const MOST = 3000;
type Item = { rev: string; value: unknown };
let made = 0;

/** One round of syncing. It never waits part-way, so two computers can't store at the same moment. */
export function exchange(x: Exchange, dir = process.env.OPENPREDICT_SAVE_DIR): Exchanged {
  if (!dir) return { off: true };
  mkdirSync(dir, { recursive: true });
  const file = (k: string) => join(dir, `${encodeURIComponent(k)}.json`);
  const read = (k: string): Item | null => { try { return JSON.parse(readFileSync(file(k), "utf8")); } catch { return null; } };
  const keys = new Set(readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => decodeURIComponent(f.slice(0, -5))));
  const out = { done: {} as Record<string, string>, changed: {} as Record<string, Item>, missing: [] as string[] }, asked = new Set(x.put.map((p) => p.key));
  for (const { key, base, value } of x.put) {
    const now = keys.has(key) ? read(key) : null;
    // Someone else stored it first. This browser has to look at that before it stores its own.
    if (now && now.rev !== base) { out.changed[key] = now; continue; }
    if (!now && keys.size >= MOST) throw new Error("Too many saved items");
    const rev = `${Date.now().toString(36)}-${process.pid}-${(made++).toString(36)}`;
    // Written beside the old copy and then swapped, so a power cut can't leave half a file.
    writeFileSync(`${file(key)}.new`, JSON.stringify({ rev, value: value ?? null }));
    renameSync(`${file(key)}.new`, file(key));
    keys.add(key);
    out.done[key] = rev;
  }
  for (const key of keys) if (!asked.has(key)) { const now = read(key); if (now && now.rev !== x.have[key]) out.changed[key] = now; }
  out.missing = Object.keys(x.have).filter((k) => !asked.has(k) && !keys.has(k));
  return out;
}
