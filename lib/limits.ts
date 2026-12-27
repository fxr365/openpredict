// Spending and rate limits, counted on this server.
// ponytail: counts live in memory and one local file, so each serverless instance keeps its own. Use a shared store such as Redis before opening the site to the public.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const DIR = ".data", FILE = `${DIR}/usage.json`;
type Usage = { day: string; usd: number; total: number };
const today = () => new Date().toISOString().slice(0, 10);

let usage: Usage = { day: today(), usd: 0, total: 0 };
function load(): Usage {
  // Read every time: the site and the test scripts can run side by side and share this file.
  try {
    const f = JSON.parse(readFileSync(FILE, "utf8"));
    if (f.total >= usage.total) usage = { day: String(f.day), usd: Number(f.usd), total: Number(f.total) };
  } catch { /* no file yet, or a read-only disk: use what this process has counted */ }
  if (usage.day !== today()) usage = { day: today(), usd: 0, total: usage.total };
  return usage;
}

const num = (v: string | undefined, d: number) => (Number(v) > 0 ? Number(v) : d);
export const dailyLimit = () => num(process.env.OPENCODE_DAILY_USD_LIMIT, 0.5);
export const lessonsPerDay = () => num(process.env.OPENCODE_LESSONS_PER_DAY, 10);

export function addSpend(usd: number) {
  const u = load();
  u.usd += usd;
  u.total += usd;
  try { mkdirSync(DIR, { recursive: true }); writeFileSync(FILE, JSON.stringify(u)); } catch { /* read-only disk: memory still counts */ }
}
/** What a call cost. If the provider doesn't say, guess high from its size, so the limits still stop it. */
export const costOf = (u: { cost?: number | string; prompt_tokens?: number; completion_tokens?: number } | undefined) =>
  u?.cost !== undefined && u.cost !== null && Number.isFinite(Number(u.cost)) ? Number(u.cost) : ((u?.prompt_tokens ?? 20_000) * 3 + (u?.completion_tokens ?? 4000) * 15) / 1e6;
export const spentToday = () => load().usd;
export const spentTotal = () => load().total;
/** Stops at the daily limit, and at a lifetime limit when one is set (test scripts always set one). */
export const overBudget = () => spentToday() >= dailyLimit() || spentTotal() >= num(process.env.OPENCODE_TOTAL_USD_LIMIT, Infinity);

const hits = new Map<string, number[]>();
/** True if `who` has done `what` fewer than `max` times in the last `ms`. Counts this one. */
export function allow(what: string, who: string, max: number, ms: number): boolean {
  const key = `${what}:${who}`, now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < ms);
  if (recent.length >= max) return false;
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v.at(-1)! > 864e5) hits.delete(k);
  return true;
}
export const clientId = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
