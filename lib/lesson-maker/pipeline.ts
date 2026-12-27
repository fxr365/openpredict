// Read → plan → build each part with tools → check → review. The model writes; code calculates and decides.
import { AsyncLocalStorage } from "node:async_hooks";
import { z } from "zod";
import { checkUnits, getFn, parseQuantity, sameDim, type Call } from "@/lib/physics";
import { parseExpr, symbolLatex, toLatex } from "@/lib/physics/expr";
import { getTemplate } from "@/lib/sims";
import { chat, AiError, type Content, type Message } from "@/lib/opencode";
import { isChoice, solveQuestion } from "@/lib/lesson/questions";
import { ChecksS, EquationS, ModelS, OpenS, PlanS, PracticeS, ReadyS, SymbolS, type Idea, type Lesson, type Link, type Plan, type Question, type View } from "@/lib/lesson/schema";
import { needsOf, sayUntaught, Taught } from "@/lib/lesson/taught";
import { behindTheScenes, cleanWords, findQuantities, strayNumbers, type Known } from "@/lib/lesson/text";
import { newBench, runTool, TOOLS, toolSpecs, type Bench } from "@/lib/tools/bench";
import { badLatex, checkLesson, givesAway, guessProblem, setText, textFields, type Problem } from "./check";
import { openSummary, partPrompt, planPrompt, readPrompt, reviewPrompt, topicsPrompt, type PartName } from "./prompts";

export type Tell = (label: string) => void;

const submit = (name: string, description: string, schema: z.ZodType) => ({ type: "function", function: { name, description, parameters: z.toJSONSchema(schema, { io: "input", target: "draft-7", unrepresentable: "any" }) } });
const material = (text: string, max = 14000) => `<material>\n${text.slice(0, max).replace(/<\/?material>/gi, "")}\n</material>`;
const issuesOf = (e: z.ZodError) => e.issues.slice(0, 6).map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ");

/** Hosts stop a request after about five minutes, and one model call can take most of that. So after `until`,
 *  a step stops between calls and throws its state. The route seals it and the browser sends it back to go on.
 *  Without a clock, as in scripts, a step runs to the end. */
type State = { messages: Message[]; turn: number; failures: number; bench?: Bench };
export class Pause extends Error { constructor(public state: State) { super("paused"); } }
export const clock = new AsyncLocalStorage<{ state?: State; until: number }>();
const pauseIfLate = (state: State) => { if (Date.now() > (clock.getStore()?.until ?? Infinity)) throw new Pause(state); };

/** A reply that ran out of room holds only half-finished thinking. Its notes go back once, because they can hold a real find:
 *  the reviewer once spotted wrong physics, ran out of room, and lost it. In a long tool loop they'd be paid for every turn, so there they're dropped. */
export const kept = (r: { message: Message; finish: string }, notes = false): Message => {
  if (r.finish !== "length" || r.message.role !== "assistant" || r.message.tool_calls?.length) return r.message;
  const found = notes && (r.message.reasoning_content || r.message.content);
  return { role: "assistant", content: found ? `My notes so far:\n${found.slice(0, 50000)}` : "I spent too long thinking." };
};

/** Asks for one structured answer, and gives the model up to two chances to fix what fails. */
async function ask<T>(system: string, user: Content, name: string, schema: z.ZodType<T>, check: (v: T) => string | null = () => null, opts: { effort?: "low" | "high"; maxTokens?: number; tries?: number; timeoutMs?: number } = {}): Promise<T> {
  const old = clock.getStore()?.state;
  const messages: Message[] = old?.messages ?? [{ role: "system", content: system }, { role: "user", content: user }];
  let last = "";
  for (let i = old?.turn ?? 0; i < (opts.tries ?? 3); i++) {
    if (i > (old?.turn ?? 0)) pauseIfLate({ messages, turn: i, failures: 0 });
    const r = await chat({ model: "lesson", messages, tools: [submit(name, "Send the finished result.", schema)], choice: "auto", effort: opts.effort ?? "low", maxTokens: opts.maxTokens ?? 9000, timeoutMs: opts.timeoutMs });
    messages.push(kept(r, true));
    const call = r.message.tool_calls?.find((c) => c.function.name === name);
    if (!call) { messages.push({ role: "user", content: r.finish === "length" ? `You ran out of room. Don't check anything again. Go straight to calling ${name}, and include everything your notes settled on.` : `Call ${name} now.` }); last = "no result was sent"; continue; }
    let problem: string | null;
    try {
      const p = schema.safeParse(JSON.parse(call.function.arguments));
      problem = p.success ? check(p.data) : issuesOf(p.error);
      if (p.success && !problem) return p.data;
    } catch { problem = "The arguments weren't valid JSON"; }
    last = problem!;
    for (const c of r.message.tool_calls!) messages.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify({ error: c === call ? `${problem}. Fix this and call ${name} again` : "Unknown tool" }) });
  }
  throw new AiError("upstream", `The lesson maker couldn't finish this step (${last}).`);
}

