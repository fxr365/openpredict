// Lists the words, symbols, ideas and equations each question needs, and where the lesson taught each one.
import { getFn, parseUnit, runChain, sameDim } from "@/lib/physics";
import { screens } from "./screens";
import { findQuantities } from "./text";
import type { Lesson, Question, Ready } from "./schema";

/** Physics words a beginner may not know. Everyday ones, such as push, speed and battery, aren't here.
 *  ponytail: a fixed list, so a rare word can slip past. The second model check reads for those. */
const TERMS = `field|fields; field line; charge|charges|charged|uncharged; proton; electron; neutron; nucleus|nuclei; ion|ions; neutral; conductor; insulator; polariz\\w+|polaris\\w+; induction|induced; ground(?:ed|ing) wire|grounded|earthed; electroscope;
voltage|volts?|potential difference; (?<!energy )potential(?! energy| difference|ly); potential energy; equipotential; capacitor|capacitance; (?:electric|electrical) current|current through|current in; resistor|resistance; in series|series circuit; in parallel|parallel circuit; elementary charge; coulomb's law; inverse.square;
net force|resultant force; accelerat(?:e|es|ed|ing|ion|ions); velocity|velocities; momentum; impulse; kinetic energy; normal force; tension; centripetal; inertia; projectile; vector; (?:x|y|horizontal|vertical) components?|components? of; equilibrium; terminal (?:speed|velocity); inelastic|elastic;
gravitational field; geostationary|geosynchronous; escape (?:speed|velocity); free.fall;
wavelength; frequency|frequencies; amplitude; interference; diffract\\w+; refract\\w+; refractive index|index of refraction; critical angle; total internal reflection; nodes?|antinodes?; harmonic; standing wave; doppler; focal length; superposition;
magnetic field; flux; solenoid; emf|induced voltage; transformer; photon; work function; threshold frequency; stopping voltage|stopping potential; photoelectric; half.li(?:fe|ves); isotope; energy level; ground state; proper time; time dilation`
  .split(";").map((t) => t.trim()).map((t) => new RegExp(`\\b(?:${t}${t.includes("|") ? "" : "s?"})\\b`, "i"));

/** Units a beginner has to be told about. Lengths, masses, times and speeds are everyday ones. */
const UNITS = ([["N", "newton", /\bnewtons?\b|\d\s*[mkμ]?N\b|\(N\)/], ["C", "coulomb", /\bcoulombs?\b|[μnmp]C\b|\bC\b/], ["V", "volt", /\bvolts?\b|\bk?V\b/], ["J", "joule", /\bjoules?\b|\bk?J\b|\beV\b/], ["N/C", "newton per coulomb", /N\/C|V\/m|newtons? per coulomb|newtons? (?:for|on) each coulomb/],
  ["m/s^2", "metre per second squared", /N\/kg|m\/s\^?\{?[2²]|newtons? per kilogram|per second squared|(?:metres|meters) per second (?:each|every) second/], ["T", "tesla", /\bteslas?\b|\b[mμ]?T\b/], ["Hz", "hertz", /\bhertz\b|\b[kMGT]?Hz\b/], ["W", "watt", /\bwatts?\b|\b[mk]?W\b/], ["A", "amp", /\bamp(?:ere)?s?\b|\b[mμ]?A\b/], ["ohm", "ohm", /\bohms?\b|Ω/], ["F", "farad", /\bfarads?\b|\b[μnp]F\b/], ["kg*m/s", "kilogram metre per second", /kg\s?[·*⋅]?\s?m\/s/]] as const)
  .map(([unit, name, re]) => ({ name, dim: parseUnit(unit)!.dim, re }));

/** Maths written for the screen, as plain text: "\text{ N/C}" becomes "N/C". */
const flat = (t: string) => t.replace(/\\(?:text|mathrm)\{([^}]*)\}/g, "$1").replace(/\\mu\b/g, "μ").replace(/\\Omega\b/g, "Ω").replace(/\\[,;! ]|\$/g, " ");
/** Letters that stand for something, from the maths in a text. */
export const lettersIn = (t: string): string[] => [...new Set([...t.matchAll(/\$([^$]+)\$/g)].flatMap((m) => [...m[1].replace(/\\(?:text|mathrm)\{[^}]*\}/g, " ").replace(/\\(Delta|theta|lambda|mu|phi|rho|tau|omega)\b/g, " $1").replace(/\\[a-zA-Z]+/g, " ").matchAll(/(?:Delta )?(?:theta|lambda|mu|phi|rho|tau|omega|[A-Za-z])(?:_\{?\w+\}?)?/g)].map((x) => x[0].replace(/[{}]/g, ""))))];

