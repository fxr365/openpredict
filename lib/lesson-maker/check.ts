// Every check a lesson has to pass before anyone sees it. Pure code, so tests run the same ones.
import katex from "katex";
import { checkUnits, getFn, parseUnit, runChain, sameDim } from "@/lib/physics";
import { getData } from "@/data";
import { getPicture } from "@/data/pictures";
import { si } from "@/lib/sims";
import { sceneProblem } from "@/lib/sims/scene";
import { isChoice, solveQuestion, valuesIn } from "@/lib/lesson/questions";
import { isReview, LessonS, ReviewS, type AnyLesson, type Equation, type Lesson, type Question, type Review } from "@/lib/lesson/schema";
import { screens } from "@/lib/lesson/screens";
import { lettersIn, sayUntaught, untaught } from "@/lib/lesson/taught";
import { findQuantities, strayNumbers, type Known } from "@/lib/lesson/text";
import { curve, startSettings, templateOf } from "@/lib/lesson/views";
import { findLoop, sameIdea } from "@/lib/tools/bench";
import type { PartName } from "./prompts";

export type Problem = { part: PartName | "whole"; message: string };

/** All the prose in a lesson, by path. */
export function textFields(l: AnyLesson): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (v: unknown, path: string) => {
    if (typeof v === "string") out[path] = v;
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k);
  };
  if (isReview(l)) walk({ ask: l.review.ask, rows: l.review.rows, differs: l.review.differs }, "review");
  else {
    walk({ explanation: l.open.explanation }, "open");
    l.open.students.forEach((s, i) => (out[`open.students.${i}.says`] = s.says));
    walk({ wrongIdea: l.model.wrongIdea, contradiction: l.model.contradiction, model: l.model.model, slip: l.model.slip }, "model");
    l.model.equations?.forEach((e, i) => { out[`model.equations.${i}.when`] = e.when; e.symbols.forEach((s, j) => (out[`model.equations.${i}.symbols.${j}.meaning`] = s.meaning)); });
    walk({ intro: l.ready.intro, example: l.ready.example }, "ready");
    l.ready.words.forEach((b, i) => { out[`ready.words.${i}.term`] = b.term; out[`ready.words.${i}.meaning`] = b.meaning; });
    l.ready.symbols.forEach((b, i) => (out[`ready.symbols.${i}.meaning`] = b.meaning));
    l.practice.whys.forEach((w, i) => { out[`practice.whys.${i}.ask`] = w.ask; out[`practice.whys.${i}.answer`] = w.answer; });
  }
  for (const q of Object.values(l.questions)) {
    out[`questions.${q.id}.spec.prompt`] = q.spec.prompt;
    out[`questions.${q.id}.spec.why`] = q.spec.why;
    if (q.spec.hint) out[`questions.${q.id}.spec.hint`] = q.spec.hint;
    if (q.spec.type === "explain") { out[`questions.${q.id}.spec.model_answer`] = q.spec.model_answer; q.spec.look_for.forEach((x, i) => (out[`questions.${q.id}.spec.look_for.${i}`] = x)); }
    if (q.spec.type === "rank") q.spec.items.forEach((x, i) => (out[`questions.${q.id}.spec.items.${i}.label`] = x.label));
    if ("steps" in q.spec) q.spec.steps.forEach((x, i) => { if (x.note) out[`questions.${q.id}.spec.steps.${i}.note`] = x.note; });
    if ("options" in q.spec) for (const [k, v] of Object.entries(q.spec.options)) if (v) out[`questions.${q.id}.spec.options.${k}`] = v;
  }
  for (const v of Object.values(l.views)) { out[`views.${v.id}.ask`] = v.ask; if (v.kind === "forces") out[`views.${v.id}.object`] = v.object; }
  l.ideas.forEach((i, n) => (out[`ideas.${n}.sentence`] = i.sentence));
  l.links.forEach((i, n) => (out[`links.${n}.sentence`] = i.sentence));
  return out;
}

export function setText(l: Lesson, path: string, value: string): boolean {
  if (!(path in textFields(l))) return false;
  const keys = path.split(".");
  let at = l as unknown as Record<string, unknown>;
  for (const k of keys.slice(0, -1)) at = at[k] as Record<string, unknown>;
  at[keys.at(-1)!] = value;
  return true;
}

export const partOf = (l: AnyLesson, path: string): PartName | "whole" => {
  const [head, id] = path.split(".");
  if (head === "open" || head === "model" || head === "practice" || head === "checks") return head;
  if (head === "ready") return "open";
  if (head === "ideas" || head === "links") return "checks";
  return ({ o: "open", m: "model", p: "practice", c: "checks" } as Record<string, PartName>)[id?.[0]] ?? "whole";
};

