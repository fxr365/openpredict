// Makes real lessons with the live model and saves them as test cases.
// Usage: npm run lessons -- <case-name> [...more]   or   npm run lessons -- --all
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { makeLesson } from "../lib/lesson-maker/make";
import { spentTotal } from "../lib/limits";
import { CASES } from "../tests/cases";

// Hard stop for all test spending on this machine, in US dollars. chat() refuses to go past it.
process.env.OPENCODE_TOTAL_USD_LIMIT = "0.38";

const args = process.argv.slice(2);
const names = args.includes("--all") ? Object.keys(CASES).filter((n) => !existsSync(`tests/lessons/${n}.json`)) : args.filter((a) => !a.startsWith("--"));
mkdirSync("tests/lessons", { recursive: true });
mkdirSync(".data/runs", { recursive: true });

/** Saves every reply under tests/recorded, and reuses the ones already there, so a rerun only pays for what's new. */
function recorder(dir: string) {
  const real = globalThis.fetch;
  mkdirSync(dir, { recursive: true });
  const seen = new Map<string, number>(), open = new Set<Promise<unknown>>();
  globalThis.fetch = async (url, init) => {
    const { messages } = JSON.parse(String(init!.body)), task = String(messages[0].content).match(/^TASK (\w+)/)![1];
    const turn = messages.filter((m: { role: string }) => m.role === "assistant").length;
    // A part that is written a second time gets its own recordings.
    if (!turn) seen.set(task, (seen.get(task) ?? 0) + 1);
    const round = seen.get(task)! > 1 ? `-again${seen.get(task)}` : "", file = `${dir}/${task}-${turn}${round}.json`;
    if (existsSync(file)) return Response.json({ choices: [JSON.parse(readFileSync(file, "utf8"))], usage: { cost: 0 } });
    const call = real(url, init).then(async (res) => { if (res.ok) writeFileSync(file, JSON.stringify((await res.clone().json()).choices[0], null, 1)); return res; });
    open.add(call);
    return call.finally(() => open.delete(call));
  };
  // Parts are written side by side. If one fails, the others are paid for, so wait and keep them.
  return async () => { while (open.size) { await Promise.allSettled(open); await new Promise((r) => setTimeout(r, 500)); } globalThis.fetch = real; };
}

async function one(name: string) {
  const c = CASES[name];
  if (!c) return console.log(`No case called ${name}`);
  const t0 = Date.now();
  const stop = args.includes("--record") ? recorder(`tests/recorded/${name}`) : async () => {};
  try {
    const made = await makeLesson(await c.text(), c.source, { id: `test-${name}`, now: 1766700000000, tell: args.includes("--verbose") ? (l) => console.log(`  ${name}: ${l}`) : undefined });
    writeFileSync(`.data/runs/${name}.json`, JSON.stringify(made, null, 1));
    const secs = Math.round((Date.now() - t0) / 1000);
    if (!made.lesson) return console.log(`${name}: ${made.answer.status} (${secs}s) ${made.answer.message ?? made.answer.topics?.join("; ") ?? ""}`);
    if (made.problems.length) return console.log(`${name}: FAILED CHECKS (${secs}s)\n  - ${made.problems.map((p) => `${p.part}: ${p.message}`).join("\n  - ")}`);
    writeFileSync(`tests/lessons/${name}.json`, JSON.stringify(made.lesson, null, 1));
    console.log(`${name}: ok (${secs}s) "${made.lesson.plan.title}" ${made.lesson.status}${made.lesson.reviewNotes?.length ? ` review notes: ${made.lesson.reviewNotes.join(" | ")}` : ""}`);
  } catch (e) {
    console.log(`${name}: ERROR after ${Math.round((Date.now() - t0) / 1000)}s: ${(e as Error).message}`);
  } finally { await stop(); }
}
// One at a time, so the spending cap is checked between lessons.
for (const n of names) await one(n);
console.log(`Spent so far on this machine: $${spentTotal().toFixed(3)}`);
