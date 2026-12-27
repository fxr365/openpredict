// Finds the numbers in written text, so prose can be held to what the engine calculated.
import { CONST, NONE as NONE_DIM, normalize, parseUnit, sameDim, type Dim } from "@/lib/physics";

export type Found = { value: number; raw: number; unit: string; dim: Dim; text: string };

/** LaTeX and typed maths to plain characters. */
export const plainMath = (t: string) =>
  normalize(
    t.replace(/\\(?:text|mathrm|mathbf|operatorname)\{([^{}]*)\}/g, "$1")
      .replace(/\\times|\\cdot/g, (m) => (m === "\\times" ? "×" : "·"))
      .replace(/\\mu\b\s*/g, "μ").replace(/\\Omega\b\s*/g, "Ω").replace(/\^\\circ|\^\{\\circ\}|\\degree/g, "°").replace(/\\%/g, "%")
      .replace(/\\[,;:! ]|~/g, " ").replace(/\^\{([^{}]*)\}/g, "^($1)").replace(/[${}]/g, ""),
  );

const NUM = /(?<![\w.^]|\^\()(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?|-?10(?=\^))(?:\s*\*\s*10\s*\^\s*\(?\s*([+-]?\d+)\s*\)?|\^\s*\(?\s*([+-]?\d+)\s*\)?)?\s*/gi;

export function findQuantities(text: string): Found[] {
  const s = plainMath(text);
  const out: Found[] = [];
  for (const m of s.matchAll(NUM)) {
    const raw = m[3] !== undefined && m[1].replace("-", "") === "10" ? (m[1][0] === "-" ? -1 : 1) * 10 ** Number(m[3]) : Number(m[1]) * 10 ** Number(m[2] ?? 0);
    const rest = s.slice(m.index + m[0].length).match(/^[A-Za-zμΩ°%][A-Za-zμΩ°%*/^()\d\- ]{0,24}/)?.[0].replace(/^([^()]*(?:\([^()]*\)[^()]*)*)\).*$/, "$1") ?? ""; // a bracket closed here was opened before the number
    let unit = "", parsed = { scale: 1, dim: NONE_DIM };
    // Take the longest run of text that reads as a unit: "N/C", "m/s^2", "μC".
    const pieces = rest.split(/(?=[ ])/);
    for (let n = Math.min(3, pieces.length); n > 0; n--) {
      const cand = pieces.slice(0, n).join("").replace(/[\s\-*/^(]+$/, "").trim();
      if (n > 1 && !/[/*^]/.test(pieces.slice(1, n).join("")) && !/^(N|kg|J|W|V|C) (m|s|A)/.test(cand)) continue;
      const p = cand && !/^(a|A|I|h|d|e|u|t|as|At|at|The|T|K)$/.test(cand) ? parseUnit(cand) : cand && /^(A|h|T|K|e|u|d)$/.test(cand) ? parseUnit(cand) : null;
      if (p) { unit = cand; parsed = p; break; }
    }
    if (!Number.isFinite(raw)) continue;
    out.push({ value: Number((raw * parsed.scale).toPrecision(12)), raw, unit, dim: parsed.dim, text: (m[0].trim() + (unit ? " " + unit : "")).trim() });
  }
  return out;
}

export type Known = { value: number; dim: Dim };
export const constantsKnown: Known[] = Object.values(CONST).map((c) => ({ value: c.value, dim: c.dim }));

const matches = (f: Found, k: Known) => {
  if (!sameDim(f.dim, k.dim)) return false;
  const a = Math.abs(f.value), b = Math.abs(k.value);
  const digits = Math.max(1, f.text.replace(/[*×x]\s*10.*$/, "").replace(/\D/g, "").replace(/^0+/, "").length);
  return a === b || Math.abs(a - b) <= 0.025 * Math.max(a, b) || Math.abs(Number(b.toPrecision(digits)) - Number(a.toPrecision(digits))) < 1e-9 * b;
};

/** Numbers with units in the text that no calculation, setting or constant produced. */
export const strayNumbers = (text: string, known: Known[]): string[] =>
  findQuantities(text).filter((f) => f.unit && f.unit !== "%" && f.value !== 0 && ![...known, ...constantsKnown].some((k) => matches(f, k))).map((f) => f.text);

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
/** Is this value stated in the text, in any unit or in words? */
export function statesValue(text: string, k: Known): boolean {
  if (findQuantities(text).some((f) => matches(f, k) || (sameDim(k.dim, NONE_DIM) && Math.abs(f.raw - k.value) < 1e-9))) return true;
  return Number.isInteger(k.value) && k.value <= 12 && k.value >= 0 && sameDim(k.dim, NONE_DIM) && new RegExp(`\\b${WORDS[k.value]}\\b`, "i").test(text);
}

/** The units a prompt asks for the answer in: "Give your answer in N/kg" → ["N/kg"]. */
export const askedUnits = (prompt: string): string[] =>
  plainMath(prompt).split(/(?<=[.?!])\s/).filter((s) => /\b(answer|give|find|state|express|calculate|work out|what|how)\b/i.test(s))
    .flatMap((s) => [...s.matchAll(/\bin ([^\s,;:?!()]+)/g)].map((m) => m[1].replace(/\.$/, "")))
    .filter((u) => !/^(a|A|I|h|e|u|the|as)$/.test(u) && parseUnit(u));

/** "2.0 uC", "6e-6 C" and "r^2" outside of maths become μC, ×10⁻⁶ and r². */
const prettyPlain = (t: string) =>
  t.replace(/(\d)\s?u(?=(?:C|m|F|A|V|N|s|T|J|W)\b)/g, "$1 μ")
    .replace(/(\d)[eE]([+-]?\d+)(?=\s|$|[.,;)])/g, (_, d, n) => `${d}×10${sup(Number(n))}`)
    .replace(/\s?[x×]\s?10\^\(?([+-]?\d+)\)?/g, (_, n) => `×10${sup(Number(n))}`)
    .replace(/(?<=[A-Za-z)])\^\(?([+-]?\d)\)?/g, (_, n) => sup(Number(n)))
    .replace(/\bohms?\b/g, "Ω").replace(/\b10\^([+-]?\d+)/g, (_, n) => `10${sup(Number(n))}`);
const sup = (n: number) => [...String(n)].map((c) => (c === "-" ? "⁻" : "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(c)])).join("");

/** House style: tidy maths, and remove words that make learners feel slow. */
export const cleanWords = (t: string) =>
  // Only the words are touched. Inside dollar signs a dash is a minus sign.
  t.split("$").map((part, i) => (i % 2 ? part : prettyPlain(tidyWords(part)))).join("$");
const tidyWords = (t: string) =>
  t.replace(/(^|[.!?]\s+)(?:simply|obviously|of course|clearly|merely),?\s+([a-z])/gi, (_, a, b) => a + b.toUpperCase())
    .replace(/\b(?:simply|obviously|of course|clearly|merely),?\s+/gi, "")
    .replace(/(?<=[a-z]{2}|[,)])\s+[—–-]\s+(?=[a-z]{2}|\()/gi, ", ");

/** Words about how the lesson was made, which a learner should never see. */
export const behindTheScenes = (t: string) => t.match(/\b(?:the|our) (?:engine|tool|calculator tool|readout key|misconception)\b|\b(?:make_interactive|ask_question|calculate tool)\b/i)?.[0] ?? null;

export const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