export function knownIn(l: Pick<Lesson, "views" | "questions" | "calcs"> & { plan: object }): Known[] {
  const known: Known[] = findQuantities("situation" in l.plan ? String(l.plan.situation) : "").map((f) => ({ value: f.value, dim: f.dim }));
  for (const c of l.calcs) for (const r of runChain(c)) {
    known.push({ value: r.value, dim: parseUnit(r.unit)!.dim });
    for (const [k, a] of Object.entries(r.args)) known.push({ value: a.value, dim: parseUnit(r.fn.inputs[k].unit)!.dim });
  }
  for (const q of Object.values(l.questions)) {
    known.push(...valuesIn(q.spec));
    if (q.solved.hidden) known.push({ value: q.solved.hidden.value, dim: parseUnit(q.solved.hidden.unit)!.dim });
  }
  for (const v of Object.values(l.views)) {
    if (v.kind === "graph") {
      const c = curve(v), fn = getFn(v.fn)!, xd = parseUnit(fn.inputs[v.x].unit)!.dim, yd = parseUnit(fn.out.unit)!.dim;
      known.push({ value: v.from, dim: xd }, { value: v.to, dim: xd }, ...[c.points[0], c.points[80], c.points.at(-1)!].filter(Boolean).map((p) => ({ value: p.y, dim: yd })));
      for (const [k, t] of Object.entries(v.args)) { const q = findQuantities(t)[0]; if (q) known.push({ value: q.value, dim: parseUnit(fn.inputs[k].unit)!.dim }); }
    } else if (v.kind === "data") {
      const d = getData(v.dataset);
      for (const c of d?.columns ?? []) { const u = parseUnit(c.unit)!; known.push(...d!.rows.map((r) => ({ value: r.values[c.key] * u.scale, dim: u.dim }))); }
    } else if ("template" in v || v.kind === "scene") {
      const t = templateOf(v), S = si(t, startSettings(v));
      for (const [k, p] of Object.entries(t.params)) if (!p.options) known.push({ value: S[k], dim: parseUnit(p.unit)!.dim });
      for (const r of Object.values(t.readouts)) known.push({ value: r.of(S, t.track?.(S).frames.at(-1)), dim: parseUnit(r.unit)!.dim });
    } else if (v.kind === "forces" || v.kind === "vectors") for (const f of v.kind === "forces" ? v.forces : v.vectors) { const q = findQuantities(f.label ?? "")[0]; if (q) known.push({ value: q.value, dim: q.dim }); }
  }
  return known;
}

export function badLatex(text: string): string | null {
  const parts = text.split("$");
  if (parts.length % 2 === 0) return "a dollar sign is missing its pair";
  for (let i = 1; i < parts.length; i += 2) {
    try { katex.renderToString(parts[i], { throwOnError: true, strict: false, trust: false }); } catch (e) { return `$${parts[i]}$ isn't valid maths: ${(e as Error).message.slice(0, 80)}`; }
  }
  return null;
}

