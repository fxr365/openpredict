// Works out every answer with the engine, and marks what the learner does. No AI in here.
import { answerOf, CONST, constText, EngineError, formatIn, formatNumber, formatQuantity, parseQuantity, parseUnit, quantityLatex, runChain, sameDim, working, type Call, type Result, type SlipKind } from "@/lib/physics";
import { evaluate, symbolLatex, toLatex, toText, type Env, type Expr } from "@/lib/physics/expr";
import { canMeasure, isLive, powerLaw, read, si, solveGoal, type Settings } from "@/lib/sims";
import { checkAnswer, checkWork, mistakeText, shownAnswer, type WorkVerdict } from "@/lib/checker/steps";
import { checkArrows, type Arrow, type ArrowIssue } from "@/lib/checker/diagram";
import { checkSketch, type Pt } from "@/lib/checker/graph";
import type { Question, QuestionSpec, Solved, View } from "./schema";
import { dataPower, getData } from "@/data";
import { askedUnits, constantsKnown, findQuantities, lowerFirst, statesValue } from "./text";
import { curve, normalized, startSettings, templateOf } from "./views";

export const CHOICE_TYPES = ["compare", "change", "which_way", "value", "pattern"] as const;
export const isChoice = (q: Question) => (CHOICE_TYPES as readonly string[]).includes(q.spec.type);

const same = (a: number, b: number, tol = 0.01) => a === b || Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b));

const NAMED: [number, string][] = [[1 / 100, "drops to a hundredth"], [1 / 16, "drops to a sixteenth"], [1 / 9, "drops to a ninth"], [1 / 8, "drops to an eighth"], [1 / 4, "drops to a quarter"], [1 / 3, "drops to a third"], [1 / 2, "halves"], [1, "stays the same"], [2, "doubles"]];
export const factorText = (r: number) => {
  const named = NAMED.find(([v]) => same(v, r));
  if (named) return named[1];
  if (r < 0) return `reverses and becomes ${formatNumber(-r, 2)} times the size`;
  return `becomes ${same(r, Math.round(r)) ? Math.round(r) : formatNumber(r, 2)} times as large`;
};
const factorKey = (r: number) => `x${Number(r.toPrecision(3))}`;

/** Wrong factors people really give: the inverse, the root, the square, or no change. */
function factorChoices(r: number, tempting?: number): number[] {
  const out = [r];
  const push = (x: number) => { if (Number.isFinite(x) && x > 0 && !out.some((o) => same(o, x, 0.12)) && out.length < 4) out.push(x); };
  if (tempting !== undefined) push(tempting);
  if (same(r, 1)) [2, 0.5, 4].forEach(push);
  else [Math.sqrt(Math.abs(r)), 1 / Math.abs(r), 1, r * r].forEach(push);
  return out.sort((a, b) => a - b);
}

/** Every input the learner has to be told, unless it is a constant listed beside the problem. */
export function missingGivens(prompt: string, chains: Call[][]): string[] {
  const missing: string[] = [];
  for (const calls of chains) for (const r of runChain(calls)) for (const [k, a] of Object.entries(r.args)) {
    const raw = calls.find((c) => c.fn === r.fn.id && c.args[k] !== undefined && !/^-?\$/.test(String(c.args[k])) && parseQuantity(String(c.args[k]))?.value === a.value);
    if (!raw) continue;
    const dim = parseUnit(r.fn.inputs[k].unit)!.dim;
    if (constantsKnown.some((c) => sameDim(c.dim, dim) && same(c.value, Math.abs(a.value), 0.02))) continue;
    if (a.value === 0 || statesValue(prompt, { value: a.value, dim })) continue;
    if (/^theta/.test(k) && [Math.PI / 2, 0].some((v) => same(v, a.value))) continue;
    missing.push(`${r.fn.inputs[k].label} (${a.text})`);
  }
  return [...new Set(missing)];
}