// ---------- 1. Read ----------
export const ReadingS = z.object({ text: z.string().max(20000), equations: z.array(z.string().max(300)).max(20), readable: z.boolean() });
export type Reading = z.infer<typeof ReadingS>;
export const readImages = (images: string[]) =>
  ask(readPrompt, [{ type: "text", text: "Copy out this material." }, ...images.map((url) => ({ type: "image_url" as const, image_url: { url } }))], "submit_reading", ReadingS, undefined, { maxTokens: 12000 })
    .then((r) => ({ ...r, equations: r.equations.map((e) => e.replace(/^\$+|\$+$/g, "")).filter((e) => !badLatex(`$${e}$`)) }));

const TopicsS = z.object({ topics: z.array(z.object({ title: z.string().min(2).max(100), from: z.number().int().min(1), to: z.number().int().min(1) })).max(80) });
export type Topic = z.infer<typeof TopicsS>["topics"][number];
export const findTopics = (headings: { page: number; text: string }[], pages: number) =>
  ask(topicsPrompt, `The document has ${pages} pages.\n${material(headings.map((h) => `p${h.page}: ${h.text}`).join("\n"), 45000)}`, "submit_topics", TopicsS, undefined, { maxTokens: 12000 })
    .then((r) => r.topics.filter((t) => t.from <= pages).map((t) => ({ ...t, to: Math.min(pages, Math.max(t.from, t.to)) })));

// ---------- 2. Plan ----------
export const PlanAnswerS = z.object({
  status: z.enum(["ok", "too_wide", "not_physics", "unsupported"]),
  message: z.string().max(400).optional(),
  topics: z.array(z.string().max(100)).max(8).optional(),
  plan: PlanS.optional(),
});
export type PlanAnswer = z.infer<typeof PlanAnswerS>;

export function checkPlan(p: Plan): string | null {
  const fns = p.functions.filter((f) => !getFn(f)), ts = p.templates.filter((t) => !getTemplate(t));
  if (fns.length) return `These functions don't exist: ${fns.join(", ")}. Use ids from the list`;
  if (ts.length) return `These templates don't exist: ${ts.join(", ")}`;
  for (const e of p.equations) { const u = checkUnits(e.equation, e.units); if (!u.ok) return `Equation "${e.equation}": ${u.message}`; }
  return null;
}
export const makePlan = (text: string, isTopic: boolean, earlier: string[]) =>
  ask(planPrompt(), `${isTopic ? "The learner typed this topic:" : "The learner's material:"}\n${material(text)}${earlier.length ? `\nIdeas this learner has already met: ${earlier.slice(0, 40).join(", ")}` : ""}`, "submit_plan", PlanAnswerS,
    (a) => (a.status === "ok" ? (a.plan ? checkPlan(a.plan) : "plan is missing") : a.status === "too_wide" && (a.topics?.length ?? 0) < 2 ? "topics is missing" : null));

