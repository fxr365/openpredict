// The AI's tools for making a lesson. Every call is checked here, and code does all the work.
import { z } from "zod";
import { checkUnits, CONST, formatQuantity, getFn, parseQuantity, parseUnit, runCall, runChain, sameDim, type Call } from "@/lib/physics";
import { DATA, dataPower, getData } from "@/data";
import { getPicture, PICTURES } from "@/data/pictures";
import { defaults, getTemplate, isLive, read, readSettings, sceneTemplate, si, snap, type Template } from "@/lib/sims";
import { PROPS, QUANTITIES, sceneProblem, strengthUnit } from "@/lib/sims/scene";
import { solveQuestion, valuesIn } from "@/lib/lesson/questions";
import { CallS, IdeaS, LinkS, QuestionSpecS, SCENE_LAWS, SCENE_PARTS, type Idea, type Link, type Question, type Scene, type ScenePart, type View } from "@/lib/lesson/schema";
import { curve, graphSlider } from "@/lib/lesson/views";
import { behindTheScenes, cleanWords, strayNumbers, type Known } from "@/lib/lesson/text";
import { checkAnswer } from "@/lib/checker/steps";

/** Everything made so far while writing one part of a lesson. */
export type Bench = {
  prefix: string;
  views: Record<string, View>;
  questions: Record<string, Question>;
  known: Known[];
  calcs: Call[][];
  ideas: Idea[];
  links: Link[];
  /** Ideas already on the learner's graph. */
  existing: Idea[];
  /** The plan's names for its ideas. Questions and bubbles use the same ones. */
  names: string[];
  used: number;
  limit: number;
};
export const newBench = (prefix: string, more: Partial<Bench> = {}): Bench => ({ prefix, views: {}, questions: {}, known: [], calcs: [], ideas: [], links: [], existing: [], names: [], used: 0, limit: 60, ...more });

type Tool = {
  description: string;
  /** What the learner sees while it runs. */
  label: string;
  schema: z.ZodType;
  run: (args: never, b: Bench) => Record<string, unknown>;
};
const tool = <S extends z.ZodType>(description: string, label: string, schema: S, run: (a: z.infer<S>, b: Bench) => Record<string, unknown>): Tool => ({ description, label, schema, run: run as Tool["run"] });

const Amount = z.union([z.string(), z.number()]);
const settings = z.record(z.string(), Amount).describe('Starting settings, such as {"q1": "4 uC", "kind": "electron"}');
const ask = z.string().min(8).max(300).describe("One clear question for the learner to answer with it");
const nextId = (b: Bench, kind: string, of: object) => `${b.prefix}${kind}${Object.keys(of).length + 1}`;
const addView = (b: Bench, make: (id: string) => View): View => { const v = make(nextId(b, "v", b.views)); v.ask = cleanWords(v.ask); return (b.views[v.id] = v); };
const template = (id: string) => { const t = getTemplate(id); if (!t) throw new Error(`There is no interactive called "${id}"`); return t; };
export const knowSettings = (b: Bench, t: Template, s: Record<string, number>) => {
  const S = si(t, s);
  for (const [k, p] of Object.entries(t.params)) if (!p.options) b.known.push({ value: S[k], dim: parseUnit(p.unit)!.dim });
  for (const r of Object.values(t.readouts)) { const v = r.of(S, t.track?.(S).frames.at(-1)); if (Number.isFinite(v)) b.known.push({ value: v, dim: parseUnit(r.unit)!.dim }); }
};
const readoutsNow = (t: Template, s: Record<string, number>) => {
  const S = si(t, s);
  return Object.fromEntries(Object.entries(t.readouts).map(([k, r]) => { const v = r.of(S, t.track?.(S).frames[0]); return [k, `${r.label}: ${Number.isFinite(v) ? formatQuantity(v, r.unit) : "none"}`]; }));
};
const knowCalls = (b: Bench, calls: Call[]) => {
  for (const r of runChain(calls)) {
    b.known.push({ value: r.value, dim: parseUnit(r.unit)!.dim });
    for (const [k, a] of Object.entries(r.args)) b.known.push({ value: a.value, dim: parseUnit(r.fn.inputs[k].unit)!.dim });
  }
};
/** A charge of a few e must be a whole number of them, give or take rounding. Quarks are the exception. */
export function brokenCharge(v: unknown, inArgs = false): string | undefined {
  if (typeof v === "string") {
    const q = inArgs ? parseQuantity(v) : null, n = q && sameDim(q.dim, parseUnit("C")!.dim) ? Math.abs(q.value) / CONST.e.value : 0;
    return n > 0 && n < 10 && (n < 0.9 || Math.abs(n - Math.round(n)) > 0.13) && ![1 / 3, 2 / 3].some((k) => Math.abs(n - k) < 0.01) ? v : undefined;
  }
  if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { const bad = brokenCharge(x, inArgs || k === "args"); if (bad) return bad; }
}
const wholeCharges = (v: unknown) => { const bad = brokenCharge(v); if (bad) throw new Error(`${bad} isn't a whole number of elementary charges (1.60e-19 C), so nothing can carry it`); };
const inList = (what: string, given: string[], allowed: string[]) => { for (const g of given) if (!allowed.includes(g)) throw new Error(`"${g}" isn't one of the ${what}: ${allowed.join(", ") || "none"}`); };

