// Checks a learner's work line by line against engine results. Never marks a line it can't read.
import { evalFn, formatQuantity, normalize, parseQuantity, parseUnit, sameDim, type Result, type SlipKind } from "@/lib/physics";
import { evaluate, parseExpr, type Env, type Evaluated, type Expr, type ParseOptions } from "@/lib/physics/expr";
import { dimText } from "@/lib/physics/units";

export type Verdict = { status: "right" | "wrong" | "unread" | "noted"; kind?: SlipKind; message: string };
export type LineVerdict = Verdict & { line: string };

const TOL = 0.02;
const close = (a: number, b: number, tol = TOL) => a === b || Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b));

/** Rounding to two or more figures is always fine, so "1.0" matches 1.04. */
function closeAsTyped(typed: number, text: string, truth: number): boolean {
  if (close(typed, truth)) return true;
  const digits = (normalize(text).match(/\d+\.?\d*|\.\d+/)?.[0] ?? "").replace(".", "").replace(/^0+/, "").length;
  return digits >= 2 && Number(truth.toPrecision(digits)) === Number(typed.toPrecision(digits));
}

const VARIANTS: ParseOptions[] = [
  { units: true, unitStar: false, tight: false }, { units: true, unitStar: true, tight: false }, { units: false, tight: false },
  { units: true, unitStar: false, tight: true }, { units: true, unitStar: true, tight: true }, { units: false, tight: true },
];

type Side = { expr: Expr; ev: Evaluated; text: string };
type Reading = { sides: Side[]; env: Env };

/** Every value the problem knows about, with a plain letter also standing for a subscripted one (F for Fe). */
function environments(results: Result[]): Env[] {
  const withShort = (env: Env, r: Result) => {
    const short = r.fn.symbol[0];
    return short in env || r.fn.symbol.length === 1 ? env : { ...env, [short]: env[r.fn.symbol] };
  };
  const each = results.map((r) => withShort(r.env, r));
  return results.length > 1 ? [...each, Object.assign({}, ...each)] : each;
}

const readLine = (line: string) => normalize(line).replace(/\b(sin|cos|tan)\s*\^\s*\(?\s*-\s*1\s*\)?/gi, "a$1").replace(/≈|≅|~/g, "=").replace(/^\s*(?:so|then|therefore|thus|∴|and|let|=>|⇒)\b[\s,:]*/i, "").replace(/[,.;]\s*$/, "").trim();

const hasLetters = (e: Expr): boolean => e.t === "sym" ? e.name !== "pi" : e.t === "unit" || (e.t === "bin" ? hasLetters(e.a) || hasLetters(e.b) : e.t !== "num" && hasLetters(e.a));
const degrees = (e: Expr): Expr => ({ t: "bin", op: "*", a: e, b: { t: "num", v: Math.PI / 180, text: "pi/180" } });
/** People write sin(35) and mean 35°. This reads a bare number inside sin, cos or tan as degrees. */
function bareDegrees(e: Expr): Expr {
  if (e.t === "bin") return { ...e, a: bareDegrees(e.a), b: bareDegrees(e.b) };
  if (e.t === "neg") return { ...e, a: bareDegrees(e.a) };
  if (e.t !== "fn") return e;
  return /^(sin|cos|tan)$/.test(e.name) && !hasLetters(e.a) ? { ...e, a: degrees(e.a) } : { ...e, a: bareDegrees(e.a) };
}

/** With no letters and no units on a side, the unit was left out, not absent. */
const read = (e: Expr, env: Env): Evaluated => { const ev = evaluate(e, env); return hasLetters(e) ? ev : { ...ev, dim: null }; };

function readings(line: string, envs: Env[], angles: Set<string> = new Set()): Reading[] {
  const parts = readLine(line).split("=").map((s) => s.trim()).filter(Boolean);
  const out: Reading[] = [];
  for (const env of envs)
    for (const opt of VARIANTS) {
      try {
        const sides = parts.map((text) => {
          const expr = parseExpr(text, { ...opt, symbols: Object.keys(env) });
          return { expr, ev: read(expr, env), text };
        });
        // Degrees first: when neither reading fits, the message should be about the likelier one.
        if (/sin|cos|tan/.test(line) || angles.size) {
          const angle = sides.some((s) => (s.expr.t === "sym" && angles.has(s.expr.name)) || (s.expr.t === "fn" && /^a/.test(s.expr.name) && s.expr.name !== "abs"));
          out.push({ env, sides: sides.map((s) => { const expr = angle && !hasLetters(s.expr) && isBareNumber(s) ? degrees(s.expr) : bareDegrees(s.expr); return { ...s, ev: { ...read(expr, env), numbers: s.ev.numbers } }; }) });
        }
        out.push({ sides, env });
      } catch { /* another reading may work */ }
    }
  return out;
}