// ---------- 3 and 4. Build a part with tools ----------
// The slip and the longer problem set are only for lessons written by hand. Code typesets the symbols.
const PlainSymbolS = SymbolS.omit({ latex: true }), PlainEquationS = EquationS.omit({ latex: true }).extend({ symbols: z.array(PlainSymbolS).min(1).max(8) });
const FinishModelS = ModelS.omit({ equation: true, equations: true, slip: true }).extend({ equation: PlainEquationS, equations: z.array(PlainEquationS.extend({ when: z.string().trim().min(8).max(300).describe("When to use it, in one sentence") })).max(6).optional() });
const FinishReadyS = ReadyS.required({ example: true, view: true }).extend({ words: ReadyS.shape.words.min(2), questions: ReadyS.shape.questions.min(1), symbols: z.array(PlainSymbolS).max(5) });
const FINISH = { open: OpenS.extend({ ready: FinishReadyS }), model: FinishModelS, practice: PracticeS.omit({ more: true }).required({ worked2: true }), checks: ChecksS } as const;
export type Opening = Pick<Lesson, "open" | "questions"> & { ready?: Lesson["ready"] };
const PART_TOOLS: Record<PartName, string[]> = {
  open: ["calculate", "show_picture", "make_interactive", "build_scene", "show_graph", "ask_question"],
  model: ["calculate", "check_units", "make_interactive", "build_scene", "run_experiment", "show_graph", "draw_diagram", "show_real_data", "ask_question"],
  practice: ["calculate", "ask_question", "check_answer", "draw_diagram", "show_picture"],
  checks: ["calculate", "ask_question", "update_graph"],
};
export type PartResult = { part: PartName; data: unknown; views: Record<string, View>; questions: Record<string, Question>; calcs: Call[][]; ideas: Idea[]; links: Link[] };

/** Tells the model which of its questions ask about something it hasn't taught by then. */
function tooSoon(t: Taught, qs: Question[]): string | null {
  const bad = qs.map((q) => ({ id: q.id, needs: needsOf(q, t).filter((n) => n.from === null) })).filter((x) => x.needs.length);
  return bad.length ? `${bad.map((x) => sayUntaught(x.id, x.needs)).join(". ")}. Explain it before that question, or ask the question again without it` : null;
}
const teachOpening = (t: Taught, o: Lesson["open"], q: Question) => { t.say(o.explanation.course, "open.explanation"); t.say(q.spec.why, "open"); };