/** What a calculation starts from and what it is after, for laying out a worked example. */
export function givensFor(q: Question): { know: string[]; want: string } {
  if (q.spec.type !== "calculate") return { know: [], want: "" };
  const rs = runChain(q.spec.steps), steps = q.spec.steps;
  // Anything worked out and not used again is an answer too, such as a size found before its angle.
  const used = new Set(steps.flatMap((s) => Object.values(s.args)).filter((a) => /^-?\$/.test(a)).map((a) => a.replace(/^-?\$/, "")));
  const know = rs.flatMap((r, i) => Object.entries(r.args).filter(([k]) => !/^-?\$/.test(String(steps[i].args[k]))).map(([k, a]) => ({ label: r.fn.inputs[k].label, text: quantityLatex(a.text.replace(/\bu(?=C|m|N|J)/, "μ")) })));
  // One value under two names, such as "entry speed" and "forward velocity", is listed once.
  const once = know.filter((g, i) => know.findIndex((o) => o.text === g.text) === i);
  return { know: once.map((g) => `${g.label}: $${g.text}$`), want: rs.filter((r, i) => i === rs.length - 1 || !used.has(r.id)).map((r) => r.fn.out.label).join(" and the ") };
}

/** Constants the learner needs for a calculation, shown beside it. */
const constantText = (c: { value: number; unit: string }) => quantityLatex(`${constText(c.value)} ${c.unit}`);
export function constantsFor(q: Question): { symbol: string; text: string }[] {
  if (q.spec.type !== "calculate") return [];
  const out = new Map<string, string>();
  for (const r of runChain(q.spec.steps)) {
    for (const c of r.fn.constants) out.set(symbolLatex(c), constantText(CONST[c]));
    for (const [k, a] of Object.entries(r.args)) for (const [name, c] of Object.entries(CONST))
      if (sameDim(c.dim, parseUnit(r.fn.inputs[k].unit)!.dim) && same(c.value, Math.abs(a.value), 0.003) && !["c", "g"].includes(name) && !statesValue(q.spec.prompt, { value: a.value, dim: c.dim }))
        out.set(`\\text{${c.label}}`, constantText(c));
  }
  return [...out].map(([symbol, text]) => ({ symbol, text }));
}

function plantSlip(calls: Call[], pick?: number): { lines: { latex: string; text: string }[]; wrongLine: number; slipNote: string } {
  const results = runChain(calls);
  const lines = (upto: Result[]) => working(upto).flatMap((w) => [{ text: w.symbolic, latex: w.latex }, { text: w.filled, latex: w.filledLatex }, { text: w.result.replace(/−/g, "-"), latex: w.resultLatex }]);
  const last = results.at(-1)!, before = lines(results.slice(0, -1));
  const right = working([last])[0];
  const order = last.fn.slips.map((_, i) => i);
  if (pick !== undefined && pick in last.fn.slips) order.unshift(pick);
  for (const i of order) {
    const s = last.fn.slips[i];
    const values = Object.fromEntries(Object.entries(last.env).map(([k, v]) => [k, v]));
    const wrong = evalWith(s.expr, values);
    if (!Number.isFinite(wrong) || same(wrong, last.value, 0.05)) continue;
    const fill = (n: string) => last.args[n]?.text ?? (n in CONST ? `${constText(CONST[n as "k"].value)} ${CONST[n as "k"].unit}` : undefined);
    const sym = last.fn.symbol, unit = last.fn.out.show ?? last.unit;
    const shown = formatQuantity(wrong, unit);
    const filled = { text: `${sym} = ${toText(s.expr, fill)}`, latex: `${symbolLatex(sym)} = ${toLatex(s.expr, (n) => { const t = fill(n); return t && quantityLatex(t); })}` };
    const atStart = s.kind === "principle";
    const out = [
      ...before,
      atStart ? { text: `${sym} = ${toText(s.expr)}`, latex: `${symbolLatex(sym)} = ${toLatex(s.expr)}` } : { text: right.symbolic, latex: right.latex },
      filled,
      { text: `${sym} = ${shown.replace(/−/g, "-")}`, latex: `${symbolLatex(sym)} = ${quantityLatex(shown)}` },
    ];
    const wrongLine = before.length + (atStart ? 0 : 1);
    // The step checker has to agree about which line goes wrong first.
    if (checkWork(out.map((l) => l.text), results).firstWrong === wrongLine) return { lines: out, wrongLine, slipNote: capital(s.note) + (/[.!?]$/.test(s.note) ? "" : ".") };
  }
  throw new EngineError("No clear mistake can be planted in this calculation. Use another function or another question type");
}
/** Starts a sentence with a capital, unless it opens with a symbol, such as "r should be squared". */
const capital = (t: string) => (/^[b-z]\b/.test(t) ? t : t[0].toUpperCase() + t.slice(1));
const evalWith = (e: Expr, env: Env) => evaluate(e, env, true).value;

