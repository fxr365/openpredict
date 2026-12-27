// A small maths parser shared by the engine, the unit checker and the step checker.
import { mulDim, NONE, normalize, powDim, sameDim, unitAtom, type Dim } from "./units";

export type Expr =
  | { t: "num"; v: number; text: string }
  | { t: "unit"; scale: number; dim: Dim; text: string }
  | { t: "sym"; name: string }
  | { t: "neg"; a: Expr }
  | { t: "bin"; op: "+" | "-" | "*" | "/" | "^"; a: Expr; b: Expr }
  | { t: "fn"; name: string; a: Expr };

const FUNCS = ["sqrt", "asin", "acos", "atan", "sin", "cos", "tan", "abs", "ln", "log", "exp"];
const FN_ALIAS: Record<string, string> = { arcsin: "asin", arccos: "acos", arctan: "atan" };
const GREEK: Record<string, string> = { "θ": "theta", "λ": "lambda", "φ": "phi", "Φ": "Phi", "ρ": "rho", "ε": "eps", "γ": "gamma", "ω": "omega", "α": "alpha", "β": "beta", "τ": "tau", "σ": "sigma" };

export type ParseOptions = {
  /** Symbols the text may use, so "kq1q2" splits into k, q1 and q2. */
  symbols?: Iterable<string>;
  /** Read letters after a number as a unit when they are one. */
  units?: boolean;
  /** Let "·" continue a compound unit, as in "N·m". */
  unitStar?: boolean;
  /** Bind "2m" tighter than division, so 1/2m means 1/(2m). */
  tight?: boolean;
};

type Tok = { k: "num" | "id" | "op"; s: string; spaced: boolean };

