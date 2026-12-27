// The rules every engine function follows. The lesson maker can only reach physics through runCall().
import { CONST, type ConstName } from "./constants";
import { evaluate, mapExpr, parseExpr, toLatex, toText, symbolLatex, type Env, type Expr } from "./expr";
import { dimText, formatQuantity, parseQuantity, parseUnit, sameDim, type Quantity } from "./units";

export type Area = "gravity" | "electricity" | "motion" | "energy" | "waves" | "circuits" | "magnetism" | "modern";
export const AREAS: Record<Area, string> = {
  gravity: "Gravity",
  electricity: "Electricity",
  motion: "Motion and forces",
  energy: "Energy and momentum",
  waves: "Waves and light",
  circuits: "Circuits",
  magnetism: "Magnetism",
  modern: "Modern physics",
};

export type Input = { label: string; unit: string; min: number; max: number };
export type SlipKind = "principle" | "sign" | "unit" | "direction" | "algebra" | "arithmetic";
export type Slip = { kind: SlipKind; note: string; expr: Expr };

export type EngineFn = {
  id: string;
  area: Area;
  title: string;
  /** "Fe = k*abs(q1*q2)/r^2" */
  eq: string;
  symbol: string;
  rhs: Expr;
  inputs: Record<string, Input>;
  constants: ConstName[];
  out: { label: string; unit: string; show?: string; positive?: string; negative?: string };
  /** The idea behind the equation, used as the first hint. */
  idea: string;
  slips: Slip[];
  /** A second, independent route to the same answer. */
  check?: (a: Record<string, number>) => number;
  /** Set for relativistic and light topics, where near-light speeds are expected. */
  fast?: boolean;
};

type Spec = {
  title: string;
  eq: string;
  in: Record<string, [label: string, unit: string, min: number, max: number]>;
  use?: ConstName[];
  out: [label: string, unit: string, show?: string];
  signs?: [positive: string, negative: string];
  idea: string;
  slips?: [eq: string, note: string, kind?: SlipKind][];
  check?: (a: Record<string, number>) => number;
  fast?: boolean;
};

/** The slips people make with any equation, read straight off its structure. */
function commonSlips(rhs: Expr): Slip[] {
  const out: Slip[] = [];
  const nodes: Expr[] = [];
  mapExpr(rhs, (e) => (nodes.push(e), null));
  const swap = (from: Expr, to: Expr) => mapExpr(rhs, (e) => (e === from ? to : null));
  for (const n of nodes) {
    if (n.t === "bin" && n.op === "^" && n.b.t === "num" && n.a.t !== "num") {
      const power = n.b.v === 2 ? "squared" : n.b.v === 3 ? "cubed" : `raised to the power ${n.b.text}`;
      out.push({ kind: "algebra", note: `${toText(n.a)} should be ${power}`, expr: swap(n, n.a) });
    }
    if (n.t === "fn" && n.name === "sqrt") out.push({ kind: "algebra", note: "the square root is missing", expr: swap(n, n.a) });
    if (n.t === "fn" && (n.name === "sin" || n.name === "cos"))
      out.push({ kind: "principle", note: `it needs ${n.name}, not ${n.name === "sin" ? "cos" : "sin"}`, expr: swap(n, { ...n, name: n.name === "sin" ? "cos" : "sin" }) });
    if (n.t === "bin" && n.op === "-") out.push({ kind: "sign", note: "a minus has become a plus", expr: swap(n, { ...n, op: "+" }) });
    if (n.t === "bin" && n.op === "+") out.push({ kind: "sign", note: "a plus has become a minus", expr: swap(n, { ...n, op: "-" }) });
    if (n.t === "bin" && n.op === "*" && n.a.t === "num" && n.a.v !== 0) out.push({ kind: "algebra", note: `the factor of ${n.a.text} is missing`, expr: swap(n, n.b) });
    if (n.t === "bin" && n.op === "/" && n.b.t === "num") out.push({ kind: "algebra", note: `the division by ${n.b.text} is missing`, expr: swap(n, n.a) });
    if (n.t === "bin" && n.op === "/" && n.a.t === "num" && n.b.t === "num") out.push({ kind: "algebra", note: `the factor of ${n.a.text}/${n.b.text} is missing`, expr: swap(n, { t: "num", v: 1, text: "1" }) });
  }
  return out;
}