export const TOOLS: Record<string, Tool> = {
  calculate: tool(
    "Run engine functions in order and get the value, unit and working. Use this for every number you mention. Never work out a number yourself.",
    "Working out the numbers",
    z.object({ steps: z.array(CallS).min(1).max(8) }),
    ({ steps }, b) => { wholeCharges({ args: steps.map((s) => s.args) }); knowCalls(b, steps); b.calcs.push(steps); return { results: runChain(steps).map((r) => ({ id: r.id, value: formatQuantity(r.value, r.fn.out.show ?? r.unit, 3), meaning: r.value < 0 ? r.fn.out.negative : r.fn.out.positive, equation: r.fn.eq })) }; },
  ),
  check_units: tool(
    "Check that an equation balances. Write it in plain text, such as F = k*q1*q2/r^2, and give the unit of every symbol. Constants G, k, e, c, h, g, me, mp are known.",
    "Checking the units",
    z.object({ equation: z.string().min(3).max(160), units: z.record(z.string(), z.string()) }),
    ({ equation, units }) => checkUnits(equation, units),
  ),
  make_interactive: tool(
    "Set up a ready-made interactive. Choose from the templates you were given.",
    "Setting up the interactive",
    z.object({ template: z.string(), settings, controls: z.array(z.string()).min(1).max(6).describe("Settings the learner can move. The first two show at the start. At most four sliders"), show: z.array(z.string()).max(5).describe("Which overlays are on at the start"), readouts: z.array(z.string()).min(1).max(3), ask }),
    (a, b) => {
      const t = template(a.template), s = readSettings(t, a.settings);
      inList("settings", a.controls, Object.keys(t.params));
      inList("overlays", a.show, Object.keys(t.shows));
      inList("readouts", a.readouts, Object.keys(t.readouts));
      // Switches and things dragged in the picture don't count as sliders.
      if (a.controls.filter((k) => !t.params[k].options && !t.params[k].drag).length > 4) throw new Error("Give the learner four sliders at most");
      knowSettings(b, t, s);
      const v = addView(b, (id) => ({ kind: "sim", id, template: t.id, settings: s, controls: a.controls, show: a.show, readouts: a.readouts, ask: a.ask }));
      return { view: v.id, readouts_at_start: readoutsNow(t, s) };
    },
  ),
  run_experiment: tool(
    "Set up an experiment: the learner changes one thing, takes readings with realistic spread, and fills a table and a plot. Give `hidden` when they must find an unknown value.",
    "Setting up the experiment",
    z.object({ template: z.string(), settings, change: z.array(z.string()).min(1).max(3).describe("Settings the learner may choose to vary"), measure: z.string().describe("The readout they measure"), hidden: z.string().optional().describe("A setting whose value is kept secret"), spread: z.coerce.number().min(0.005).max(0.1).default(0.03).describe("Typical spread of a reading, as a fraction"), ask }),
    (a, b) => {
      const t = template(a.template), s = readSettings(t, a.settings);
      inList("settings", a.change, Object.keys(t.params).filter((k) => !t.params[k].options));
      inList("readouts", [a.measure], Object.keys(t.readouts));
      if (a.hidden) { inList("settings", [a.hidden], Object.keys(t.params)); if (a.change.includes(a.hidden)) throw new Error("The hidden value can't also be something the learner changes"); }
      if (isLive(t.readouts[a.measure])) throw new Error(`${a.measure} changes while the motion plays, so it can't be a reading. Use one of: ${Object.keys(t.readouts).filter((k) => !isLive(t.readouts[k])).join(", ")}`);
      for (const k of a.change) {
        const p = t.params[k], at = [0.1, 0.4, 0.7, 1].map((f) => read(t, a.measure, { ...s, [k]: snap(p, p.min + f * (p.max - p.min)) })).filter(Number.isFinite), top = Math.max(...at.map(Math.abs));
        if (at.length < 3 || Math.max(...at) - Math.min(...at) < 0.05 * top) throw new Error(`Changing ${k} hardly changes ${a.measure}, so there would be nothing to find out. Let them change something that matters`);
      }
      knowSettings(b, t, s);
      const v = addView(b, (id) => ({ kind: "experiment", id, template: t.id, settings: s, change: a.change, measure: a.measure, hidden: a.hidden, spread: a.spread, ask: a.ask }));
      return { view: v.id, note: a.hidden ? `Ask a "measure" question with this view. The hidden ${a.hidden} is ${s[a.hidden]} ${t.params[a.hidden].unit}` : 'Ask a "pattern" question with this view' };
    },
  ),
  show_graph: tool(
    "Plot an engine function against one of its inputs, with sliders for up to two others. The learner sketches it before seeing the curve.",
    "Drawing the graph",
    z.object({ fn: z.string(), x: z.string().describe("The input along the bottom"), from: z.string(), to: z.string(), args: z.record(z.string(), z.coerce.string()).describe("Every other input, with units"), sliders: z.array(z.string()).max(2).default([]), ask }),
    (a, b) => {
      const fn = getFn(a.fn);
      if (!fn) throw new Error(`Unknown function "${a.fn}"`);
      if (!fn.inputs[a.x]) throw new Error(`${fn.id} has no input "${a.x}". Inputs: ${Object.keys(fn.inputs).join(", ")}`);
      const [from, to] = [a.from, a.to].map((t) => { const q = parseQuantity(t); if (!q || !sameDim(q.dim, parseUnit(fn.inputs[a.x].unit)!.dim)) throw new Error(`"${t}" isn't a value for ${a.x} in ${fn.inputs[a.x].unit}`); return q.value; });
      if (!(to > from)) throw new Error("`to` must be larger than `from`");
      delete a.args[a.x];
      runCall({ fn: a.fn, args: { ...a.args, [a.x]: a.to } });
      runCall({ fn: a.fn, args: { ...a.args, [a.x]: from === 0 ? a.to : a.from } });
      inList("inputs", a.sliders, Object.keys(a.args));
      const v = addView(b, (id) => ({ kind: "graph", id, fn: fn.id, x: a.x, from, to, args: a.args, sliders: a.sliders, ask: a.ask }));
      if (v.kind !== "graph") throw new Error();
      const c = curve(v);
      if (c.points.length < 40) throw new Error("There is no curve over most of this range");
      a.sliders.forEach((s) => graphSlider(v, s));
      const dim = parseUnit(fn.out.unit)!.dim;
      b.known.push(...[0, 80, 160].filter((i) => c.points[i]).map((i) => ({ value: c.points[i].y, dim })), { value: from, dim: parseUnit(fn.inputs[a.x].unit)!.dim }, { value: to, dim: parseUnit(fn.inputs[a.x].unit)!.dim });
      return { view: v.id, starts_at: formatQuantity(c.points[0].y, c.y.unit), ends_at: formatQuantity(c.points.at(-1)!.y, c.y.unit) };
    },
  ),
  build_scene: tool(
    `Build a new interactive from parts, only when no template fits. The engine moves the parts by the laws you list, and nothing else can move them.
Positions are measured from the bottom left. Laws: gravity (9.8 N/kg down), electric (Coulomb forces between the charged parts), springs, regions (uniform fields inside region and plates parts), floor (things stop at the surface part), constant velocity.
Parts: object and charge (x, y, mass, charge, vx, vy, radius, moves), surface (y), spring (x, y is the fixed end; to, k, length), plates and region (x, y is the bottom left corner; w, h, field, strength, angle in degrees from right; a magnetic strength is positive out of the page), probe (x, y), meter (of, quantity), timer, trace (of), graph (of, quantity).
Quantities: ${Object.entries(QUANTITIES).map(([k, q]) => `${k} (on ${q.on.join(" or ")})`).join(", ")}. Sliders can change: ${Object.entries(PROPS).map(([k, p]) => `${k} (${p.on.join(", ")})`).join("; ")}.`,
    "Building the scene",
    z.object({
      width: Amount.describe('Such as "2 m"'), height: Amount, seconds: Amount.describe('How long the motion lasts, such as "3 s"').default("1 s"), laws: z.array(z.enum(SCENE_LAWS)).max(5),
      parts: z.array(z.object({ id: z.string().regex(/^[a-z]\w{0,14}$/i), type: z.enum(SCENE_PARTS), label: z.string().max(40).optional(), ...Object.fromEntries(["x", "y", "w", "h", "angle", "mass", "charge", "vx", "vy", "radius", "k", "length", "strength"].map((k) => [k, Amount.optional()])), moves: z.boolean().optional(), to: z.string().optional(), field: z.enum(["gravity", "electric", "magnetic"]).optional(), of: z.string().optional(), quantity: z.string().optional() })).min(1).max(14),
      sliders: z.array(z.object({ part: z.string(), property: z.string(), label: z.string().min(2).max(40), unit: z.string().max(12), min: z.coerce.number(), max: z.coerce.number(), step: z.coerce.number() })).max(4).default([]),
      ask,
    }),
    (a, b) => {
      const amount = (raw: unknown, unit: string, what: string) => { const q = parseQuantity(String(raw)); if (!q || (q.unit ? !sameDim(q.dim, parseUnit(unit)!.dim) : q.value !== 0)) throw new Error(`${what} needs a value in ${unit}, not "${raw}"`); return q.value; };
      const units: Record<string, string> = { x: "m", y: "m", w: "m", h: "m", radius: "m", length: "m", mass: "kg", charge: "C", vx: "m/s", vy: "m/s", k: "N/m" };
      const parts = a.parts.map((p) => {
        const out: Record<string, unknown> = { ...p };
        for (const [k, u] of Object.entries(units)) if (out[k] !== undefined) out[k] = amount(out[k], u, `${k} of ${p.id}`);
        if (out.angle !== undefined) out.angle = Number(String(out.angle).replace(/\s*(deg|°).*$/, ""));
        if (out.strength !== undefined) out.strength = amount(out.strength, strengthUnit(p as never), `strength of ${p.id}`);
        return out as ScenePart;
      });
      const scene: Scene = { width: amount(a.width, "m", "width"), height: amount(a.height, "m", "height"), seconds: amount(a.seconds, "s", "seconds"), laws: a.laws, parts, sliders: a.sliders };
      if (!(scene.width > 0 && scene.height > 0 && scene.seconds > 0) || scene.width / scene.height > 6 || scene.height / scene.width > 3) throw new Error("width, height and seconds must be above zero, and the picture can't be very long and thin");
      const bad = sceneProblem(scene);
      if (bad) throw new Error(bad);
      if (!scene.sliders.length && !scene.parts.some((p) => p.moves)) throw new Error("Nothing here moves or can be changed. Add a slider or use draw_diagram");
      const t = sceneTemplate(scene), s = defaults(t);
      knowSettings(b, t, s);
      const v = addView(b, (id) => ({ kind: "scene", id, scene, ask: a.ask }));
      return { view: v.id, controls: Object.keys(t.params), readouts_at_start: readoutsNow(t, s), what_happens: t.describe(si(t, s)) };
    },
  ),
  show_real_data: tool(
    `Show a real data set as a table and a plot, with its source. Never write data yourself. Sets: ${DATA.map((d) => `${d.id} (${d.use}; columns ${d.columns.map((c) => `${c.key} = ${c.label}`).join(", ")})`).join("; ")}.`,
    "Loading real measurements",
    z.object({ dataset: z.string(), x: z.string().describe("Column along the bottom"), y: z.string().describe("Column up the side"), ask }),
    (a, b) => {
      const d = getData(a.dataset);
      if (!d) throw new Error(`There is no data set "${a.dataset}". Sets: ${DATA.map((x) => x.id).join(", ")}`);
      inList("columns", [a.x, a.y], d.columns.map((c) => c.key));
      if (a.x === a.y) throw new Error("x and y must be different columns");
      for (const c of d.columns) { const u = parseUnit(c.unit)!; b.known.push(...d.rows.map((r) => ({ value: r.values[c.key] * u.scale, dim: u.dim }))); }
      const v = addView(b, (id) => ({ kind: "data", id, dataset: d.id, x: a.x, y: a.y, ask: a.ask })), n = dataPower(d, a.x, a.y);
      return { view: v.id, rows: d.rows.map((r) => `${r.name}: ${r.values[a.x]}, ${r.values[a.y]}`), pattern: n ? `y follows x to the power ${n.toFixed(2)}` : "no single power fits", next: 'Ask a "pattern" question with this view, using the column keys as change and measure' };
    },
  ),
  show_picture: tool(
    "Show a real photo or drawing from the site's collection, with its credit. Choose from the pictures you were given. Say only what the picture's own description says.",
    "Choosing a picture",
    z.object({ picture: z.string(), ask: ask.describe("A caption of one or two sentences: what it shows and what to notice") }),
    (a, b) => {
      const p = getPicture(a.picture);
      if (!p) throw new Error(`There is no picture "${a.picture}". Pictures: ${PICTURES.map((x) => x.id).join(", ")}`);
      const stray = strayNumbers(a.ask, b.known);
      if (stray.length) throw new Error(`The caption mentions ${stray.join(", ")}, which no calculation gave. Leave the number out`);
      return { view: addView(b, (id) => ({ kind: "picture", id, picture: p.id, ask: a.ask })).id, shows: p.alt };
    },
  ),
  draw_diagram: tool(
    'Draw a still diagram from data. kind "forces": every force on one object, with sizes from calculate. kind "vectors": two to four vectors to combine. kind "still": a labelled picture of one of the templates.',
    "Drawing the diagram",
    z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("forces"), object: z.string().min(2).max(60), shape: z.enum(["dot", "block", "drop"]).default("dot"), forces: z.array(z.object({ name: z.string().min(2).max(50), angle: z.coerce.number().describe("Degrees anticlockwise from right: up is 90"), size: z.coerce.string().describe('With a unit, such as "0.60 N"') })).min(1).max(6), distractors: z.array(z.string().max(50)).max(3).default([]).describe("Forces people wrongly add, such as \"force of motion\""), ask }),
      z.object({ kind: z.literal("vectors"), vectors: z.array(z.object({ name: z.string().min(1).max(50), angle: z.coerce.number(), size: z.coerce.string() })).min(2).max(4), ask }),
      z.object({ kind: z.literal("still"), template: z.string(), settings, show: z.array(z.string()).max(5), ask }),
    ]),
    (a, b) => {
      if (a.kind === "still") {
        const t = template(a.template), s = readSettings(t, a.settings);
        inList("overlays", a.show, Object.keys(t.shows));
        knowSettings(b, t, s);
        return { view: addView(b, (id) => ({ kind: "still", id, template: t.id, settings: s, show: a.show, ask: a.ask })).id };
      }
      const list = a.kind === "forces" ? a.forces : a.vectors;
      const arrows = list.map((f) => {
        const q = parseQuantity(f.size);
        if (!q || !(Math.abs(q.value) > 0)) throw new Error(`"${f.size}" isn't a size with a unit for ${f.name}`);
        if (a.kind === "forces" && !sameDim(q.dim, parseUnit("N")!.dim)) throw new Error(`${f.name} needs a size in newtons`);
        if (q.unit && !b.known.some((k) => sameDim(k.dim, q.dim) && Math.abs(Math.abs(k.value) - Math.abs(q.value)) <= 0.02 * Math.abs(q.value))) throw new Error(`${f.size} for ${f.name} didn't come from a calculation. Use calculate first, then copy its value`);
        return { name: f.name, angle: ((f.angle % 360) + 360) % 360, size: Math.abs(q.value), label: cleanWords(f.size) };
      });
      if (new Set(list.map((f) => f.name)).size !== list.length) throw new Error("Each arrow needs its own name");
      // Something held still has forces that add to zero. If they don't, one is missing or the caption is wrong.
      if (a.kind === "forces" && /\b(held (still|in place|at rest|up)|balanced|in equilibrium|hover(s|ing)?|steady (speed|velocity)|constant velocity)\b/i.test(`${a.object} ${a.ask}`)) {
        const sum = (f: (x: number) => number) => arrows.reduce((n, x) => n + x.size * f((x.angle * Math.PI) / 180), 0);
        if (Math.hypot(sum(Math.cos), sum(Math.sin)) > 0.05 * Math.max(...arrows.map((x) => x.size))) throw new Error("The caption says the object is held still or balanced, but these forces don't add to zero. Add the force that holds it, or describe the moment it is let go");
      }
      const unit = parseQuantity(list[0].size)!.unit;
      const v = addView(b, (id) => (a.kind === "forces" ? { kind: "forces", id, object: a.object, shape: a.shape, forces: arrows, distractors: a.distractors.filter((d) => !list.some((f) => f.name === d)), ask: a.ask } : { kind: "vectors", id, vectors: arrows, unit, ask: a.ask }));
      return { view: v.id };
    },
  ),
  ask_question: tool(
    "Add a question. The engine works out the answer and decides which choice is right, so you never say what the answer is. If the engine disagrees with your physics, it tells you.",
    "Writing a question",
    QuestionSpecS,
    (spec, b) => {
      wholeCharges(spec);
      if (b.names.length) {
        const known = spec.concepts.map((c) => b.names.find((n) => sameName(n, c)) ?? b.existing.find((i) => sameIdea(i, c))?.name).filter((c) => c !== undefined);
        if (!known.length) throw new Error(`concepts must be one to three of these names: ${b.names.join(", ")}`);
        spec.concepts = [...new Set(known)];
      }
      spec.prompt = cleanWords(spec.prompt);
      spec.why = cleanWords(spec.why);
      if (spec.hint) spec.hint = cleanWords(spec.hint);
      if ("options" in spec) for (const [k, v] of Object.entries(spec.options)) if (v) (spec.options as Record<string, string>)[k] = cleanWords(v);
      const notes = "steps" in spec ? spec.steps.filter((x) => x.note) : [];
      for (const x of notes) x.note = cleanWords(x.note!);
      const talk = [spec.prompt, spec.why, spec.hint ?? "", ...notes.map((x) => x.note!)].map(behindTheScenes).find(Boolean);
      if (talk) throw new Error(`Learners read this text, so don't mention "${talk}"`);
      const id = nextId(b, "q", b.questions);
      const q = solveQuestion(id, spec, b.views);
      b.known.push(...valuesIn(spec));
      if (q.solved.hidden) b.known.push({ value: q.solved.hidden.value, dim: parseUnit(q.solved.hidden.unit)!.dim });
      if (spec.type === "calculate" && !spec.direction && /\b(which way|what direction|its direction|and direction|in which direction)\b/i.test(spec.prompt)) throw new Error("The prompt asks for a direction, so add `direction` with a signed function, or ask only for the size");
      const stray = [...strayNumbers(spec.why, b.known), ...(spec.hint ? strayNumbers(spec.hint, b.known) : []), ...notes.flatMap((x) => strayNumbers(x.note!, b.known))];
      if (stray.length) throw new Error(`The text mentions ${stray.join(", ")}, which no calculation gave. Use calculate, or leave the number out`);
      b.questions[id] = q;
      const s = q.solved;
      return { question: id, engine_answer: s.answer, right_option: s.options?.find((o) => o.key === s.correct)?.text, options: s.options, right_order: s.order?.map((i) => (spec.type === "rank" ? spec.items[i].label : i)), direction: s.direction, steps_shown: s.work?.map((w, i) => `${i}: ${w.symbolic}`), planted: s.slipNote };
    },
  ),
  check_answer: tool(
    "Mark a sample answer to one of your calculate questions, to see what the learner would be told.",
    "Testing the question",
    z.object({ question: z.string(), answer: z.string() }),
    ({ question, answer }, b) => {
      const q = b.questions[question];
      if (!q || q.spec.type !== "calculate") throw new Error("That isn't one of your calculate questions");
      const v = checkAnswer(answer, runChain(q.spec.steps));
      return { status: v.status, kind: v.kind, message: v.message };
    },
  ),
  update_graph: tool(
    "Suggest three to eight ideas for the learner's concept graph and the links between them. Name each idea with a noun phrase of one to four words, such as 'Orbital speed', never a sentence. Put each idea in the area of physics it belongs to, which may not be this lesson's area: gravity stays in gravity even in a lesson on charge. Reuse the exact names of ideas already on the graph. `from needs to` means `from` depends on `to`.",
    "Connecting the ideas",
    z.object({ ideas: z.array(IdeaS).min(1).max(8), links: z.array(LinkS).min(1).max(14) }),
    ({ ideas, links }, b) => {
      const all = [...b.existing, ...ideas];
      const known = (n: string) => all.some((i) => sameIdea(i, n));
      for (const l of links) {
        if (!known(l.from) || !known(l.to)) throw new Error(`The link from "${l.from}" to "${l.to}" uses an idea that isn't in the list or on the graph`);
        if (sameName(l.from, l.to)) throw new Error(`"${l.from}" is linked to itself`);
      }
      const left = b.names.filter((n) => !known(n));
      if (left.length) throw new Error(`The questions use ideas that are missing here, by these exact names: ${left.join(", ")}`);
      const long = ideas.find((i) => i.name.trim().length > 32);
      if (long) throw new Error(`"${long.name}" is too long for a bubble. Use a noun phrase of one to four words, and the same name in the links`);
      const loop = findLoop(links.filter((l) => l.type === "needs"));
      if (loop) throw new Error(`These "needs" links go round in a loop: ${loop.join(" → ")}`);
      b.ideas = ideas.map((i) => ({ ...i, name: i.name.trim(), sentence: cleanWords(i.sentence) }));
      b.links = links.map((l) => ({ ...l, sentence: cleanWords(l.sentence) }));
      return { ideas: ideas.length, links: links.length };
    },
  ),
};