function tokenize(text: string): Tok[] {
  let s = normalize(text);
  // θ2 is one name, as v2 is, but λf is two.
  s = s.replace(/([A-Za-zμ])?([θλφΦρεγωαβτσ])(?=([\d_])?)/g, (_, before, c, next) => `${before ? `${before} ` : ""}${GREEK[c]}${next ? "" : " "}`).replace(/Δ\s*/g, "d")
    // sin35 and μcosθ run together when typed, but asin and arcsin are names.
    .replace(/([A-Za-z0-9μ]+?)?((?:arc)?(?:sin|cos|tan)|sqrt)(?=[\s\d(^|]|$)/gi, (m, before, f) => (!before || /^(a|arc)$/i.test(before) ? m : `${before} ${f}`))
    .replace(/\b(a?(?:sin|cos|tan)|sqrt)(?=\d)/gi, "$1 ");
  const out: Tok[] = [];
  const re = /(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?|([A-Za-zμµΩΩ°%][A-Za-z0-9_'μµΩ]*)|(\*\*|[-+*/^()|[\]{}])|(\s+)|(.)/g;
  let spaced = false;
  for (const m of s.matchAll(re)) {
    if (m[5]) { spaced = true; continue; }
    if (m[6]) throw new Error(`can't read "${m[6]}"`);
    if (m[1]) out.push({ k: "num", s: m[1] + (m[2] ?? ""), spaced });
    else if (m[3]) out.push({ k: "id", s: m[3], spaced });
    else out.push({ k: "op", s: m[4] === "**" ? "^" : m[4].replace("{", "(").replace("}", ")"), spaced });
    spaced = false;
  }
  return out;
}

const cleanSym = (s: string) => s.replace(/_/g, "").replace(/^[μµ]$/, "mu").replace(/^[μµ](?=\d|[ksr]$)/, "mu");

/** Splits "GMm" into known symbols. Returns null when it can't. */
function split(word: string, symbols: Set<string>): string[] | null {
  if (symbols.has(word)) return [word];
  for (let n = word.length - 1; n > 0; n--) {
    if (!symbols.has(word.slice(0, n))) continue;
    const rest = split(word.slice(n), symbols);
    if (rest) return [word.slice(0, n), ...rest];
  }
  return null;
}

export function parseExpr(text: string, opt: ParseOptions = {}): Expr {
  const toks = tokenize(text);
  const symbols = new Set(opt.symbols ?? []);
  symbols.add("pi");
  let i = 0;
  const peek = (s: string) => toks[i]?.k === "op" && toks[i].s === s;
  const eat = (s: string) => (peek(s) ? (i++, true) : false);

  const sum = (): Expr => {
    let a = product();
    while (peek("+") || peek("-")) {
      const op = toks[i++].s as "+" | "-";
      a = { t: "bin", op, a, b: product() };
    }
    return a;
  };
  const startsFactor = (stop: number) => {
    const t = toks[i];
    if (!t) return false;
    if (t.k !== "op") return true;
    return t.s === "(" || (t.s === "|" && stop === 0);
  };
  let bars = 0;
  const product = (): Expr => {
    let a = juxt();
    for (;;) {
      if (peek("*") || peek("/")) {
        const op = toks[i++].s as "*" | "/";
        a = { t: "bin", op, a, b: juxt() };
      } else if (!opt.tight && startsFactor(bars)) a = { t: "bin", op: "*", a, b: unary() };
      else return a;
    }
  };
  const juxt = (): Expr => {
    let a = unary();
    while (opt.tight && startsFactor(bars)) a = { t: "bin", op: "*", a, b: unary() };
    return a;
  };
  const unary = (): Expr => {
    if (eat("-")) return { t: "neg", a: unary() };
    if (eat("+")) return unary();
    return power();
  };
  const power = (): Expr => {
    const a = primary();
    if (!eat("^")) return a;
    const b = unary();
    // "q1q2^2" squares only the last factor, as it does on paper.
    if (a.t === "bin" && a.op === "*" && (a as { word?: boolean }).word) return { t: "bin", op: "*", a: a.a, b: { t: "bin", op: "^", a: a.b, b } };
    return { t: "bin", op: "^", a, b };
  };
  const unitExpr = (first: Tok): Expr | null => {
    const atom = unitAtom(first.s);
    if (!atom) return null;
    let scale = 1, dim: Dim = NONE, text = "", sign = 1, tok = first;
    for (;;) {
      const a = unitAtom(tok.s)!;
      let n = 1;
      const save = i;
      if (eat("^")) {
        const par = eat("("), neg = eat("-");
        if (toks[i]?.k === "num") n = Number(toks[i++].s) * (neg ? -1 : 1);
        else { i = save; }
        if (par && !eat(")")) i = save;
      }
      scale *= a.scale ** (n * sign);
      dim = mulDim(dim, powDim(a.dim, n * sign));
      text += (text ? (sign < 0 ? "/" : "*") : "") + tok.s + (n === 1 ? "" : `^${n}`);
      const next = toks[i];
      const after = toks[i + 1];
      const isUnit = (t?: Tok) => t?.k === "id" && !!unitAtom(t.s);
      if (next?.k === "op" && next.s === "/" && isUnit(after)) { sign = -1; tok = after; i += 2; }
      else if (next?.k === "op" && next.s === "*" && isUnit(after) && opt.unitStar) { sign = 1; tok = after; i += 2; }
      else if (isUnit(next) && next!.spaced) { sign = 1; tok = next!; i += 1; }
      else return { t: "unit", scale, dim, text };
    }
  };
  const primary = (): Expr => {
    const t = toks[i++];
    if (!t) throw new Error("the line stops early");
    if (t.k === "num") {
      let num: Expr = { t: "num", v: Number(t.s), text: t.s };
      // Keep "2.0*10^-6 C" together so the unit binds to the whole number.
      if (opt.units && peek("*") && toks[i + 1]?.s === "10" && toks[i + 2]?.s === "^") {
        const save = i;
        i += 3;
        const par = eat("("), neg = eat("-") || (eat("+"), false);
        if (toks[i]?.k === "num") {
          const n = Number(toks[i++].s) * (neg ? -1 : 1);
          if (!par || eat(")")) num = { t: "num", v: Number(`${Number(t.s)}e${n}`), text: `${t.s}e${n}` };
          else i = save;
        } else i = save;
      }
      if (opt.units && toks[i]?.k === "id") {
        const save = i;
        const un = unitExpr(toks[i++]);
        if (un) return { t: "bin", op: "*", a: num, b: un };
        i = save;
      }
      if (opt.units && peek("[")) return withBracketUnit(num);
      return num;
    }
    if (t.k === "op") {
      if (t.s === "(") {
        const e = sum();
        if (!eat(")")) throw new Error("a bracket isn't closed");
        if (opt.units && toks[i]?.k === "id" && !symbols.has(cleanSym(toks[i].s))) {
          const save = i;
          const un = unitExpr(toks[i++]);
          if (un) return { t: "bin", op: "*", a: e, b: un };
          i = save;
        }
        return e;
      }
      if (t.s === "|") {
        bars++;
        const e = sum();
        bars--;
        if (!eat("|")) throw new Error("a | isn't closed");
        return { t: "fn", name: "abs", a: e };
      }
      throw new Error(`"${t.s}" is in an unexpected place`);
    }
    const fnName = FN_ALIAS[t.s] ?? t.s;
    if (FUNCS.includes(fnName)) {
      let inv = false;
      if (peek("^") && toks[i + 1]?.s === "(" && toks[i + 2]?.s === "-" && toks[i + 3]?.s === "1") { i += 5; inv = true; }
      let a = peek("(") ? primary() : unary();
      // sin 2θ means sin(2θ), but sin 30 g doesn't mean sin(30g).
      if (a.t === "num" && Number.isInteger(a.v) && a.v < 10 && toks[i]?.k === "id" && /^(theta|phi|alpha|beta|gamma)\d?$/.test(toks[i].s)) a = { t: "bin", op: "*", a, b: primary() };
      return { t: "fn", name: inv ? "a" + fnName : fnName, a };
    }
    const name = cleanSym(t.s);
    const parts = split(name, symbols);
    if (!parts || parts.length === 1) return { t: "sym", name };
    return parts.map((n): Expr => ({ t: "sym", name: n })).reduce((a, b) => ({ t: "bin", op: "*", a, b, word: true }) as Expr);
  };
  const withBracketUnit = (num: Expr): Expr => {
    i++;
    const t = toks[i++];
    const un = t?.k === "id" ? unitExpr(t) : null;
    if (!un || !eat("]")) throw new Error("can't read the unit in brackets");
    return { t: "bin", op: "*", a: num, b: un };
  };

  if (!toks.length) throw new Error("nothing here");
  const e = sum();
  if (i < toks.length) throw new Error(`can't read "${toks[i].s}"`);
  return e;
}

export type Env = Record<string, { value: number; dim: Dim }>;
/** dim is null when bare numbers make it impossible to tell. */
export type Evaluated = { value: number; dim: Dim | null; unknown: string[]; clash: string | null; symbols: number; numbers: number };

export function evaluate(e: Expr, env: Env, strict = false): Evaluated {
  const unknown = new Set<string>();
  let clash: string | null = null;
  let symbols = 0, numbers = 0;
  const go = (n: Expr): { v: number; d: Dim | null } => {
    switch (n.t) {
      case "num": {
        const plain = strict || (Number.isInteger(n.v) && Math.abs(n.v) <= 10 && !/[.e]/i.test(n.text));
        if (!plain) numbers++;
        return { v: n.v, d: plain ? NONE : null };
      }
      case "unit":
        return { v: n.scale, d: n.dim };
      case "sym": {
        if (n.name === "pi") return { v: Math.PI, d: NONE };
        const x = Object.hasOwn(env, n.name) ? env[n.name] : undefined;
        if (!x) { unknown.add(n.name); return { v: NaN, d: null }; }
        symbols++;
        return { v: x.value, d: x.dim };
      }
      case "neg": {
        const a = go(n.a);
        return { v: -a.v, d: a.d };
      }
      case "fn": {
        const a = go(n.a);
        if (n.name === "sqrt") return { v: Math.sqrt(a.v), d: a.d && powDim(a.d, 0.5) };
        if (n.name === "abs") return { v: Math.abs(a.v), d: a.d };
        if (a.d && !sameDim(a.d, NONE)) clash ??= `${n.name}() needs a plain number or an angle`;
        const f = { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, ln: Math.log, log: Math.log10, exp: Math.exp }[n.name]!;
        const v = f(a.v);
        return { v: /^(sin|cos|tan)$/.test(n.name) && Math.abs(v) < 1e-12 && Math.abs(a.v) > 1e-9 ? 0 : v, d: NONE };
      }
      case "bin": {
        const a = go(n.a), b = go(n.b);
        // A number written with a unit takes that unit.
        if (n.b.t === "unit") return { v: a.v * b.v, d: b.d };
        if (n.op === "+" || n.op === "-") {
          if (a.d && b.d && !sameDim(a.d, b.d)) clash ??= "it adds quantities with different units";
          // Terms that cancel leave a speck of rounding error. It is judged against the terms themselves, never a fixed size: an electron's real force is about 1e-16 N.
          const v = n.op === "+" ? a.v + b.v : a.v - b.v;
          return { v: Math.abs(v) < 1e-12 * Math.max(Math.abs(a.v), Math.abs(b.v)) ? 0 : v, d: a.d ?? b.d };
        }
        if (n.op === "^") {
          if (b.d && !sameDim(b.d, NONE)) clash ??= "a power has a unit";
          return { v: a.v ** b.v, d: a.d && (sameDim(a.d, NONE) ? NONE : powDim(a.d, b.v)) };
        }
        const div = n.op === "/";
        return { v: div ? a.v / b.v : a.v * b.v, d: a.d && b.d && mulDim(a.d, div ? powDim(b.d, -1) : b.d) };
      }
    }
  };
  const r = go(e);
  return { value: r.v, dim: r.d, unknown: [...unknown], clash, symbols, numbers };
}

const GREEK_NAMES = new Set([...Object.values(GREEK), "mu", "eps", "eta"]);
/** "q1" → q_1, "Fnet" → F_{\text{net}}, "dV" → \Delta V, "theta1" → \theta_1. */
export function symbolLatex(name: string): string {
  if (name === "pi") return "\\pi";
  if (name === "eps0") return "\\varepsilon_0";
  const delta = /^d(?=[A-Za-z])/.test(name) && name.length > 1 ? "\\Delta " : "";
  const s = delta ? name.slice(1) : name;
  const g = [...GREEK_NAMES].sort((a, b) => b.length - a.length).find((x) => s.startsWith(x));
  const head = g ?? s[0];
  const rest = s.slice(head.length);
  const headTex = g ? "\\" + (g === "eps" ? "varepsilon" : g) : head;
  return delta + headTex + (rest ? (rest.length === 1 || /^\d+$/.test(rest) ? `_{${rest}}` : `_{\\text{${rest}}}`) : "");
}

const PREC = { "+": 1, "-": 1, "*": 2, "/": 2, "^": 4 } as const;
const isNum = (e: Expr): boolean => e.t === "num" || (e.t === "bin" && e.op === "^" && e.a.t === "num");

/** LaTeX for an expression. `fill` swaps symbols for values, to show a substitution. */
export function toLatex(e: Expr, fill?: (name: string) => string | undefined): string {
  const go = (n: Expr, ctx: number): string => {
    const wrap = (s: string, p: number) => (p < ctx ? `\\left(${s}\\right)` : s);
    switch (n.t) {
      case "num": return n.text.replace(/e([+-]?\d+)$/i, (_, x) => `\\times 10^{${Number(x)}}`);
      case "unit": return `\\,\\text{${n.text}}`;
      case "sym": {
        const f = fill?.(n.name);
        return f === undefined ? symbolLatex(n.name) : /[\\\s-]/.test(f) ? `\\left(${f}\\right)` : f;
      }
      case "neg": return wrap("-" + go(n.a, 2), 1);
      case "fn":
        if (n.name === "sqrt") return `\\sqrt{${go(n.a, 0)}}`;
        if (n.name === "abs") return `\\left|${go(n.a, 0)}\\right|`;
        const a = go(n.a, 0);
        return `\\${n.name.replace(/^a(?=sin|cos|tan)/, "arc")}${n.a.t === "sym" && a.startsWith("\\left(") ? a : `\\left(${a}\\right)`}`;
      case "bin": {
        if (n.op === "/") return `\\frac{${go(n.a, 0)}}{${go(n.b, 0)}}`;
        if (n.op === "^") {
          const base = go(n.a, 5);
          return `${n.a.t === "fn" || n.a.t === "bin" || n.a.t === "neg" ? (base.startsWith("\\left(") ? base : `\\left(${go(n.a, 0)}\\right)`) : base}^{${go(n.b, 0)}}`;
        }
        if (n.op === "*") {
          const a = go(n.a, 2), b = go(n.b, 2);
          return wrap(`${a}${isNum(n.b) || (isNum(n.a) && b.startsWith("\\frac{\\left")) || (n.b.t === "bin" && n.b.op === "*" && isNum(n.b.a)) ? " \\times " : fill ? " \\allowbreak " : " "}${b}`, 2);
        }
        return wrap(`${go(n.a, 1)} ${n.op} ${go(n.b, n.op === "-" ? PREC["*"] : 1)}`, 1);
      }
    }
  };
  return go(e, 0);
}

/** Back to typed text, as used in the learner's own lines of work. */
export function toText(e: Expr, fill?: (name: string) => string | undefined): string {
  const go = (n: Expr, ctx: number): string => {
    const wrap = (s: string, p: number) => (p < ctx ? `(${s})` : s);
    switch (n.t) {
      case "num": return n.text;
      case "unit": return n.text;
      case "sym": { const f = fill?.(n.name); return f === undefined ? n.name : `(${f})`; }
      case "neg": return wrap("-" + go(n.a, 3), 1);
      case "fn": return `${n.name}(${go(n.a, 0)})`;
      case "bin": {
        const p = PREC[n.op];
        return wrap(`${go(n.a, n.op === "^" ? 5 : p)}${n.op === "^" ? "^" : ` ${n.op} `}${go(n.b, n.op === "^" ? 5 : n.op === "/" || n.op === "-" ? p + 1 : p)}`, p);
      }
    }
  };
  return go(e, 0);
}

export function mapExpr(e: Expr, f: (e: Expr) => Expr | null): Expr {
  const r = f(e);
  if (r) return r;
  if (e.t === "neg" || e.t === "fn") return { ...e, a: mapExpr(e.a, f) };
  if (e.t === "bin") return { ...e, a: mapExpr(e.a, f), b: mapExpr(e.b, f) };
  return e;
}