export function defineArea(area: Area, specs: Record<string, Spec>): EngineFn[] {
  return Object.entries(specs).map(([name, s]) => {
    const symbols = [...Object.keys(s.in), ...(s.use ?? [])];
    const [symbol, right] = s.eq.split("=").map((x) => x.trim());
    const rhs = parseExpr(right, { symbols });
    return {
      id: `${area}.${name}`,
      area,
      title: s.title,
      eq: s.eq,
      symbol,
      rhs,
      inputs: Object.fromEntries(Object.entries(s.in).map(([k, [label, unit, min, max]]) => [k, { label, unit, min, max }])),
      constants: s.use ?? [],
      out: { label: s.out[0], unit: s.out[1], show: s.out[2], positive: s.signs?.[0], negative: s.signs?.[1] },
      idea: s.idea,
      slips: [
        ...(s.slips ?? []).map(([eq, note, kind = "principle"]): Slip => ({ kind, note, expr: parseExpr(eq.split("=").pop()!, { symbols }) })),
        ...commonSlips(rhs),
      ],
      check: s.check,
      fast: s.fast,
    };
  });
}

/** One step of a calculation. An argument is a quantity ("2.0 μC") or an earlier result ("$a"). */
export type Call = { id?: string; fn: string; args: Record<string, string>; /** what this step does in this problem, shown in place of the function's own idea */ note?: string };

export class EngineError extends Error {}

export type Result = {
  id: string;
  fn: EngineFn;
  args: Record<string, { value: number; text: string }>;
  value: number;
  unit: string;
  env: Env;
  note?: string;
};

let registry: Map<string, EngineFn> | null = null;
/** Filled in by index.ts, which avoids a circular import. */
export const setRegistry = (fns: EngineFn[]) => { registry = new Map(fns.map((f) => [f.id, f])); };
export const getFn = (id: string) => registry?.get(id);
export const allFns = () => [...(registry?.values() ?? [])];

const isSpeed = (unit: string) => sameDim(parseUnit(unit)!.dim, parseUnit("m/s")!.dim);

export function fnEnv(fn: EngineFn, values: Record<string, number>): Env {
  const env: Env = {};
  for (const c of fn.constants) env[c] = { value: CONST[c].value, dim: CONST[c].dim };
  for (const [k, i] of Object.entries(fn.inputs)) env[k] = { value: values[k], dim: parseUnit(i.unit)!.dim };
  return env;
}

export const evalFn = (fn: EngineFn, values: Record<string, number>) => evaluate(fn.rhs, fnEnv(fn, values), true).value;

function readArg(fn: EngineFn, key: string, text: string, earlier: Record<string, Result>): { value: number; text: string } {
  const spec = fn.inputs[key];
  const need = parseUnit(spec.unit)!.dim;
  let value: number, shown: string;
  // "-$name" turns an earlier size round, for a force or field that points the negative way.
  if (/^-?\$/.test(text)) {
    const prev = earlier[text.replace(/^-?\$/, "")], turned = text[0] === "-";
    if (!prev) throw new EngineError(`${fn.id}: ${key} refers to ${text}, but there is no earlier step with that id`);
    if (!sameDim(parseUnit(prev.unit)!.dim, need)) throw new EngineError(`${fn.id}: ${key} needs ${spec.unit}, but ${text} is in ${prev.unit}`);
    value = turned ? -prev.value : prev.value;
    shown = formatQuantity(value, prev.unit === "rad" ? "deg" : prev.unit, 4);
  } else {
    const q: Quantity | null = parseQuantity(text);
    if (!q) throw new EngineError(`${fn.id}: can't read ${key} = "${text}". Write a number and a unit, such as "2.0 ${spec.unit || "(no unit)"}"`);
    if (!sameDim(q.dim, need)) throw new EngineError(`${fn.id}: ${key} (${spec.label}) needs a unit like ${spec.unit || "none"}, not "${q.unit || "no unit"}"`);
    value = q.value;
    shown = text.trim();
  }
  // 90° written in radians can land a hair past the limit.
  const hair = 1e-9 * Math.max(Math.abs(spec.min), Math.abs(spec.max)), say = spec.unit === "rad" ? "deg" : spec.unit;
  if (value < spec.min - (spec.min ? hair : 0) || value > spec.max + hair)
    throw new EngineError(`${fn.id}: ${key} = ${shown} is outside the allowed range, ${formatQuantity(spec.min, say)} to ${formatQuantity(spec.max, say)}`);
  if (isSpeed(spec.unit) && !fn.fast && Math.abs(value) > 0.1 * CONST.c.value)
    throw new EngineError(`${fn.id}: ${key} = ${shown} is more than a tenth of light speed, so this equation no longer holds`);
  return { value, text: shown };
}