const simplify = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\b(the|a|an|of|law|principle)\b/g, " ").replace(/s\b/g, "").replace(/\s+/g, " ").trim();
export const sameName = (a: string, b: string) => a.toLowerCase().trim() === b.toLowerCase().trim() || (simplify(a) !== "" && simplify(a) === simplify(b));
export const sameIdea = (i: Idea, name: string) => sameName(i.name, name) || i.aka.some((x) => sameName(x, name));

/** Returns a loop of names if the links go in a circle. */
export function findLoop(links: { from: string; to: string }[]): string[] | null {
  const next = new Map<string, string[]>();
  for (const l of links) next.set(simplify(l.from), [...(next.get(simplify(l.from)) ?? []), simplify(l.to)]);
  const state = new Map<string, 1 | 2>();
  const path: string[] = [];
  const visit = (n: string): string[] | null => {
    if (state.get(n) === 2) return null;
    if (state.get(n) === 1) return [...path.slice(path.indexOf(n)), n];
    state.set(n, 1);
    path.push(n);
    for (const m of next.get(n) ?? []) { const l = visit(m); if (l) return l; }
    path.pop();
    state.set(n, 2);
    return null;
  };
  for (const n of next.keys()) { const l = visit(n); if (l) return l; }
  return null;
}

/** Runs one tool call from the model. Never throws: problems go back to the model as text. */
export function runTool(name: string, rawArgs: unknown, b: Bench, allowed: string[] = Object.keys(TOOLS)): { ok: boolean; result: Record<string, unknown> } {
  const t = Object.hasOwn(TOOLS, name) && allowed.includes(name) ? TOOLS[name] : undefined;
  if (!t) return { ok: false, result: { error: `There is no tool called "${name}"` } };
  if (++b.used > b.limit) return { ok: false, result: { error: "The tool limit has been reached. Finish with what you have" } };
  let args = rawArgs;
  if (typeof args === "string") { try { args = JSON.parse(args || "{}"); } catch { return { ok: false, result: { error: "The arguments weren't valid JSON" } }; } }
  const p = t.schema.safeParse(args);
  if (!p.success) return { ok: false, result: { error: p.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ") } };
  try {
    return { ok: true, result: t.run(p.data as never, b) };
  } catch (e) {
    return { ok: false, result: { error: (e as Error).message } };
  }
}

export const toolSpecs = (names: string[]) => names.map((name) => ({ type: "function" as const, function: { name, description: TOOLS[name].description, parameters: z.toJSONSchema(TOOLS[name].schema, { io: "input", unrepresentable: "any", target: "draft-7" }) } }));