/** Works out the answer to a question, or throws a message saying why it can't be used. */
export function solveQuestion(id: string, spec: QuestionSpec, views: Record<string, View>): Question {
  const view = spec.view ? views[spec.view] : undefined;
  if (spec.view && !view) throw new Error(`There is no view "${spec.view}"`);
  return { id, spec, solved: solve(spec, view) };
}

const needView = <K extends View["kind"]>(view: View | undefined, ...kinds: K[]): Extract<View, { kind: K }> => {
  if (!view || !(kinds as string[]).includes(view.kind)) throw new Error(`This question type needs a view made with ${kinds.map((k) => ({ sim: "make_interactive", scene: "build_scene", experiment: "run_experiment", graph: "show_graph", forces: "draw_diagram (forces)", vectors: "draw_diagram (vectors)", still: "draw_diagram (still)", data: "show_real_data", picture: "show_picture" })[k]).join(" or ")}`);
  return view as Extract<View, { kind: K }>;
};

function solve(spec: QuestionSpec, view?: View): Solved {
  const requireGivens = (chains: Call[][]) => {
    const m = missingGivens(spec.prompt, chains);
    if (m.length) throw new Error(`The prompt never tells the learner: ${m.join(", ")}`);
  };
  const pick = (options: { key: string; text: string }[], correct: string, tempting?: string): Solved => {
    if (tempting !== undefined && !options.some((o) => o.key === tempting)) throw new Error(`"tempting" must be one of: ${options.map((o) => o.key).join(", ")}`);
    if (tempting === correct) throw new Error(`The engine says "${correct}" is the right answer, so it can't also be the tempting wrong one. Check the physics of this question`);
    return { options, correct, temptingKey: tempting };
  };
  /** The words and the marking must want the same thing: "in N/kg" can't be marked against a height. */
  const requireUnit = (unit: string) => {
    const asked = askedUnits(spec.prompt);
    if (asked.length && !asked.some((u) => sameUnit(u, unit))) throw new Error(`The prompt asks for an answer in ${asked.join(" or ")}, but this question is marked in ${unit || "no unit"}. Ask for what is marked`);
  };
  switch (spec.type) {
    case "calculate": {
      const results = runChain(spec.steps);
      const last = results.at(-1)!;
      requireGivens([spec.steps]);
      requireUnit(last.unit);
      if (last.value === 0) throw new Error("The answer is zero, so choose other values");
      if (spec.answer_unit && !sameUnit(spec.answer_unit, last.unit)) throw new Error(`answer_unit ${spec.answer_unit} doesn't fit an answer in ${last.unit}`);
      let direction: string | undefined;
      if (spec.direction) {
        const d = answerOf(spec.direction.steps);
        if (!d.fn.out.positive) throw new Error(`${d.fn.id} has no sign that gives a direction. Use a signed function`);
        if (d.value === 0) throw new Error("The direction is zero here");
        direction = d.value > 0 ? spec.direction.positive : spec.direction.negative;
      }
      if (!direction && last.value < 0 && /\b(size|magnitude|how (strong|hard|big|large))\b/i.test(spec.prompt)) throw new Error("The prompt asks for a size, but this function gives a negative value. Use the unsigned function, or add a direction");
      return { answer: shownAnswer(direction ? { ...last, value: Math.abs(last.value) } : last, spec.answer_unit), work: working(results, spec.answer_unit), direction };
    }
    case "compare": {
      const a = answerOf(spec.a), b = answerOf(spec.b);
      if (a.unit !== b.unit) throw new Error(`These can't be compared: one is in ${a.unit || "no unit"} and the other in ${b.unit || "no unit"}`);
      const [x, y] = [Math.abs(a.value), Math.abs(b.value)];
      if (!same(x, y, 1e-6) && same(x, y, 0.03)) throw new Error("The two values are too close to have a clear answer");
      const correct = same(x, y, 1e-6) ? "same" : x > y ? "a_bigger" : "b_bigger";
      return { ...pick([{ key: "a_bigger", text: spec.options.a_bigger }, { key: "same", text: spec.options.same }, { key: "b_bigger", text: spec.options.b_bigger }], correct, spec.tempting), answer: `${shownAnswer(a)} and ${shownAnswer(b)}` };
    }
    case "change": {
      const a = answerOf(spec.before), b = answerOf(spec.after);
      if (a.unit !== b.unit) throw new Error("before and after must work out the same quantity");
      if (a.value === 0) throw new Error("The starting value is zero");
      const r = b.value / a.value;
      const t = spec.tempting === undefined ? undefined : readFactor(spec.tempting);
      if (t === null) throw new Error('For "change", tempting must be a factor such as "2" or "0.5"');
      const list = factorChoices(r, t);
      const name = spec.quantity[0].toUpperCase() + spec.quantity.slice(1);
      return { ...pick(list.map((f) => ({ key: factorKey(f), text: `${name} ${factorText(f)}` })), factorKey(r), t === undefined ? undefined : factorKey(t)), answer: `${shownAnswer(a)} to ${shownAnswer(b)}` };
    }
    case "which_way": {
      const r = answerOf(spec.steps);
      if (!r.fn.out.positive && r.value > 0 && !r.fn.eq.includes("-")) throw new Error(`${r.fn.id} is never negative, so its sign says nothing. Use a signed function`);
      const options = [{ key: "positive", text: spec.options.positive }, ...(spec.options.zero ? [{ key: "zero", text: spec.options.zero }] : []), { key: "negative", text: spec.options.negative }];
      const correct = r.value === 0 ? "zero" : r.value > 0 ? "positive" : "negative";
      if (correct === "zero" && !spec.options.zero) throw new Error("The engine gives zero here, so add a zero option");
      return { ...pick(options, correct, spec.tempting), answer: shownAnswer(r) };
    }
    case "value": {
      const r = answerOf(spec.steps);
      const unit = spec.answer_unit || r.fn.out.show || r.unit;
      if (!sameUnit(unit, r.unit)) throw new Error(`answer_unit ${unit} doesn't fit an answer in ${r.unit}`);
      const wrong = spec.wrong.map((w) => {
        const q = parseQuantity(w);
        if (!q || !(sameDim(q.dim, parseUnit(r.unit)!.dim))) throw new Error(`"${w}" isn't a value in ${r.unit}`);
        if (same(q.value, r.value, 0.18)) throw new Error(`"${w}" is too close to the right answer, ${formatQuantity(r.value, unit)}`);
        return { value: q.value, asked: w };
      });
      const t = spec.tempting === undefined ? undefined : wrong.find((w) => w.asked === spec.tempting || same(w.value, parseQuantity(spec.tempting!)?.value ?? NaN));
      if (spec.tempting !== undefined && !t) throw new Error("tempting must be one of the wrong values");
      const key = (v: number) => `v${Number(v.toPrecision(3))}`;
      const all = [{ value: r.value }, ...wrong].sort((a, b) => a.value - b.value);
      if (new Set(all.map((x) => key(x.value))).size !== all.length) throw new Error("Two of the values are the same");
      return { ...pick(all.map((x) => ({ key: key(x.value), text: formatQuantity(x.value, unit, 2) })), key(r.value), t && key(t.value)), answer: formatQuantity(r.value, unit) };
    }
    case "rank": {
      const rs = spec.items.map((i) => answerOf(i.steps));
      if (new Set(rs.map((r) => r.unit)).size > 1) throw new Error("All the items must work out the same kind of quantity");
      const order = rs.map((r, i) => i).sort((a, b) => rs[a].value - rs[b].value);
      for (let i = 1; i < order.length; i++) if (same(rs[order[i]].value, rs[order[i - 1]].value, 0.05)) throw new Error("Two items are too close to rank");
      if (order.every((o, i) => o === i)) throw new Error("The items are already in order. List them in a different order");
      return { order, answer: order.map((i) => shownAnswer(rs[i])).join(", ") };
    }
    case "set": {
      const v = needView(view, "sim", "scene"), t = templateOf(v), allowed = v.kind === "sim" ? v.controls : Object.keys(t.params);
      const r = t.readouts[spec.readout];
      if (!r) throw new Error(`${t.id} has no readout "${spec.readout}". Readouts: ${Object.keys(t.readouts).join(", ")}`);
      const q = parseQuantity(spec.goal);
      if (!q || (q.value !== 0 && !sameDim(q.dim, parseUnit(r.unit)!.dim))) throw new Error(`goal must be a value in ${r.unit || "plain numbers"}`);
      for (const c of spec.controls) if (!allowed.includes(c)) throw new Error(`"${c}" isn't one of this interactive's controls (${allowed.join(", ")})`);
      if (isLive(r)) throw new Error(`${spec.readout} changes while the motion plays, so it can't be a goal. Use a readout that depends only on the settings`);
      const goal = solveGoal(t, startSettings(v), spec.controls, spec.readout, q.value);
      return { goal, answer: spec.controls.map((c) => `${t.params[c].label}: ${t.params[c].options?.[goal.example[c]] ?? (!t.params[c].unit && Number.isInteger(t.params[c].step) ? goal.example[c] : formatIn(goal.example[c], t.params[c].unit))}`).join(", ") };
    }
    case "measure": {
      const v = needView(view, "experiment"), t = templateOf(v);
      if (!v.hidden) throw new Error("A measure question needs an experiment with a hidden value");
      const p = t.params[v.hidden], s = startSettings(v);
      requireUnit(p.unit);
      if (!v.change.some((c) => canMeasure(t, s, v.hidden!, c, v.measure))) throw new Error(`Changing ${v.change.join(" or ")} and measuring ${v.measure} can't reveal ${v.hidden}`);
      return { hidden: { param: v.hidden, value: si(t, s)[v.hidden], unit: p.unit }, answer: !p.unit && Number.isInteger(p.step) ? String(s[v.hidden]) : formatIn(s[v.hidden], p.unit) };
    }
    case "pattern": {
      const v = needView(view, "experiment", "sim", "data");
      if (v.kind === "data") {
        const d = getData(v.dataset);
        if (!d) throw new Error(`There is no data set "${v.dataset}"`);
        const [x, y] = [spec.change, spec.measure].map((k) => d.columns.find((c) => c.key === k)), n = x && y && dataPower(d, x.key, y.key), power = n ? [-3, -2, -1.5, -1, -0.5, 0.5, 1, 1.5, 2, 3].find((q) => Math.abs(q - n) < 0.04) : undefined;
        if (!x || !y) throw new Error(`change and measure must be columns of ${d.id}: ${d.columns.map((c) => c.key).join(", ")}`);
        if (!power) throw new Error("No single power links those columns, so there is no clear pattern to find");
        return patternChoices(power, x.label, y.label, pick);
      }
      const t = templateOf(v);
      for (const k of [spec.change]) if (!t.params[k]) throw new Error(`${t.id} has no setting "${k}"`);
      if (!t.readouts[spec.measure]) throw new Error(`${t.id} has no readout "${spec.measure}"`);
      const law = powerLaw(t, startSettings(v), spec.change, spec.measure);
      if (!law) throw new Error(`${spec.measure} doesn't follow one power of ${spec.change}, so there is no single pattern to find`);
      return patternChoices(law.power, t.params[spec.change].label, t.readouts[spec.measure].label, pick);
    }
    case "fix": {
      requireGivens([spec.steps]);
      const planted = plantSlip(spec.steps, spec.slip);
      return { ...planted, answer: shownAnswer(answerOf(spec.steps)) };
    }
    case "draw_forces":
      needView(view, "forces");
      return {};
    case "sketch": {
      const c = curve(needView(view, "graph"));
      if (c.points.length < 100) throw new Error("The graph has gaps over this range, so choose another range");
      return {};
    }
    case "explain":
      return {};
  }
}