const FILLER = new Set(["law", "laws", "of", "the", "a", "an", "and", "in", "on", "for", "by", "from", "with", "to", "is", "are", "change", "between", "at", "comes", "its"]);
const stem = (w: string) => (w.length > 7 ? w.slice(0, Math.ceil(w.length * 0.55)) : w.replace(/s$/, ""));
/** An idea is named when the words of its name that carry meaning are there, in any form: "Conservation of charge" in "charge is conserved". One word in three may differ, as "gap" does from "spacing". */
export const names = (idea: string, text: string): boolean => {
  const words = (idea.toLowerCase().match(/[a-z]{2,}/g) ?? []).filter((w) => !FILLER.has(w)), t = text.toLowerCase();
  return words.length > 0 && words.filter((w) => new RegExp(`\\b${stem(w)}`).test(t)).length >= Math.ceil((words.length * 2) / 3);
};

const quantity = (unit: string) => { const u = parseUnit(unit); return !u ? null : u.dim.some(Boolean) ? u.dim.join() : /^(rad|deg|°)$/.test(unit) ? "angle" : null; };

/** What has been taught so far, and where. */
export class Taught {
  private texts: { text: string; letters: string[]; where: string }[] = [];
  private quantities = new Map<string, string>();
  constructor(known: string[] = []) { known.forEach((k) => this.say(k, "known")); }
  say(text: string | undefined, where: string) { if (text) this.texts.push({ text: flat(text), letters: lettersIn(text), where }); }
  equation(e: { text: string; symbols: { symbol: string; latex: string; meaning: string; unit: string }[] }, where: string) {
    for (const s of e.symbols) { this.say(`${s.meaning} ${s.unit}. $${s.latex}$`, where); const q = quantity(s.unit); if (q && !this.quantities.has(q)) this.quantities.set(q, where); }
  }
  worked(q: Question, where: string) {
    this.say(q.spec.prompt, where); this.say(q.spec.why, where);
    for (const w of q.solved.work ?? []) this.say(`${w.idea} $${w.latex}$`, where);
    for (const x of laws(q)) for (const k of x.kinds) if (!this.quantities.has(k)) this.quantities.set(k, where);
  }
  ready(r: Ready) {
    this.say(r.intro, "ready"); this.say(r.example, "ready");
    for (const w of r.words) this.say(`${w.term}: ${w.meaning}`, "ready");
    this.equation({ text: "", symbols: r.symbols }, "ready");
  }
  word = (re: RegExp) => this.texts.find((t) => re.test(t.text))?.where ?? null;
  letter = (l: string) => this.texts.find((t) => t.letters.includes(l))?.where ?? null;
  idea = (n: string, aka: string[] = []) => this.texts.find((t) => [n, ...aka].some((x) => names(x, t.text)))?.where ?? null;
  /** Every quantity in the calculation has to be in an equation or a worked example already shown. */
  law = (kinds: string[]) => (kinds.every((k) => this.quantities.has(k)) ? (kinds.map((k) => this.quantities.get(k)!).at(-1) ?? "arithmetic") : null);
}

/** The equations a learner must use to answer. In the other choice questions the engine only decides which option is right. */
function laws(q: Question): { name: string; kinds: string[] }[] {
  if (!["calculate", "fix", "value"].includes(q.spec.type) || !("steps" in q.spec)) return [];
  return runChain(q.spec.steps).map((r) => ({ name: r.fn.eq, kinds: [...new Set([...Object.values(r.fn.inputs).map((i) => i.unit), r.fn.out.unit].map(quantity).filter((k) => k !== null))] })).filter((x) => x.kinds.length > 1);
}