function finishProblem(part: PartName, d: Record<string, never>, b: Bench, known: Known[], plan: Plan, before: Opening | undefined, /** Says so when a question comes before its teaching. The whole lesson is checked for that again at the end. */ strict: boolean): string | null {
  const q = (id: string | undefined, what: string, ok: (q: Question) => boolean, need: string): string | null => {
    if (id === undefined) return null;
    if (!b.questions[id]) return `${what}: there is no question "${id}". Yours are ${Object.keys(b.questions).join(", ") || "none"}`;
    return ok(b.questions[id]) ? null : `${what} must be ${need}`;
  };
  const calc = (x: Question) => x.spec.type === "calculate";
  const texts: string[] = [];
  const collect = (v: unknown) => { if (typeof v === "string") texts.push(v); else if (v && typeof v === "object") Object.values(v).forEach(collect); };
  if (part === "open") {
    const o = d as unknown as z.infer<(typeof FINISH)["open"]>, p = b.questions[o.question], r = o.ready;
    const bad = q(o.question, "question", (x) => isChoice(x), "a compare, change, which_way or value question");
    if (bad) return bad;
    if (!b.views[o.view]) return `view: there is no view "${o.view}"`;
    if (!p.solved.temptingKey) return "The prediction question needs `tempting`: the wrong option the misconception leads to. Ask it again with tempting set";
    const keys = p.solved.options!.map((x) => x.key), picks = o.students.map((s) => s.picks);
    if (picks.some((k) => !keys.includes(k))) return `students must pick from ${keys.join(", ")}`;
    if (!picks.includes(p.solved.correct!) || !picks.includes(p.solved.temptingKey)) return `One student must pick "${p.solved.correct}" (right) and the other "${p.solved.temptingKey}" (tempting)`;
    const hard = guessProblem(p);
    if (hard) return hard;
    if (b.views[o.view].kind === "picture") return "view must be something that runs, such as an interactive";
    const seen = b.views[r.view], runs = b.views[o.view];
    if (!seen) return `ready.view: there is no view "${r.view}"`;
    if ("template" in seen && "template" in runs && seen.template === runs.template) return "ready.view shows the same interactive as the prediction, which would give the result away. Use show_picture or another template";
    for (const id of r.questions) { const wrong = id === o.question ? "ready.questions must not be the prediction" : q(id, "ready.questions", isChoice, "compare, change, which_way or value questions"); if (wrong) return wrong; }
    const t = new Taught(plan.known);
    t.ready({ ...r, symbols: r.symbols.map((s) => ({ ...s, latex: symbolLatex(s.symbol) })) });
    // The prediction's own ideas are what the lesson is about to teach, so only its words count.
    const soon = tooSoon(t, [...r.questions.map((id) => b.questions[id]), { ...p, spec: { ...p.spec, concepts: [] } } as Question]);
    if (soon && strict) return soon;
    collect([o.explanation, o.students.map((s) => s.says), r.intro, r.example, r.words.map((w) => w.meaning), r.symbols.map((s) => s.meaning)]);
  }
  if (part === "model") {
    const m = d as unknown as z.infer<typeof FinishModelS>;
    // The model often gives a view's id where the question about that view is wanted. There is only one thing it can mean.
    for (const k of ["activity", "experiment"] as const) if (m[k] && !b.questions[m[k]] && b.views[m[k]]) m[k] = Object.values(b.questions).filter((x) => x.spec.view === m[k]).at(-1)?.id ?? m[k];
    const bad = q(m.contradictionQuestion, "contradictionQuestion", isChoice, "a compare, change, which_way or value question")
      ?? q(m.activity, "activity", (x) => ["set", "sketch", "draw_forces", "rank", "measure", "pattern"].includes(x.spec.type), "a set, sketch, draw_forces or rank question")
      ?? q(m.experiment, "experiment", (x) => ["measure", "pattern"].includes(x.spec.type), "a measure or pattern question");
    if (bad) return bad;
    if (!["forces", "vectors", "still"].includes(b.views[m.diagram]?.kind)) return "diagram must be the id of a view made with draw_diagram";
    if (b.views[m.graph]?.kind !== "graph" && b.views[m.graph]?.kind !== "data") return "graph must be the id of a view made with show_graph";
    const u = checkUnits(m.equation.text, Object.fromEntries(m.equation.symbols.map((s) => [s.symbol, s.unit])));
    if (!u.ok) return `equation: ${u.message}`;
    for (const e of m.equations ?? []) { const v = checkUnits(e.text, Object.fromEntries(e.symbols.map((s) => [s.symbol, s.unit]))); if (!v.ok) return `equations, "${e.text}": ${v.message}`; }
    if (before?.ready && strict) {
      const t = new Taught(plan.known);
      t.ready(before.ready); teachOpening(t, before.open, before.questions[before.open.question]);
      const soon = tooSoon(t, [b.questions[m.contradictionQuestion]]);
      t.say(m.contradiction, "model"); t.say(m.model.course, "model");
      for (const e of [m.equation, ...(m.equations ?? [])]) t.equation({ ...e, symbols: e.symbols.map((s) => ({ ...s, latex: symbolLatex(s.symbol) })) }, "model");
      for (const e of m.equations ?? []) t.say(e.when, "model");
      const late = tooSoon(t, [m.activity, m.experiment].filter((x) => x !== undefined).map((x) => b.questions[x]));
      const missed = (plan.ideas ?? []).filter((i) => !t.idea(i));
      const all = [soon, late, missed.length ? `Later questions rest on these ideas, and nothing has named them yet: ${missed.join(", ")}. Name and explain each one in model.course` : null].filter(Boolean);
      if (all.length) return all.join(". ");
    }
    collect([m.wrongIdea, m.contradiction, m.model, m.equations?.map((e) => e.when)]);
    const hidden = b.questions[m.experiment ?? ""]?.solved.hidden;
    if (hidden && givesAway(hidden, texts.map((t) => ["", t])) !== undefined) return "The text gives the experiment's hidden value, and the learner reads it before finding that value. Leave that number out of wrongIdea, contradiction and model, along with anything calculated from it";
  }
  if (part === "practice") {
    const p = d as unknown as z.infer<(typeof FINISH)["practice"]>;
    for (const k of ["worked", "worked2", "faded", "full", "transfer"] as const) { const bad = q(p[k], k, calc, "a calculate question"); if (bad) return bad; }
    if (new Set([p.worked, p.worked2, p.faded, p.full, p.transfer]).size < 5) return "worked, worked2, faded, full and transfer must be five different questions";
    const extra = q(p.extra, "extra", (x) => !calc(x), "a fix, rank or change question");
    if (extra) return extra;
    if (!p.extra) return "extra is missing: add a fix, rank or change question aimed at the misconception";
    const t = b.questions[p.transfer].spec;
    if (t.type === "calculate" && !t.extra_info) return "The transfer question needs extra_info, a piece of irrelevant information in its prompt";
    const steps = b.questions[p.worked].solved.work!.length * 3;
    if (p.whys.some((w) => w.step >= steps)) return "whys: a step number is too high";
    collect(p.whys);
  }
  if (part === "checks") {
    const c = d as unknown as z.infer<typeof ChecksS>;
    const all = [...c.precheck, ...c.exit, ...c.later];
    for (const id of all) { const bad = q(id, "checks", isChoice, "a compare, change, which_way or value question"); if (bad) return bad; }
    if (new Set(all).size < all.length) return "Use each question once";
    if (!b.ideas.length) return "Call update_graph before finish_part";
  }
  for (const t of texts) {
    const bad = badLatex(t);
    if (bad) return bad;
    const talk = behindTheScenes(t);
    if (talk) return `Learners read this text, so don't mention "${talk}"`;
    const stray = strayNumbers(t, known);
    if (stray.length) return `The text mentions ${stray.join(", ")}, which no tool gave. Get it from calculate, copy a number a tool gave you, or leave it out. Text: "${t.slice(0, 80)}…"`;
  }
  return null;
}