const PATTERN: Record<string, string> = { "-3": "follows 1/x³", "-2": "follows 1/x²", "-1.5": "follows 1 over x to the power 1.5", "-1": "follows 1/x", "-0.5": "follows 1/√x", "0": "doesn't change", "0.5": "follows √x", "1": "is proportional to x", "1.5": "follows x to the power 1.5", "2": "follows x²", "3": "follows x³" };
function patternChoices(power: number, x: string, y: string, pick: (o: { key: string; text: string }[], correct: string) => Solved): Solved {
  const near = [...new Set([power, ...(power < 0 ? [-1, -2, -3, -0.5] : power === 0 ? [1, -1, 2] : [1, 2, 0.5, 3])])].slice(0, 4).sort((a, b) => a - b);
  return { ...pick(near.map((n) => ({ key: `p${n}`, text: `The ${lowerFirst(y)} ${PATTERN[String(n)].replace(/x\b/, n === 1 ? (/^(the|an?) /i.test(x) ? lowerFirst(x) : `the ${lowerFirst(x)}`) : `(${lowerFirst(x)})`)}` })), `p${power}`), answer: PATTERN[String(power)].replace("follows ", "") };
}
const sameUnit = (a: string, b: string) => { const x = parseUnit(a), y = parseUnit(b); return !!x && !!y && sameDim(x.dim, y.dim); };
const readFactor = (t: string): number | null => {
  const m = t.replace(/^x/i, "").match(/^\s*([\d.]+)(?:\s*\/\s*([\d.]+))?/);
  return m ? Number(m[1]) / Number(m[2] ?? 1) : null;
};

