// Units and quantities. SI inside, always; anything else is converted at the edge.

/** Exponents of m, kg, s, A, K, mol. */
export type Dim = readonly number[];
export const NONE: Dim = [0, 0, 0, 0, 0, 0];

const D = (m = 0, kg = 0, s = 0, A = 0, K = 0, mol = 0): Dim => [m, kg, s, A, K, mol];
export const mulDim = (a: Dim, b: Dim): Dim => a.map((x, i) => x + b[i]);
export const powDim = (a: Dim, n: number): Dim => a.map((x) => x * n);
export const sameDim = (a: Dim, b: Dim) => a.every((x, i) => Math.abs(x - b[i]) < 1e-6);

type UnitDef = { scale: number; dim: Dim; prefix?: boolean };
const u = (scale: number, dim: Dim, prefix = false): UnitDef => ({ scale, dim, prefix });

const UNITS: Record<string, UnitDef> = {
  m: u(1, D(1), true),
  g: u(1e-3, D(0, 1), true),
  s: u(1, D(0, 0, 1), true),
  A: u(1, D(0, 0, 0, 1), true),
  K: u(1, D(0, 0, 0, 0, 1), true),
  mol: u(1, D(0, 0, 0, 0, 0, 1), true),
  N: u(1, D(1, 1, -2), true),
  J: u(1, D(2, 1, -2), true),
  W: u(1, D(2, 1, -3), true),
  Pa: u(1, D(-1, 1, -2), true),
  C: u(1, D(0, 0, 1, 1), true),
  V: u(1, D(2, 1, -3, -1), true),
  ohm: u(1, D(2, 1, -3, -2), true),
  F: u(1, D(-2, -1, 4, 2), true),
  T: u(1, D(0, 1, -2, -1), true),
  Wb: u(1, D(2, 1, -2, -1), true),
  H: u(1, D(2, 1, -2, -2), true),
  Hz: u(1, D(0, 0, -1), true),
  Bq: u(1, D(0, 0, -1), true),
  eV: u(1.6e-19, D(2, 1, -2), true),
  L: u(1e-3, D(3), true),
  e: u(1.6e-19, D(0, 0, 1, 1)),
  u: u(1.66e-27, D(0, 1)),
  t: u(1000, D(0, 1)),
  min: u(60, D(0, 0, 1)),
  h: u(3600, D(0, 0, 1)),
  hr: u(3600, D(0, 0, 1)),
  d: u(86400, D(0, 0, 1)),
  day: u(86400, D(0, 0, 1)),
  days: u(86400, D(0, 0, 1)),
  y: u(3.156e7, D(0, 0, 1)),
  yr: u(3.156e7, D(0, 0, 1)),
  year: u(3.156e7, D(0, 0, 1)),
  years: u(3.156e7, D(0, 0, 1)),
  AU: u(1.496e11, D(1)),
  ly: u(9.46e15, D(1)),
  dioptre: u(1, D(-1)),
  rad: u(1, NONE),
  deg: u(Math.PI / 180, NONE),
  degrees: u(Math.PI / 180, NONE),
  "°": u(Math.PI / 180, NONE),
  "%": u(0.01, NONE),
};
const ALIASES: Record<string, string> = {
  "\u03a9": "ohm", "\u2126": "ohm", Ohm: "ohm", ohms: "ohm", coulomb: "C", coulombs: "C", newton: "N", newtons: "N",
  joule: "J", joules: "J", volt: "V", volts: "V", metre: "m", metres: "m", meter: "m", meters: "m",
  second: "s", seconds: "s", sec: "s", hour: "h", hours: "h", minute: "min", minutes: "min", mins: "min",
  tesla: "T", watt: "W", watts: "W", hertz: "Hz", amp: "A", amps: "A", ampere: "A", degree: "deg", kilograms: "kg",
  kilogram: "kg", electronvolt: "eV", D: "dioptre",
};
const PREFIX: Record<string, number> = {
  P: 1e15, T: 1e12, G: 1e9, M: 1e6, k: 1e3, d: 1e-1, c: 1e-2, m: 1e-3, u: 1e-6, "μ": 1e-6, "µ": 1e-6, n: 1e-9, p: 1e-12, f: 1e-15, a: 1e-18,
};