/** Checks a whole lesson from its saved data alone. An empty list means it can be used. */
export function checkLesson(input: unknown): Problem[] {
  const parsed = input && typeof input === "object" && "review" in input ? ReviewS.safeParse(input) : LessonS.safeParse(input);
  if (!parsed.success) return parsed.error.issues.slice(0, 6).map((i) => ({ part: "whole", message: `${i.path.join(".")}: ${i.message}` }));
  const l: AnyLesson = parsed.data, out: Problem[] = [];
  const add = (part: Problem["part"], message: string) => out.push({ part, message });

  // Every answer is worked out again and must match what was saved.
  for (const q of Object.values(l.questions)) {
    const part = partOf(l, `questions.${q.id}`);
    try {
      const again = solveQuestion(q.id, q.spec, l.views).solved;
      if (JSON.stringify(strip(again)) !== JSON.stringify(strip(q.solved))) add(part, `The saved answer to ${q.id} doesn't match the engine`);
    } catch (e) { add(part, `${q.id}: ${(e as Error).message}`); }
  }
  if (isReview(l)) reviewParts(l, add); else lessonParts(l, add);
  if (out.length) return out;

  // Everything on show has to open and run.
  for (const v of Object.values(l.views)) {
    const part = partOf(l, `views.${v.id}`);
    try {
      if (v.kind === "scene") { const bad = sceneProblem(v.scene); if (bad) add(part, `The scene ${v.id} can't be used: ${bad}`); }
      else if (v.kind === "data") { if (!getData(v.dataset)) add(part, `There is no data set "${v.dataset}"`); }
      else if (v.kind === "picture") { if (!getPicture(v.picture)) add(part, `There is no picture "${v.picture}"`); }
      else if (v.kind === "graph") curve(v);
      else if ("template" in v) { const t = templateOf(v), S = si(t, startSettings(v)); t.describe(S); t.track?.(S); }
    } catch (e) { add(part, `${v.id} doesn't open: ${(e as Error).message}`); }
  }
  if (out.length) return out;

  if (!isReview(l)) wholeLesson(l, add);
  const prompts = Object.values(l.questions).map((q) => q.spec.prompt);
  if (new Set(prompts).size !== prompts.length) add("checks", "Two questions have the same wording");

  // A hidden value isn't hidden if another picture shows it.
  for (const v of Object.values(l.views)) if (v.kind === "experiment" && v.hidden) {
    const seen = Object.values(l.views).some((o) => o !== v && "template" in o && o.template === v.template && o.settings[v.hidden!] === v.settings[v.hidden!]);
    if (seen) add("model", `The experiment hides ${v.hidden}, but another interactive shows the same value. Hide a different value`);
  }

  for (const q of Object.values(l.questions)) if (q.solved.hidden) {
    const at = givesAway(q.solved.hidden, Object.entries(textFields(l)).filter(([p]) => /^(open|model)\.|^questions\.[om]/.test(p) && p !== `questions.${q.id}.spec.why`));
    if (at) add("model", `${at} states the hidden value that ${q.id} asks the learner to find. Use a different hidden value, or leave that number out of the text`);
  }

  // Numbers and maths in the prose.
  const known = knownIn(l);
  for (const [path, text] of Object.entries(textFields(l))) {
    const stray = path.endsWith(".spec.prompt") ? [] : strayNumbers(text, known);
    if (stray.length) add(partOf(l, path), `${path} mentions ${stray.join(", ")}, which no calculation gave`);
    const bad = badLatex(text);
    if (bad) add(partOf(l, path), `${path}: ${bad}`);
  }

  // The concept graph.
  for (const k of l.links) if (sameIdea(l.ideas[0], k.from) && k.from === k.to) add("checks", "An idea is linked to itself");
  const loop = findLoop(l.links.filter((k) => k.type === "needs"));
  if (loop) add("checks", `"needs" links go round in a loop: ${loop.join(" → ")}`);
  return out;
}

type Add = (part: Problem["part"], message: string) => void;
/** A review's problems must exist, be different, and each name a lesson the review covers. */
function reviewParts(l: Review, add: Add) {
  const { problems, lessons } = l.review;
  if (new Set(problems.map((x) => x.question)).size !== problems.length) add("whole", "A problem is used twice");
  problems.forEach((x, i) => {
    if (!l.questions[x.question]) add("whole", `Problem ${i + 1}: there is no question "${x.question}"`);
    if (!lessons[x.from]) add("whole", `Problem ${i + 1} names a lesson that isn't in the list`);
  });
  lessons.forEach((x, i) => { if (!problems.some((p) => p.from === i)) add("whole", `No problem covers ${x.title}`); });
}

/** Every part of a lesson must point at something that exists and is the right kind. */
function lessonParts(l: Lesson, add: Add) {
  const need = (part: PartName, id: string | undefined, what: string, ok: (q: Question) => boolean = () => true) => {
    if (id === undefined) return;
    const q = l.questions[id];
    if (!q) add(part, `${what}: there is no question "${id}"`);
    else if (!ok(q)) add(part, `${what}: "${id}" is the wrong type of question (${q.spec.type})`);
  };
  const calc = (q: Question) => q.spec.type === "calculate";
  need("open", l.open.question, "Prediction", isChoice);
  need("model", l.model.contradictionQuestion, "Contradiction", isChoice);
  need("model", l.model.activity, "Activity", (q) => ["set", "sketch", "draw_forces", "rank", "measure", "pattern"].includes(q.spec.type));
  need("model", l.model.experiment, "Experiment", (q) => ["measure", "pattern"].includes(q.spec.type));
  (["worked", "faded", "full", "transfer"] as const).forEach((k) => need("practice", l.practice[k], k, calc));
  need("practice", l.practice.extra, "extra");
  need("practice", l.practice.worked2, "Second worked example", calc);
  for (const id of l.practice.more ?? []) need("practice", id, "More practice");
  for (const id of l.ready.questions) need("open", id, "Quick question", isChoice);
  if (l.ready.view && !l.views[l.ready.view]) add("open", "Get ready has no picture");
  for (const id of [...l.checks.precheck, ...l.checks.exit, ...l.checks.later]) need("checks", id, "Check question", isChoice);
  if (!l.views[l.open.view]) add("open", "The prediction has no interactive");
  for (const k of ["diagram", "graph"] as const) if (!l.views[l.model[k]]) add("model", `There is no ${k}`);
}