const agree = (a: Side, b: Side) =>
  (closeAsTyped(b.ev.value, b.text, a.ev.value) || closeAsTyped(a.ev.value, a.text, b.ev.value)) && (!a.ev.dim || !b.ev.dim || sameDim(a.ev.dim, b.ev.dim));

const isBareNumber = (s: Side) => s.expr.t === "num" || (s.expr.t === "neg" && s.expr.a.t === "num") || /^[-+]?[\d.]+(\s*\*\s*10\s*\^\s*\(?-?\d+\)?|e-?\d+)?$/i.test(s.text);
const hasUnit = (e: Expr): boolean => e.t === "unit" || (e.t === "bin" && (hasUnit(e.a) || hasUnit(e.b))) || ((e.t === "neg" || e.t === "fn") && hasUnit(e.a));

/** Compares a wrong value with every slip people commonly make for this calculation. */
export function nameSlip(value: number, r: Result): { kind: SlipKind; note: string } | null {
  const values = Object.fromEntries(Object.entries(r.args).map(([k, a]) => [k, a.value]));
  if (value !== 0 && close(value, -r.value)) return { kind: "sign", note: "The size is right, but the sign is reversed." };
  for (const s of r.fn.slips) {
    const wrong = evaluate(s.expr, { ...r.env }, true).value;
    if (Number.isFinite(wrong) && !close(wrong, r.value) && close(value, wrong)) return { kind: s.kind, note: sentence(s.note) };
  }
  for (const [k, a] of Object.entries(r.args)) {
    const q = parseQuantity(a.text);
    if (!q || q.scale === 1) continue;
    const wrong = evalFn(r.fn, { ...values, [k]: q.raw });
    if (Number.isFinite(wrong) && !close(wrong, r.value) && close(value, wrong)) return { kind: "unit", note: `Change ${k} from ${q.unit} to ${r.fn.inputs[k].unit} before using it.` };
  }
  const allRaw = Object.fromEntries(Object.entries(r.args).map(([k, a]) => [k, parseQuantity(a.text)?.raw ?? a.value]));
  if (close(value, evalFn(r.fn, allRaw)) && !close(value, r.value)) return { kind: "unit", note: "Change every value to its basic unit (m, kg, s, C) before using it." };
  const power = Math.log10(Math.abs(value / r.value));
  if (Number.isFinite(power) && Math.abs(power) > 0.5 && Math.abs(power - Math.round(power)) < 0.01)
    return { kind: Math.abs(Math.round(power)) % 3 === 0 ? "unit" : "arithmetic", note: `The digits are right, but the answer is out by a factor of 10^${Math.abs(Math.round(power))}. Check the powers of ten and the prefixes.` };
  return null;
}
const sentence = (s: string) => s[0].toUpperCase() + s.slice(1) + (/[.!?]$/.test(s) ? "" : ".");