/** Runs one call. Throws EngineError with a message the lesson maker can act on. */
export function runCall(call: Call, earlier: Record<string, Result> = {}): Result {
  const fn = getFn(call.fn);
  if (!fn) throw new EngineError(`Unknown function "${call.fn}". Use only names from the list`);
  const extra = Object.keys(call.args).filter((k) => !fn.inputs[k]);
  if (extra.length) throw new EngineError(`${fn.id} has no input called ${extra.join(", ")}. Inputs: ${Object.keys(fn.inputs).join(", ")}`);
  const missing = Object.keys(fn.inputs).filter((k) => call.args[k] === undefined);
  if (missing.length) throw new EngineError(`${fn.id} is missing ${missing.join(", ")}`);
  const args = Object.fromEntries(Object.keys(fn.inputs).map((k) => [k, readArg(fn, k, String(call.args[k]), earlier)]));
  const values = Object.fromEntries(Object.entries(args).map(([k, a]) => [k, a.value]));
  const value = evalFn(fn, values);
  if (!Number.isFinite(value)) throw new EngineError(`${fn.id}: these inputs have no real answer, so check them`);
  if (isSpeed(fn.out.unit) && !fn.fast && Math.abs(value) > 0.1 * CONST.c.value)
    throw new EngineError(`${fn.id}: the answer is ${formatQuantity(value, fn.out.unit)}, more than a tenth of light speed, so this equation no longer holds. Change the inputs`);
  if (fn.check) {
    const second = fn.check(values);
    // When the terms cancel, the second method may leave a speck too, small beside the terms added up.
    const speck = value === 0 ? 1e-9 * Math.abs(evaluate(mapExpr(fn.rhs, (e) => (e.t === "bin" && e.op === "-" ? { ...e, op: "+" } : null)), fnEnv(fn, Object.fromEntries(Object.entries(values).map(([k, v]) => [k, Math.abs(v)]))), true).value) : 0;
    if (Math.abs(second - value) > Math.max(speck, 0.005 * Math.max(Math.abs(value), Math.abs(second))))
      throw new EngineError(`${fn.id}: the second method gives ${second}, not ${value}`);
  }
  return { id: call.id ?? "answer", note: call.note, fn, args, value, unit: fn.out.unit, env: { ...fnEnv(fn, values), [fn.symbol]: { value, dim: parseUnit(fn.out.unit)!.dim } } };
}

/** Runs calls in order. Later calls can use earlier results by id. The last one is the answer. */
export function runChain(calls: Call[]): Result[] {
  if (!calls.length) throw new EngineError("There are no steps to calculate");
  const done: Record<string, Result> = {};
  return calls.map((c, i) => {
    const r = runCall({ ...c, id: c.id ?? (i === calls.length - 1 ? "answer" : `s${i + 1}`) }, done);
    if (done[r.id]) throw new EngineError(`Two steps are both called "${r.id}"`);
    return (done[r.id] = r);
  });
}
export const answerOf = (calls: Call[]) => runChain(calls).at(-1)!;

export type Step = { idea: string; symbolic: string; filled: string; result: string; latex: string; filledLatex: string; resultLatex: string };