/** What makes the eight steps of a lesson hang together. */
function wholeLesson(l: Lesson, add: Add) {
  const predict = l.questions[l.open.question];
  if (!predict.solved.temptingKey) add("open", "The prediction needs a tempting wrong option from the misconception");
  const picks = l.open.students.map((s) => s.picks);
  if (!picks.includes(predict.solved.correct!)) add("open", "One student must pick the right option");
  if (!picks.some((p) => p !== predict.solved.correct && predict.solved.options!.some((o) => o.key === p))) add("open", "One student must pick a wrong option");
  if (!Object.entries(l.questions).some(([id, q]) => id.startsWith("p") && (q.spec.misconception || q.id === l.practice.extra))) add("practice", "No practice question targets the misconception");
  const types = new Set(Object.values(l.questions).map((q) => (isChoice(q) && q.spec.type !== "pattern" ? "choice" : q.spec.type)));
  if (types.size < 3) add("practice", `Only ${types.size} kinds of question are used. At least three are needed`);
  if (new Set([l.practice.worked, l.practice.faded, l.practice.full, l.practice.transfer]).size < 4) add("practice", "The four practice problems must be different");
  const transfer = l.questions[l.practice.transfer];
  if (transfer.spec.type === "calculate" && !transfer.spec.extra_info) add("practice", "The transfer problem needs a piece of irrelevant information");
  // Nothing before the prediction may give the answer away.
  const right = predict.solved.options!.find((o) => o.key === predict.solved.correct)!.text.toLowerCase().replace(/[.!]$/, "");
  if (right.length > 12 && predict.spec.prompt.toLowerCase().includes(right)) add("open", "The question gives the answer away");
  if (right.length > 12 && [l.ready.intro, l.ready.example ?? "", ...l.ready.words.map((b) => b.meaning)].some((t) => t.toLowerCase().includes(right))) add("open", "Get ready gives the prediction's answer away");
  if (!l.upgraded) teachesFirst(l, add);

  for (const e of [l.model.equation, ...(l.model.equations ?? [])] as Equation[]) {
    const eq = checkUnits(e.text, Object.fromEntries(e.symbols.map((x) => [x.symbol, x.unit])));
    if (!eq.ok) add("model", `The equation ${e.text} doesn't balance: ${eq.message}`);
    const bad = badLatex(`$${e.latex}$`);
    if (bad) add("model", bad);
  }
}

/** Lessons made in the old format are let off these: they were made before the rule. */
function teachesFirst(l: Lesson, add: Add) {
  const predict = l.questions[l.open.question], ready = l.ready.view ? l.views[l.ready.view] : undefined, open = l.views[l.open.view];
  if (l.ready.words.length < 2) add("open", "Get ready must explain at least two words");
  if (!l.ready.example) add("open", "Get ready needs an everyday example");
  if (!ready) add("open", "Get ready needs a picture or a simple interactive");
  else if ("template" in ready && "template" in open && ready.template === open.template) add("open", "Get ready uses the same interactive as the prediction, which would show the result. Use a picture or another one");
  if (open.kind === "picture") add("open", "The prediction needs something that can run, not a picture");
  const hard = guessProblem(predict);
  if (hard) add("open", hard);
  if (!l.practice.worked2) add("practice", "There is no second worked example");
  for (const q of untaught(l)) add(partOf(l, `questions.${q.id}`), `${sayUntaught(q.id, q.needs)}. Teach it earlier, or ask without it`);
  const left = screens(l, { route: "full", warmup: [] });
  if (new Set(left.map((s) => s.step)).size < 8 || !left.some((s) => s.kind === "question" && s.role === "practice")) add("whole", "Too many questions had to be left out");
}
/** The prediction is one easy guess: no formula, no calculation, no letters that stand for something. */
export function guessProblem(q: Question): string | null {
  const p = q.spec.prompt;
  if (q.spec.type === "value") return "The prediction asks for a number, and nobody can guess one fairly. Ask which way, which one, or what happens";
  if (lettersIn(p).length || /[^<>]=/.test(p)) return "The prediction uses a formula or a symbol. Ask it in everyday words";
  return /\b(calculate|work out|formula|equation)\b/i.test(p) ? "The prediction asks for a calculation. Ask for a guess" : null;
}

/** The first text that states an experiment's hidden value, which the learner is meant to work out. */
export const givesAway = (h: { value: number; unit: string }, texts: [path: string, text: string][]): string | undefined =>
  texts.find(([, t]) => findQuantities(t).some((f) => !f.unit === !h.unit && sameDim(f.dim, parseUnit(h.unit)!.dim) && Math.abs(f.value - h.value) <= 0.025 * Math.abs(h.value)))?.[0];

/** Same content whatever order the keys were saved in. */
const strip = (v: unknown): unknown => (Array.isArray(v) ? v.map(strip) : v && typeof v === "object" ? Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, strip(x)]) : v);

/** Does any graded calculation rest on a second method? Used in the test report. */
export const crossChecked = (l: Lesson) => Object.values(l.questions).filter((q) => q.spec.type === "calculate" && runChain(q.spec.steps).some((r) => r.fn.check)).length;