function checkLine(line: string, results: Result[], envs: Env[], symbolicOk: boolean): Verdict & { symbolic?: boolean } {
  const angles = new Set(results.flatMap((r) => [...(r.unit === "rad" ? [r.fn.symbol, r.fn.symbol[0]] : []), ...Object.entries(r.fn.inputs).filter(([, i]) => i.unit === "rad" || i.unit === "deg").map(([k]) => k)]));
  const all = readings(line, envs, angles);
  if (!all.length) {
    let why = "";
    try { readLine(line).split("=").filter((s) => s.trim()).forEach((s) => parseExpr(s, { units: true, symbols: Object.keys(envs[0]) })); } catch (e) { why = ` (${(e as Error).message})`; }
    return { status: "unread", message: `I couldn't read this line${why}, so it isn't marked.` };
  }
  const symbolic = (r: Reading) => r.sides.length > 1 && r.sides.every((s) => s.ev.numbers === 0 && !hasUnit(s.expr)) && r.sides.some((s) => s.ev.symbols > 1);
  const known = all.filter((r) => r.sides.every((s) => !s.ev.unknown.length && Number.isFinite(s.ev.value)));

  // Any sensible reading that holds true is enough.
  for (const r of known) {
    if (r.sides.length > 1 && r.sides.every((s) => !s.ev.clash) && r.sides.slice(1).every((s, i) => agree(r.sides[i], s))) {
      const last = r.sides.at(-1)!;
      const needsUnit = isBareNumber(last) && r.sides[0].ev.dim && !sameDim(r.sides[0].ev.dim, [0, 0, 0, 0, 0, 0]);
      return { status: "right", symbolic: symbolic(r), message: needsUnit ? "Right. Add the unit." : "Right." };
    }
    if (r.sides.length === 1 && results.some((x) => agree({ expr: r.sides[0].expr, text: "", ev: { ...r.sides[0].ev, value: x.value, dim: x.env[x.fn.symbol].dim } }, r.sides[0])))
      return { status: "right", message: "Right." };
  }

  // The learner's own symbol on the left: check its value if we can, otherwise leave it unmarked.
  if (!known.length) {
    for (const r of all) {
      const [first, ...rest] = r.sides;
      if (first.expr.t !== "sym" || !rest.length || rest.some((s) => s.ev.unknown.length || !Number.isFinite(s.ev.value))) continue;
      const match = results.find((x) => rest.every((s) => closeAsTyped(s.ev.value, s.text, x.value) && (!s.ev.dim || sameDim(s.ev.dim, x.env[x.fn.symbol].dim))));
      if (match) return { status: "right", message: "Right." };
      if (rest.length > 1 && !rest.slice(1).every((s, i) => agree(rest[i], s))) return { status: "wrong", kind: "arithmetic", message: "The two sides of this line don't work out to the same value." };
    }
    const names = all.map((r) => [...new Set(r.sides.flatMap((s) => s.ev.unknown))]).sort((a, b) => a.length - b.length)[0].slice(0, 2);
    return { status: "noted", message: names.length ? `${names.join(" and ")} ${names.length > 1 ? "aren't" : "isn't"} in this problem, so I can't mark this line.` : "I can't mark this line." };
  }

  // Nothing agreed. Pick the most sensible reading and say what went wrong.
  const best = [...known].sort((a, b) => cost(a) - cost(b))[0];
  if (best.sides.length === 1) return { status: "noted", message: "I can't tell what this line works out, so it isn't marked. Try starting it with the quantity, such as F = …" };
  const bad = best.sides.findIndex((s, i) => i > 0 && !agree(best.sides[i - 1], s));
  const i = bad < 0 ? 1 : bad;
  const prev = best.sides[i - 1], side = best.sides[i];
  const isSymbolic = symbolic(best);
  const lhs = best.sides[0].expr;
  const owner = lhs.t === "sym" ? [...results].reverse().find((r) => r.fn.symbol === lhs.name || r.fn.symbol[0] === lhs.name) : undefined;

  if (side.ev.clash || prev.ev.clash) return { status: "wrong", kind: isSymbolic ? "principle" : "unit", message: `The units don't work: ${side.ev.clash ?? prev.ev.clash}.` };
  const slip = owner && nameSlip(side.ev.value, owner);
  if (i > 1 && side.ev.symbols === 0) {
    const ratio = Math.log10(Math.abs(side.ev.value / prev.ev.value));
    if (close(side.ev.value, -prev.ev.value)) return { status: "wrong", kind: "sign", message: "The set-up is right, but the sign changed when you worked it out." };
    if (slip && slip.kind !== "arithmetic") return { status: "wrong", kind: slip.kind, message: `The set-up is right, but the last part doesn't match it. ${slip.note}` };
    if (Math.abs(ratio - Math.round(ratio)) < 0.01) return { status: "wrong", kind: "arithmetic", message: "The set-up is right, but a power of ten went missing when you worked it out." };
    return { status: "wrong", kind: "arithmetic", message: "The set-up is right. Work out the numbers again." };
  }
  if (prev.ev.dim && side.ev.dim && !sameDim(prev.ev.dim, side.ev.dim)) {
    if (slip && slip.kind !== "arithmetic") return { status: "wrong", kind: slip.kind, message: slip.note };
    return { status: "wrong", kind: isSymbolic ? (symbolicOk ? "algebra" : "principle") : "unit", message: `The left side is in ${dimText(prev.ev.dim)}, but the right side is in ${dimText(side.ev.dim)}.` };
  }
  if (slip) return { status: "wrong", kind: slip.kind, message: slip.note };
  if (isBareNumber(side) && prev.ev.dim && lhs.t === "sym" && !owner) return { status: "wrong", kind: "unit", message: `${side.text} doesn't match ${lhs.name} in basic units. Write the unit too.` };
  if (isSymbolic) return symbolicOk
    ? { status: "wrong", kind: "algebra", message: "The step before was right, but something moved to the wrong place when you rearranged it." }
    : { status: "wrong", kind: "principle", message: "This relationship doesn't fit the situation." };
  if (side.ev.symbols === 0 && !isBareNumber(side)) return { status: "wrong", kind: symbolicOk ? "arithmetic" : "principle", message: symbolicOk ? "The equation was right, but the numbers put into it don't match the problem." : "The numbers here don't combine in the way this situation needs." };
  return { status: "wrong", kind: "arithmetic", message: "This value doesn't follow from the lines before it." };
}