export const quantityLatex = (text: string) => {
  const m = text.replace(/−/g, "-").match(/^\s*([+-]?[\d.]+)(?:e([+-]?\d+)|\s*[×x*]\s*10\^?\(?([⁻⁰-⁹¹²³\-\d]+)\)?)?\s*(.*)$/i);
  if (!m) return `\\text{${text}}`;
  const sup = m[3]?.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]/g, (c) => "⁰¹²³⁴⁵⁶⁷⁸⁹".includes(c) ? String("⁰¹²³⁴⁵⁶⁷⁸⁹".indexOf(c)) : "-");
  const exp = m[2] ?? sup;
  return m[1] + (exp ? ` \\times 10^{${Number(exp)}}` : "") + (m[4] ? unitLatex(m[4]) : "");
};
export const unitLatex = (unit: string) =>
  unit.trim() === "°" || unit.trim() === "deg" ? "^\\circ" : `\\,\\mathrm{${unit.trim().replace(/%/g, "\\%").replace(/[μµ]|\bu(?=[A-Z])/g, "\\mu\\mkern-2mu ").replace(/ohm|Ω|Ω/g, "\\Omega ").replace(/[*·]/g, "{\\cdot}").replace(/²/g, "^2").replace(/³/g, "^3").replace(/\^\(?(-?\d+)\)?/g, "^{$1}").replace(/ /g, "\\,")}}`;

/** The full working for a chain: each step's idea, equation, substitution and result. */
/** 9.0e9 and 6.67e-11, but 9.8. */
export const constText = (v: number) => (v >= 1e4 || v < 1e-2 ? v.toExponential().replace("+", "").replace(/^(\d)e/, "$1.0e") : String(v));
export function working(results: Result[], unit?: string): Step[] {
  return results.map((r, i) => {
    const text = (n: string) => r.args[n]?.text ?? (n in CONST ? `${constText(CONST[n as ConstName].value)} ${CONST[n as ConstName].unit}` : undefined);
    const own = formatQuantity(r.value, r.fn.out.show ?? r.unit), asked = unit && i === results.length - 1 ? formatQuantity(r.value, unit) : own;
    const sym = symbolLatex(r.fn.symbol);
    return {
      idea: r.note ?? r.fn.idea,
      symbolic: r.fn.eq,
      filled: `${r.fn.symbol} = ${toText(r.fn.rhs, text)}`,
      result: `${r.fn.symbol} = ${asked}`,
      latex: `${sym} = ${toLatex(r.fn.rhs)}`,
      filledLatex: `${sym} = ${toLatex(r.fn.rhs, (n) => { const t = text(n); return t && quantityLatex(t); })}`,
      resultLatex: `${sym} = ${[...new Set([own, asked])].map(quantityLatex).join(" = ")}`,
    };
  });
}

/** Does an equation balance? `units` gives each symbol's unit; constants are known. */
export function checkUnits(equation: string, units: Record<string, string>): { ok: boolean; message: string } {
  const env: Env = {};
  for (const [k, c] of Object.entries(CONST)) env[k] = { value: 1.2345, dim: c.dim };
  for (const [k, unit] of Object.entries(units)) {
    const p = parseUnit(unit);
    if (!p) return { ok: false, message: `"${unit}" isn't a unit I know (for ${k})` };
    env[k.replace(/_/g, "")] = { value: 1.2345, dim: p.dim };
  }
  try {
    const sides = equation.split("=").map((s) => evaluate(parseExpr(s, { symbols: Object.keys(env) }), env, true));
    if (sides.length < 2) return { ok: false, message: "An equation needs an equals sign" };
    for (const s of sides) {
      if (s.unknown.length) return { ok: false, message: `No unit was given for ${s.unknown.join(", ")}` };
      if (s.clash) return { ok: false, message: `The units don't balance: ${s.clash}` };
    }
    const [a, b] = sides;
    if (!sides.every((s) => sameDim(s.dim!, a.dim!))) return { ok: false, message: `The left side is in ${dimText(a.dim!)} and the right side is in ${dimText(b.dim!)}` };
    return { ok: true, message: `Both sides are in ${dimText(a.dim!)}` };
  } catch (err) {
    return { ok: false, message: `Couldn't read the equation: ${(err as Error).message}` };
  }
}