export type Need = { kind: "word" | "symbol" | "idea" | "equation"; name: string; /** where it was taught, or null if it wasn't */ from: string | null };
export function needsOf(q: Question, t: Taught, aka: (idea: string) => string[] = () => []): Need[] {
  const s = q.spec, raw = [s.prompt, ...(q.solved.options?.map((o) => o.text) ?? []), ...(s.type === "rank" ? s.items.map((i) => i.label) : [])].join(" \n"), text = flat(raw);
  // The irrelevant fact in a transfer problem isn't needed, so nobody has to have taught it.
  const spare = s.type === "calculate" ? (s.extra_info ?? "") : "", asked = findQuantities(raw).filter((f) => !findQuantities(spare).some((x) => sameDim(x.dim, f.dim)));
  return [
    ...TERMS.flatMap((re) => { const m = text.match(re)?.[0]; return m && !re.test(flat(spare)) ? [{ kind: "word" as const, name: m.toLowerCase(), from: t.word(re) }] : []; }),
    ...UNITS.filter((u) => asked.some((f) => f.unit && sameDim(f.dim, u.dim))).map((u) => ({ kind: "symbol" as const, name: `the unit ${u.name}`, from: t.word(u.re) })),
    ...lettersIn(s.prompt).map((l) => ({ kind: "symbol" as const, name: l, from: t.letter(l) })),
    ...s.concepts.map((c) => ({ kind: "idea" as const, name: c, from: t.idea(c, aka(c)) })),
    ...laws(q).map((x) => ({ kind: "equation" as const, name: x.name, from: t.law(x.kinds) })),
  ];
}

/** Walks the lesson in the order a learner sees it. The pre-check is left out: only someone who says they know the topic gets it. */
export function needs(l: Lesson): { id: string; role: string; needs: Need[] }[] {
  const t = new Taught(l.plan.known), out: { id: string; role: string; needs: Need[] }[] = [];
  const aka = (c: string) => l.ideas.find((i) => i.name.toLowerCase() === c.toLowerCase())?.aka ?? [];
  const ask = (id: string, role: string) => { const q = l.questions[id]; if (q) out.push({ id, role, needs: needsOf(q, t, aka).filter((n) => role !== "predict" || n.kind !== "idea") }); return q; };
  const look = (id: string | undefined) => { if (id && l.views[id]) t.say(l.views[id].ask, `views.${id}`); };
  for (const s of screens(l, { route: "full", warmup: [] })) {
    if (s.kind === "ready") { t.ready(l.ready); look(l.ready.view); }
    else if (s.kind === "predict") ask(l.open.question, "predict");
    else if (s.kind === "gap") t.say(l.open.explanation.course, "open.explanation");
    else if (s.kind === "again") t.say(l.questions[l.open.question]?.spec.why, "open");
    else if (s.kind === "model") { t.say(l.model.model.course, "model.model"); t.equation(l.model.equation, "model.equation"); look(l.model.diagram); }
    else if (s.kind === "graph") look(l.model.graph);
    else if (s.kind === "equations") { for (const e of l.model.equations ?? []) { t.say(e.when, "model.equations"); t.equation(e, "model.equations"); } t.say(l.model.slip, "model.slip"); }
    else if (s.kind === "worked" || s.kind === "worked2") { const q = l.questions[l.practice[s.kind] ?? ""]; if (q) t.worked(q, s.kind); if (s.kind === "worked") l.practice.whys.forEach((w) => t.say(w.answer, "worked")); }
    else if (s.kind === "faded" || s.kind === "question") {
      const q = s.kind === "question" ? ask(s.id, s.role) : ask(l.practice.faded, "practice");
      if (q) { look(q.spec.view); t.say(q.spec.why, q.id); if (q.spec.type === "explain") t.say(q.spec.model_answer, q.id); }
      if (s.kind === "question" && s.role === "contradiction") t.say(l.model.contradiction, "model.contradiction");
    }
  }
  // These come back in the warm-ups of later lessons.
  for (const id of l.checks.later) if (!l.dropped?.includes(id)) ask(id, "later");
  return out;
}

/** Questions that ask about something the lesson hadn't taught by then. */
export const untaught = (l: Lesson) => needs(l).map((q) => ({ ...q, needs: q.needs.filter((n) => n.from === null) })).filter((q) => q.needs.length);
export const sayUntaught = (id: string, n: Need[]) => `${id} needs ${n.map((x) => (x.kind === "idea" ? `the idea "${x.name}"` : x.kind === "equation" ? `the equation ${x.name}` : x.kind === "word" ? `the word "${x.name}"` : x.name)).join(", ")}, which the lesson hasn't taught by then`;

/** Leaves out the questions that still fail. The lesson's own check then decides whether enough is left. */
export const dropUntaught = (l: Lesson): Lesson => { const bad = untaught(l).map((q) => q.id).filter((id) => id !== l.open.question); return bad.length ? { ...l, dropped: [...(l.dropped ?? []), ...bad] } : l; };