/** Writes one part of a lesson. Finished parts are kept by the browser, so a failure here only repeats this part. */
export async function makePart(part: PartName, plan: Plan, source: string, ctx: { open?: Opening; existing?: Idea[]; problems?: string[] }, tell: Tell = () => {}): Promise<PartResult> {
  const old = clock.getStore()?.state;
  const bench = old?.bench ?? newBench(part[0], { existing: ctx.existing ?? [], names: plan.ideas ?? [] });
  if (!old) bench.known.push(...findQuantities(`${plan.situation} ${plan.mainIdea}`).map((f) => ({ value: f.value, dim: f.dim })));
  const names = PART_TOOLS[part].filter((n) => n in TOOLS);
  const tools = [...toolSpecs(names), submit("finish_part", "Send this part when everything it needs exists.", FINISH[part])];
  const messages: Message[] = old?.messages ?? [
    { role: "system", content: partPrompt(part, plan) },
    { role: "user", content: [
      ctx.open ? openSummary(ctx.open) : "",
      part === "checks" && ctx.existing?.length ? `Ideas already on this learner's graph: ${ctx.existing.map((i) => i.name).join(", ")}` : "",
      `The learner's material, for level and notation only:\n${material(source.slice(0, 5000))}`,
      ctx.problems?.length ? `An earlier version had these problems. Avoid them:\n- ${ctx.problems.join("\n- ")}` : "",
    ].filter(Boolean).join("\n\n") },
  ];
  let failures = old?.failures ?? 0;
  for (let turn = old?.turn ?? 0; turn < 18; turn++) {
    if (turn > (old?.turn ?? 0)) pauseIfLate({ messages, turn, failures, bench });
    const r = await chat({ model: "lesson", messages, tools, effort: "low", maxTokens: 10000 });
    messages.push(kept(r));
    if (!r.message.tool_calls?.length) { messages.push({ role: "user", content: r.finish === "length" ? "You ran out of room while thinking. Don't work anything out yourself. Call a tool now, and let the engine do the numbers." : "Use the tools, then call finish_part." }); if (++failures > 3) break; continue; }
    let done: PartResult | null = null;
    for (const c of r.message.tool_calls) {
      let result: Record<string, unknown>;
      if (c.function.name === "finish_part") {
        let problem: string | null;
        let data: Record<string, unknown> | undefined;
        try {
          const p = FINISH[part].safeParse(JSON.parse(c.function.arguments));
          problem = p.success ? finishProblem(part, p.data as never, bench, bench.known, plan, ctx.open, failures < 3) : issuesOf(p.error);
          if (p.success) data = p.data as never;
        } catch { problem = "The arguments weren't valid JSON"; }
        if (!problem && data) done = { part, data: tidy(part, data), views: bench.views, questions: bench.questions, calcs: bench.calcs, ideas: bench.ideas, links: bench.links };
        else failures++;
        result = problem ? { error: problem } : { ok: true };
      } else {
        if (TOOLS[c.function.name]) tell(TOOLS[c.function.name].label);
        const out = runTool(c.function.name, c.function.arguments, bench, names);
        result = out.result;
      }
      messages.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify(result) });
    }
    if (done) return prune(done);
    if (failures > 6) break;
  }
  throw new AiError("upstream", "This part of the lesson couldn't be finished.");
}