/** Prefer readings whose units make sense and whose sides nearly match. */
const cost = (r: Reading) => (r.sides.some((s) => s.ev.clash) ? 100 : 0) + (r.sides.slice(1).some((s, i) => s.ev.dim && r.sides[i].ev.dim && !sameDim(s.ev.dim, r.sides[i].ev.dim!)) ? 10 : 0) + r.sides.slice(1).filter((s, i) => !agree(r.sides[i], s)).length;

export type WorkVerdict = { lines: LineVerdict[]; firstWrong: number | null };

/** Marks each line, stopping at the first wrong one, because later lines may follow from it. */
export function checkWork(lines: string[], results: Result[]): WorkVerdict {
  const envs = environments(results);
  const out: LineVerdict[] = [];
  let symbolicOk = false;
  for (const [i, line] of lines.entries()) {
    if (!line.trim()) { out.push({ line, status: "noted", message: "" }); continue; }
    const { symbolic, ...v } = checkLine(line, results, envs, symbolicOk);
    if (v.status === "right" && symbolic) symbolicOk = true;
    out.push({ line, ...v });
    if (v.status === "wrong") return { lines: out, firstWrong: i };
  }
  return { lines: out, firstWrong: null };
}

export type AnswerVerdict = Verdict & { parts?: { size: boolean; unit: boolean; sign: boolean; direction?: boolean } };

/** Marks a final answer: size, unit, sign and direction separately. */
export function checkAnswer(text: string, results: Result[], direction?: { given: string | null; correct: string }): AnswerVerdict {
  const r = results.at(-1)!;
  const q = parseQuantity(text);
  const need = parseUnit(r.unit)!.dim;
  const unitless = sameDim(need, [0, 0, 0, 0, 0, 0]);
  const isAngle = r.unit === "rad";
  if (!q) return { status: "unread", message: "I couldn't read that as a number with a unit. Try something like 4.5e-3 N or 4.5×10^-3 N." };
  const unit = sameDim(q.dim, need) && !(isAngle && !q.unit);
  if (!unit && !q.unit) return { status: "wrong", kind: "unit", message: isAngle ? "Add ° or rad to the angle." : `Add a unit. This is ${r.fn.out.label}.`, parts: { size: false, unit: false, sign: true } };
  if (!unit) return { status: "wrong", kind: "unit", message: `${q.unit || "That"} doesn't measure ${r.fn.out.label}. Think about which unit does.`, parts: { size: false, unit: false, sign: true } };
  const typed = q.value / q.scale, truth = r.value / q.scale;
  const size = closeAsTyped(Math.abs(typed), text, Math.abs(truth));
  // With a separate direction, the number is a size: +0.5 left and −0.5 left say the same thing.
  const signed = !direction && (!!r.fn.out.positive || r.value < 0);
  const sign = !signed || r.value === 0 || Math.sign(q.value) === Math.sign(r.value);
  const dirOk = direction ? direction.given === direction.correct : undefined;
  const parts = { size, unit: true, sign, direction: dirOk };
  if (size && sign && dirOk !== false) return { status: "right", message: unitless || !signed || q.value >= 0 ? "Right." : `Right. The minus sign means ${r.fn.out.negative ?? "it is below the zero level"}.`, parts };
  if (!size) {
    const slip = nameSlip(q.value, r);
    return { status: "wrong", kind: slip?.kind ?? "arithmetic", message: slip?.note ?? (Math.abs(typed) > Math.abs(truth) ? "That's too large. Check each value you put in." : "That's too small. Check each value you put in."), parts };
  }
  if (!sign) return { status: "wrong", kind: "sign", message: "The size is right, but the sign is reversed.", parts };
  return { status: "wrong", kind: "direction", message: direction!.given ? "The size is right, but the direction isn't." : "The size is right. Now choose a direction.", parts };
}

/** "wrong sign in: electric force between two point charges" — about the situation, never the person. */
export const mistakeText = (kind: SlipKind, r: Result) =>
  `${{ principle: "Used a different relationship", sign: "Reversed the sign", unit: "Mixed up a unit", direction: "Reversed the direction", algebra: "Slipped while rearranging", arithmetic: "Slipped in the arithmetic" }[kind]}: ${r.fn.title[0].toLowerCase()}${r.fn.title.slice(1)}`;

export const shownAnswer = (r: Result, unit?: string) => formatQuantity(r.value, unit || r.fn.out.show || r.unit);