// ---------- Marking ----------
export type Response = {
  choice?: string; lines?: string[]; answer?: string; direction?: string | null; order?: number[]; settings?: Settings; line?: number; arrows?: Arrow[]; points?: Pt[]; text?: string;
};
/** right is null when the answer isn't marked. */
export type Mark = { right: boolean | null; message: string; kind?: SlipKind; mistake?: string; work?: WorkVerdict; issues?: ArrowIssue[]; unread?: boolean };

export function mark(q: Question, r: Response, view?: View): Mark {
  const s = q.solved, spec = q.spec;
  switch (spec.type) {
    case "compare": case "change": case "which_way": case "value": case "pattern": {
      const right = r.choice === s.correct;
      return { right, message: right ? "That's right." : "That isn't what happens.", kind: right ? undefined : "principle", mistake: right ? undefined : `Chose "${s.options!.find((o) => o.key === r.choice)?.text ?? "no answer"}": ${spec.concepts[0]}` };
    }
    case "calculate": {
      const results = runChain(spec.steps), last = results.at(-1)!;
      const work = checkWork(r.lines ?? [], results);
      if (work.firstWrong !== null) {
        const w = work.lines[work.firstWrong];
        return { right: false, work, kind: w.kind, message: `Line ${work.firstWrong + 1}: ${w.message}`, mistake: mistakeText(w.kind!, last) };
      }
      const v = checkAnswer(r.answer ?? "", results, spec.direction ? { given: r.direction ?? null, correct: s.direction! } : undefined);
      if (v.status === "unread") return { right: null, unread: true, work, message: v.message };
      return { right: v.status === "right", work, kind: v.kind, message: v.message, mistake: v.kind && mistakeText(v.kind, last) };
    }
    case "rank": {
      const right = r.order?.join() === s.order!.join();
      if (right) return { right, message: "That's the right order." };
      const i = (r.order ?? []).findIndex((x, n) => x !== s.order![n]);
      return { right: false, kind: "principle", message: `Look again at "${spec.items[r.order?.[i] ?? 0].label}".`, mistake: `Ranked in a different order: ${spec.concepts[0]}` };
    }
    case "set": {
      const v = view as Extract<View, { kind: "sim" }>, t = templateOf(v), g = s.goal!;
      const got = read(t, g.readout, r.settings!), ro = t.readouts[g.readout];
      const right = Math.abs(got - g.value) <= g.tolerance;
      const shown = formatQuantity(Math.abs(got) < 1e-9 * g.tolerance ? 0 : ro.signs ? Math.abs(got) : got, ro.unit) + (ro.signs && Math.abs(got) > g.tolerance ? ` ${got > 0 ? ro.signs[0] : ro.signs[1]}` : "");
      return { right, message: right ? `You got it. ${ro.label}: ${shown}.` : `${ro.label} is ${shown} there, and the goal is ${formatQuantity(g.value, ro.unit)}. Move it and check again.`, kind: right ? undefined : "principle", mistake: right ? undefined : `Missed the target: ${spec.concepts[0]}` };
    }
    case "measure": {
      const h = s.hidden!, a = parseQuantity(r.answer ?? "");
      if (!a) return { right: null, unread: true, message: "I couldn't read that as a number with a unit." };
      const need = parseUnit(h.unit)!;
      if (!sameDim(a.dim, need.dim)) return { right: false, kind: "unit", message: h.unit ? "Add a unit that fits what you're finding." : "This is a plain number, without a unit.", mistake: `Mixed up a unit: ${spec.concepts[0]}` };
      const ratio = Math.abs(a.value / h.value);
      if (Math.sign(a.value) !== Math.sign(h.value) && same(ratio, 1, 0.12)) return { right: false, kind: "sign", message: "The size fits your readings. Now think about the sign.", mistake: `Reversed the sign: ${spec.concepts[0]}` };
      if (same(ratio, 1, 0.12)) return { right: true, message: `That fits. The hidden value was ${s.answer}.` };
      return { right: false, kind: "arithmetic", message: `Your value is too ${ratio > 1 ? "large" : "small"} to fit the readings. Put one reading back into the equation and check.`, mistake: `Slipped in the arithmetic: ${spec.concepts[0]}` };
    }
    case "fix": {
      const right = r.line === s.wrongLine;
      return { right, message: right ? `Yes, that's the first wrong line. ${s.slipNote}` : (r.line ?? 0) < s.wrongLine! ? "That line is fine. Look further down." : "Something went wrong before that line.", kind: right ? undefined : "algebra", mistake: right ? undefined : `Missed the wrong line: ${spec.concepts[0]}` };
    }
    case "draw_forces": {
      const v = view as Extract<View, { kind: "forces" }>;
      const issues = checkArrows(r.arrows ?? [], v.forces, { lengths: true });
      return { right: !issues.length, issues, message: issues[0]?.message ?? "Every force is there, pointing the right way.", kind: issues.length ? "direction" : undefined, mistake: issues[0] && `${{ missing: "Left out a force", extra: "Added a force that isn't there", reversed: "Reversed a force", direction: "Misdirected a force", length: "Drew unequal lengths" }[issues[0].kind]}: ${issues[0].name}` };
    }
    case "sketch": {
      const res = checkSketch(r.points ?? [], normalized(curve(view as Extract<View, { kind: "graph" }>)));
      return { right: res.right, message: res.message, kind: res.right ? undefined : "principle", mistake: res.right ? undefined : `Sketched a different shape: ${spec.concepts[0]}` };
    }
    case "explain":
      return { right: null, message: "Compare yours with this one." };
  }
}