/** Code adds the typeset equation, so the learner always sees what was checked. */
function tidy(part: PartName, data: Record<string, unknown>): unknown {
  const clean = (v: unknown): unknown => (typeof v === "string" ? (v.includes(" ") ? cleanWords(v) : v) : Array.isArray(v) ? v.map(clean) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) : v);
  // Ids and fixed lists must stay exactly as sent.
  if (part === "checks") return data;
  const letter = (s: z.infer<typeof PlainSymbolS>) => { const symbol = s.symbol.replace(/_/g, ""); return { ...s, symbol, latex: symbolLatex(symbol), meaning: cleanWords(s.meaning) }; };
  if (part === "open") { const o = data as { ready: z.infer<typeof FinishReadyS> }; return { ...(clean(data) as object), ready: { ...(clean(o.ready) as object), symbols: o.ready.symbols.map(letter) } }; }
  if (part !== "model") return clean(data);
  const m = data as unknown as z.infer<typeof FinishModelS>;
  const typeset = (e: z.infer<typeof PlainEquationS>) => {
    const symbols = e.symbols.map(letter), text = e.text.replace(/_/g, "");
    return { text, symbols, latex: text.split("=").map((side) => toLatex(parseExpr(side, { symbols: [...symbols.map((s) => s.symbol), "G", "k", "e", "c", "h", "g"] }))).join(" = ") };
  };
  return { ...(clean({ ...m, equation: undefined, equations: undefined }) as object), equation: typeset(m.equation), ...(m.equations?.length && { equations: m.equations.map((e) => ({ ...typeset(e), when: cleanWords(e.when) })) }) };
}

/** Drops drafts the finished part doesn't use. */
function prune(p: PartResult): PartResult {
  const used = JSON.stringify(p.data);
  const questions = Object.fromEntries(Object.entries(p.questions).filter(([id]) => used.includes(`"${id}"`)));
  const wanted = used + JSON.stringify(Object.values(questions).map((q) => q.spec.view ?? ""));
  return { ...p, questions, views: Object.fromEntries(Object.entries(p.views).filter(([id]) => wanted.includes(`"${id}"`))) };
}

// ---------- 5 and 6. Put it together, check it, review it ----------
const ReportS = z.object({ issues: z.array(z.object({ path: z.string().max(120), problem: z.string().max(500), find: z.string().max(1500).optional(), replacement: z.string().max(1500).optional(), severity: z.enum(["wrong", "minor"]) })).max(20) });
export type Review = { lesson: Lesson; /** parts to write again, with reasons */ redo: Problem[]; fixed: number };