/** One unit symbol, with an optional prefix: "km", "μC", "N". */
export function unitAtom(name: string): { scale: number; dim: Dim } | null {
  const key = ALIASES[name] ?? name;
  if (Object.hasOwn(UNITS, key)) return UNITS[key];
  const p = PREFIX[name[0]];
  if (p === undefined) return null;
  const restName = name.slice(1);
  const rest = ALIASES[restName] ?? restName;
  return Object.hasOwn(UNITS, rest) && UNITS[rest].prefix ? { scale: p * UNITS[rest].scale, dim: UNITS[rest].dim } : null;
}

const SUP: Record<string, string> = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁻": "-", "⁺": "" };
const SUB = "₀₁₂₃₄₅₆₇₈₉";

/** Turns what people type or paste into plain ASCII maths. */
export function normalize(text: string): string {
  return text
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g, (m) => "^" + (m.length > 1 ? `(${[...m].map((c) => SUP[c]).join("")})` : SUP[m]))
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (c) => String(SUB.indexOf(c)))
    .replace(/[×·⋅∙•]/g, "*")
    .replace(/÷/g, "/")
    .replace(/[−–—]/g, "-")
    .replace(/½/g, "(1/2)")
    .replace(/√/g, "sqrt")
    .replace(/π/g, "pi")
    .replace(/(\d)\s*[xX]\s*10\s*(?=\^)/g, "$1*10")
    .replace(/(\d),(?=\d{3}(?!\d))/g, "$1")
    .replace(/(\d),(?=\d)/g, "$1.")
    .replace(/(?<![\d.])(\d{1,3})((?: \d{3})+)(?![\d.])/g, (m) => m.replace(/ /g, ""))
    .replace(/\u00a0|\u2009|\u202f/g, " ");
}

/** "N*m^2/C^2", "N·m²/C²", "W/(m^2 K)" → scale and dimensions, or null if it isn't a unit. */
export function parseUnit(text: string): { scale: number; dim: Dim } | null {
  const s = normalize(text.trim()).replace(/\*\*/g, "^");
  if (/^(1|-|none|no units?|unitless|dimensionless|ratio)?$/i.test(s)) return { scale: 1, dim: NONE };
  const tokens = s.match(/[A-Za-zμµΩΩ°%]+|\^\s*\(?\s*-?\d+(?:\.\d+)?\s*\)?|[*/()]|\d+|\S/g) ?? [];
  let i = 0;
  const product = (): { scale: number; dim: Dim } | null => {
    let acc = { scale: 1, dim: NONE };
    let sign = 1;
    let any = false;
    while (i < tokens.length && tokens[i] !== ")") {
      const t = tokens[i];
      if (t === "*") { sign = 1; i++; continue; }
      if (t === "/") { sign = -1; i++; continue; }
      let f: { scale: number; dim: Dim } | null;
      if (t === "(") {
        i++;
        f = product();
        if (tokens[i] !== ")") return null;
        i++;
      } else if (t === "1") {
        f = { scale: 1, dim: NONE };
        i++;
      } else {
        f = unitAtom(t);
        i++;
      }
      if (!f) return null;
      let n = sign;
      if (tokens[i]?.startsWith("^")) n *= Number(tokens[i++].replace(/[\^()\s]/g, ""));
      if (!Number.isFinite(n)) return null;
      acc = { scale: acc.scale * f.scale ** n, dim: mulDim(acc.dim, powDim(f.dim, n)) };
      sign = 1;
      any = true;
    }
    return any ? acc : null;
  };
  const r = product();
  return r && i === tokens.length ? r : null;
}

export type Quantity = { value: number; raw: number; unit: string; scale: number; dim: Dim };

const NUM = String.raw`[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?`;
const QUANTITY = new RegExp(String.raw`^\s*(?:([+-]?)10\s*\^\s*\(?\s*([+-]?\d+)\s*\)?|(${NUM})(?:\s*\*\s*10\s*\^\s*\(?\s*([+-]?\d+)\s*\)?)?)\s*(.*)$`);