/** The three hints for a calculation: principle, next step, full step. Written questions use their own hint. */
export function hintsFor(q: Question): { title: string; text: string; latex?: string }[] {
  const w = q.solved.work;
  if (w?.length) return [
    { title: "The idea", text: q.spec.hint ?? w[0].idea },
    { title: "The next step", text: w.length > 1 ? w.map((s) => s.idea).join(" Then: ") : "Start from this relationship.", latex: w[0].latex },
    { title: "The full step", text: "Put the values in, all in basic units.", latex: `\\begin{aligned}${w.flatMap((s) => [s.filledLatex, s.resultLatex]).map((l) => l.replace("=", "&=")).join("\\\\[4pt]")}\\end{aligned}` },
  ];
  return q.spec.hint ? [{ title: "The idea", text: q.spec.hint }] : [];
}

/** All the values a question uses or gives, for checking the numbers in prose. */
export function valuesIn(spec: QuestionSpec): { value: number; dim: readonly number[] }[] {
  const chains: Call[][] = spec.type === "compare" ? [spec.a, spec.b] : spec.type === "change" ? [spec.before, spec.after] : spec.type === "rank" ? spec.items.map((i) => i.steps) : "steps" in spec ? [spec.steps] : [];
  return chains.flatMap((c) => runChain(c)).flatMap((r) => [
    { value: r.value, dim: parseUnit(r.unit)!.dim }, ...Object.entries(r.args).map(([k, a]) => ({ value: a.value, dim: parseUnit(r.fn.inputs[k].unit)!.dim })),
    ...slipValues(r),
  ]).concat(findQuantities(spec.prompt).map((f) => ({ value: f.value, dim: f.dim })), spec.type === "value" ? spec.wrong.flatMap((w) => { const q = parseQuantity(w); return q ? [{ value: q.value, dim: q.dim }] : []; }) : []);
}
const slipValues = (r: Result) => r.fn.slips.map((s) => ({ value: evalWith(s.expr, r.env), dim: parseUnit(r.unit)!.dim })).filter((x) => Number.isFinite(x.value));