/** A second model call reads for wrong physics. Its fixes are applied only if every code check still passes. */
export async function reviewLesson(lesson: Lesson, source: string): Promise<Review> {
  const fields = textFields(lesson);
  const answers = Object.values(lesson.questions).map((q) => `${q.id} (${q.spec.type}): ${q.solved.options ? `right option is "${q.solved.options.find((o) => o.key === q.solved.correct)?.text}"` : `${q.solved.answer ?? ""}${q.solved.work ? `, from ${q.solved.work.map((w) => w.filled).join("; ")}` : ""}`}`).join("\n");
  const arrows = Object.values(lesson.views).flatMap((v) => (v.kind === "forces" || v.kind === "vectors" ? [`${v.id}: ${(v.kind === "forces" ? v.forces : v.vectors).map((a) => `${a.name}, ${a.label}, pointing ${a.angle}° anticlockwise from right`).join("; ")}`] : [])).join("\n");
  const listing = `Misconception: ${lesson.plan.misconception.wrong} → ${lesson.plan.misconception.right}\n\nEngine answers\n${answers}\n\n${arrows ? `Arrows in each diagram\n${arrows}\n\n` : ""}Text by path\n${Object.entries(fields).map(([p, t]) => `${p}: ${t}`).join("\n")}\n\nEquations: ${[lesson.model.equation, ...(lesson.model.equations ?? [])].map((e) => e.text).join("; ")}\nOrder the learner meets the questions: ${lesson.ready.questions.join(", ")}, ${lesson.open.question}, ${lesson.model.contradictionQuestion}, then the model, ${lesson.model.activity}, ${lesson.model.experiment ?? "no experiment"}, then practice, transfer and exit. The pre-check (${lesson.checks.precheck.join(", ")}) is only for a learner who says they know this topic\nLinks: ${lesson.links.map((l) => `${l.from} ${l.type} ${l.to}`).join("; ")}`;
  const { issues } = await ask(reviewPrompt, `${listing}\n\nThe learner's material:\n${material(source.slice(0, 5000))}`, "report", ReportS, undefined, { effort: "low", maxTokens: 12000, timeoutMs: 215_000 });
  let current: Lesson = structuredClone(lesson);
  const redo: Problem[] = [];
  let fixed = 0;
  for (const i of issues) {
    const next: Lesson = structuredClone(current);
    const text = edited(textFields(next)[i.path], i.find, i.replacement);
    const ok = !!text && setText(next, i.path, cleanWords(text)) && follow(current, next, i.path) && resolveAll(next) && !checkLesson(next).length;
    if (ok) { current = next; fixed++; }
    else if (i.severity === "wrong") redo.push({ part: partFor(i.path), message: `${i.path}: ${i.problem}` });
  }
  return { lesson: current, redo, fixed };
}
/** Puts one correction into a text. A short snippet never replaces a whole paragraph. */
export function edited(old: string | undefined, find: string | undefined, replacement: string | undefined): string | null {
  if (!old || !replacement) return null;
  if (find && old.includes(find)) return old.replace(find, () => replacement);
  return replacement.length > old.length * 0.6 && replacement.length < old.length * 1.8 ? replacement : null;
}
const partFor = (path: string): PartName => {
  const [head, id = ""] = path.split(".");
  if (head === "ready") return "open";
  if (head === "open" || head === "model" || head === "practice" || head === "checks") return head;
  return ({ o: "open", m: "model", p: "practice" } as Record<string, PartName>)[id[0]] ?? "checks";
};
/** A correction can change a number in a question's story. The calculation must change with it, or the new story would be marked
 *  with the old answer. Returns false, so the correction is refused, when it isn't clear which input the number belongs to. */
export function follow(before: Lesson, after: Lesson, path: string): boolean {
  const id = path.match(/^questions\.(.+)\.spec\.prompt$/)?.[1];
  if (!id) return true;
  const q = after.questions[id], was = findQuantities(before.questions[id].spec.prompt), now = findQuantities(q.spec.prompt);
  const equal = (a: Known, b: Known) => sameDim(a.dim, b.dim) && Math.abs(a.value - b.value) <= 1e-9 * Math.abs(a.value);
  const gone = was.filter((x) => !now.some((y) => equal(x, y))), fresh = now.filter((x) => !was.some((y) => equal(x, y)));
  // Words only. A choice question can also drop a number nobody needs.
  if (!fresh.length) return !gone.length || isChoice(q);
  if (fresh.length > 1 || gone.length !== 1 || !sameDim(fresh[0].dim, gone[0].dim)) return false;
  let hits = 0;
  q.spec = JSON.parse(JSON.stringify(q.spec), (key, v) => (key !== "args" ? v : Object.fromEntries(Object.entries(v as Record<string, string>).map(([k, t]) => {
    const old = parseQuantity(t);
    return old && equal(old, gone[0]) ? (hits++, [k, fresh[0].text]) : [k, t];
  }))));
  return hits > 0;
}
/** Works every answer out again after an edit, since option wording is stored with it. */
function resolveAll(l: Lesson): boolean {
  try { for (const q of Object.values(l.questions)) l.questions[q.id] = solveQuestion(q.id, q.spec, l.views); return true; } catch { return false; }
}