/** "2.0 μC" → 2.0e-6 in SI, keeping the number and unit as written. */
export function parseQuantity(text: string): Quantity | null {
  const m = normalize(String(text)).match(QUANTITY);
  if (!m) return null;
  const raw = m[3] !== undefined ? Number(m[3]) * 10 ** Number(m[4] ?? 0) : (m[1] === "-" ? -1 : 1) * 10 ** Number(m[2]);
  const unit = m[5].trim().replace(/^\[(.*)\]$/, "$1").replace(/\.$/, "");
  const parsed = parseUnit(unit);
  if (!parsed || !Number.isFinite(raw)) return null;
  // Rounding away binary noise keeps "2.0 μC" at exactly 2e-6.
  return { value: Number((raw * parsed.scale).toPrecision(14)), raw, unit, scale: parsed.scale, dim: parsed.dim };
}

/** The dimensions written in base units, for messages: "kg·m/s²". */
export function dimText(d: Dim): string {
  const known = Object.entries(UNITS).find(([k, v]) => v.scale === 1 && k !== "Bq" && k !== "dioptre" && sameDim(v.dim, d) && !sameDim(d, NONE));
  if (known) return known[0] === "ohm" ? "Ω" : known[0];
  const names = ["m", "kg", "s", "A", "K", "mol"];
  const part = (sign: number) => d.map((x, i) => (x * sign > 0 ? names[i] + (Math.abs(x) === 1 ? "" : toSup(Math.abs(x))) : "")).filter(Boolean).join("·");
  return (part(1) || "1") + (part(-1) ? "/" + part(-1) : "");
}

const toSup = (n: number) => [...String(n)].map((c) => Object.keys(SUP).find((k) => SUP[k] === c && k !== "⁺") ?? c).join("");

/** A number to `sf` significant figures, in scientific notation when that reads better. */
export function formatNumber(x: number, sf = 3): string {
  if (!Number.isFinite(x)) return "undefined";
  if (x === 0) return "0";
  const [m, e] = x.toExponential(sf - 1).split("e");
  const exp = Number(e);
  if (exp >= 4 || exp < -2) return `${m.replace("-", "−")}×10${toSup(exp)}`;
  return Number(x.toPrecision(sf)).toLocaleString("en-US", { useGrouping: false, minimumFractionDigits: Math.max(0, sf - 1 - exp), maximumFractionDigits: Math.max(0, sf - 1 - exp) }).replace("-", "−");
}

/** Prefixes that few learners meet are spelled out as powers of ten: on an axis, and beside a value as "9.80×10⁻¹⁶ kg". */
const SPELLED: Record<string, string> = { pg: "× 10⁻¹⁵ kg", "Mm/s": "× 10⁶ m/s" };
const PLAIN: Record<string, string> = { pg: "kg", "Mm/s": "m/s" };
export const prettyUnit = (unit: string) =>
  /× 10/.test(unit) ? unit : SPELLED[unit] ?? normalize(unit).replace(/\^\(?(-?\d+)\)?/g, (_, n) => toSup(Number(n))).replace(/\*/g, "·").replace(/\bohm\b/g, "Ω").replace(/ohm$/g, "Ω").replace(/\bdeg\b/g, "°").replace(/\bu(?=[A-Za-z])/g, "μ");

/** A number already in `unit`, such as a slider's setting. */
export const formatIn = (v: number, unit: string, sf = 3) => formatQuantity(v * (parseUnit(unit)?.scale ?? 1), unit, sf);

/** An SI value shown in `unit`. */
export function formatQuantity(si: number, unit: string, sf = 3): string {
  if (PLAIN[unit]) return formatQuantity(si, PLAIN[unit], sf);
  const p = parseUnit(unit);
  const shown = prettyUnit(unit);
  return formatNumber(p ? si / p.scale : si, sf) + (shown && shown !== "°" && shown !== "%" ? " " : "") + shown;
}
