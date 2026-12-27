// Turns a scene made of approved parts into an ordinary template, so the same player, checker and tests handle it.
import { acceleration, electricField, electricPotential, formatNumber, formatQuantity, len, parseUnit, runScene, sceneEnergy, type SceneSetup } from "@/lib/physics";
import type { Scene, ScenePart } from "@/lib/lesson/schema";
import type { Readout, SI, Template } from "./types";

const DEG = Math.PI / 180;
const BODIES = ["object", "charge"];
/** What a slider may change on each part. All stored in SI units, with angles in degrees. */
export const PROPS: Record<string, { unit: string; on: string[] }> = {
  x: { unit: "m", on: ["object", "charge", "probe"] }, y: { unit: "m", on: ["object", "charge", "probe"] },
  mass: { unit: "kg", on: BODIES }, charge: { unit: "C", on: BODIES }, vx: { unit: "m/s", on: BODIES }, vy: { unit: "m/s", on: BODIES },
  k: { unit: "N/m", on: ["spring"] }, length: { unit: "m", on: ["spring"] }, strength: { unit: "", on: ["region", "plates"] },
};
export const strengthUnit = (p: ScenePart) => (p.type === "plates" || p.field === "electric" ? "N/C" : p.field === "magnetic" ? "T" : "N/kg");
export const QUANTITIES: Record<string, { label: string; unit: string; on: string[] }> = {
  speed: { label: "Speed", unit: "m/s", on: BODIES }, height: { label: "Height", unit: "m", on: BODIES }, x: { label: "Distance across", unit: "m", on: BODIES },
  force: { label: "Net force", unit: "N", on: BODIES }, energy: { label: "Kinetic energy", unit: "J", on: BODIES },
  field: { label: "Electric field", unit: "N/C", on: ["probe"] }, field_x: { label: "Electric field to the right", unit: "N/C", on: ["probe"] }, potential: { label: "Electric potential", unit: "V", on: ["probe"] },
};

const withSliders = (scene: Scene, s: SI): ScenePart[] => scene.parts.map((p) => { const mine = scene.sliders.filter((q) => q.part === p.id); return mine.length ? { ...p, ...Object.fromEntries(mine.map((q) => [q.property, s[`${p.id}.${q.property}`]])) } : p; });
export const sceneParts = withSliders;

export function setup(scene: Scene, parts: ScenePart[]): SceneSetup {
  const bodies = parts.filter((p) => BODIES.includes(p.type)).map((p) => ({ id: p.id, pos: { x: p.x ?? 0, y: p.y ?? 0 }, vel: { x: p.vx ?? 0, y: p.vy ?? 0 }, mass: p.mass ?? 1, charge: p.charge ?? 0, radius: p.type === "object" ? (p.radius ?? 0) : 0, moves: !!p.moves }));
  const has = (l: Scene["laws"][number]) => scene.laws.includes(l), ground = parts.find((p) => p.type === "surface");
  return {
    bodies, gravity: has("gravity"), electric: has("electric"), floor: has("floor") && ground ? ground.y : undefined, seconds: scene.seconds,
    springs: has("springs") ? parts.filter((p) => p.type === "spring").map((p) => ({ from: { x: p.x ?? 0, y: p.y ?? 0 }, to: p.to!, k: p.k!, length: p.length! })) : [],
    regions: has("regions") ? parts.filter((p) => p.type === "region" || p.type === "plates").map((p) => ({ x: p.x!, y: p.y!, w: p.w!, h: p.h!, field: p.type === "plates" ? "electric" as const : p.field!, strength: p.strength!, angle: (p.angle ?? 0) * DEG })) : [],
  };
}

/** Says why a scene can't be used, or null. The learner's sliders are tried at both ends. */
export function sceneProblem(scene: Scene): string | null {
  const ids = scene.parts.map((p) => p.id), by = new Map(scene.parts.map((p) => [p.id, p]));
  if (new Set(ids).size !== ids.length) return "Every part needs its own id";
  const need = (p: ScenePart, ...keys: (keyof ScenePart)[]) => { const m = keys.filter((k) => p[k] === undefined); return m.length ? `${p.type} "${p.id}" needs ${m.join(", ")}` : null; };
  for (const p of scene.parts) {
    const bad = p.type === "spring" ? need(p, "x", "y", "to", "k", "length") : p.type === "plates" || p.type === "region" ? need(p, "x", "y", "w", "h", "strength", ...(p.type === "region" ? ["field" as const] : [])) : p.type === "meter" || p.type === "graph" ? need(p, "of", "quantity") : p.type === "trace" ? need(p, "of") : p.type === "timer" ? null : p.type === "surface" ? need(p, "y") : need(p, "x", "y");
    if (bad) return bad;
    if (p.type === "charge" && !p.charge) return `charge "${p.id}" needs a charge that isn't zero`;
    if ((p.mass !== undefined && p.mass <= 0) || (p.k !== undefined && p.k <= 0)) return `"${p.id}" needs a mass and stiffness above zero`;
    const target = p.to ?? p.of;
    if (target !== undefined && !by.has(target)) return `"${p.id}" points to "${target}", which isn't in the scene`;
    if (p.type === "spring" && !BODIES.includes(by.get(p.to!)!.type)) return "A spring must hold an object or a charge";
    if (p.quantity !== undefined) { const q = QUANTITIES[p.quantity]; if (!q) return `quantity must be one of: ${Object.keys(QUANTITIES).join(", ")}`; if (!q.on.includes(by.get(p.of!)!.type)) return `${p.quantity} can't be measured on a ${by.get(p.of!)!.type}`; }
    if (BODIES.includes(p.type) || p.type === "probe") if (p.x! < 0 || p.x! > scene.width || p.y! < 0 || p.y! > scene.height) return `"${p.id}" starts outside the picture`;
    if (p.moves) {
      if (!BODIES.includes(p.type)) return `A ${p.type} can't move`;
      if (p.mass === undefined) return `"${p.id}" moves, so it needs a mass`;
      const pushed = scene.laws.some((l) => l === "gravity" || l === "constant velocity" || (l === "electric" && !!p.charge && scene.parts.some((o) => o !== p && o.charge)) || (l === "springs" && scene.parts.some((o) => o.type === "spring" && o.to === p.id)) || l === "regions");
      if (!pushed) return `No law here moves "${p.id}". Add the law that does, or leave it still`;
    }
  }
  if (scene.laws.includes("constant velocity") && scene.laws.length > 1) return "constant velocity means nothing pushes, so it can't be mixed with other laws";
  if (scene.laws.includes("floor") && !scene.parts.some((p) => p.type === "surface")) return "floor needs a surface part";
  for (const q of scene.sliders) {
    const p = by.get(q.part), prop = PROPS[q.property];
    if (!p || !prop?.on.includes(p.type)) return `A slider can't change ${q.property} of "${q.part}"`;
    const want = q.property === "strength" ? strengthUnit(p) : prop.unit;
    const u = parseUnit(q.unit), w = parseUnit(want)!;
    if (!u || u.dim.some((d, i) => d !== w.dim[i])) return `The slider for ${q.property} needs a unit like ${want}`;
    if (!(q.max > q.min) || !(q.step > 0) || (q.max - q.min) / q.step > 1000 || (q.max - q.min) / q.step < 4) return `The slider for ${q.property} needs min below max and 4 to 1000 steps`;
    const now = p[q.property as "x"];
    if (now === undefined || now < q.min * u.scale - 1e-9 * Math.abs(q.min * u.scale) || now > q.max * u.scale + 1e-9 * Math.abs(q.max * u.scale)) return `The slider for ${q.property} must include its starting value`;
    if (["mass", "k", "length"].includes(q.property) && q.min <= 0) return `${q.property} must stay above zero`;
  }
  const t = sceneTemplate(scene), start = Object.fromEntries(Object.entries(t.params).map(([k, p]) => [k, p.value * parseUnit(p.unit)!.scale]));
  const tries = [start, ...Object.entries(t.params).flatMap(([k, p]) => [p.min, p.max].map((v) => ({ ...start, [k]: v * parseUnit(p.unit)!.scale })))];
  for (const s of tries) {
    const set = setup(scene, withSliders(scene, s));
    if (set.bodies.some((b) => Math.hypot(b.vel.x, b.vel.y) > 3e7)) return "Speeds above a tenth of light speed need relativity, which scenes don't have";
    if (!set.bodies.some((b) => b.moves)) continue;
    const frames = runScene(set);
    if (!frames.flat().every(Number.isFinite)) return "The motion can't be calculated with these values";
    if (frames.some((f) => f.some((v, i) => i % 4 > 1 && Math.abs(v) > 3e7))) return "Something here goes faster than a tenth of light speed. Use smaller charges, fields or times";
    if (!set.regions.length && set.floor === undefined) {
      const E = frames.map((f) => sceneEnergy(set, f)), size = Math.max(...frames.map((f) => set.bodies.reduce((n, b, i) => n + 0.5 * b.mass * (f[i * 4 + 2] ** 2 + f[i * 4 + 3] ** 2), 0)), Math.abs(E[0]), 1e-30);
      if (E.some((e) => Math.abs(e - E[0]) > 0.01 * size)) return "The forces change too quickly to follow accurately. Keep charges further apart, or show a shorter time";
    }
  }
  const still = runScene(setup(scene, scene.parts)), last = still.at(-1)!;
  if (scene.parts.some((p) => p.moves) && still[0].every((v, i) => i % 4 > 1 || Math.abs(v - last[i]) < 1e-3 * scene.width) && still.every((f) => f.every((v, i) => i % 4 > 1 || Math.abs(v - still[0][i]) < 1e-3 * scene.width))) return "Nothing moves enough to see in this time";
  const bodies = scene.parts.filter((p) => BODIES.includes(p.type));
  for (const [i, b] of bodies.entries()) if (b.moves && still.filter((f) => f[i * 4] < 0 || f[i * 4] > scene.width || f[i * 4 + 1] < 0 || f[i * 4 + 1] > scene.height).length > still.length / 2) return `"${b.id}" is outside the picture for most of the time. Make the picture larger or the time shorter`;
  return null;
}

export type SceneTemplate = Template & { scene: Scene };
export function sceneTemplate(scene: Scene): SceneTemplate {
  const moving = scene.parts.some((p) => p.moves), order = scene.parts.filter((p) => BODIES.includes(p.type)).map((p) => p.id);
  const name = (id: string) => scene.parts.find((p) => p.id === id)?.label ?? id;
  const value = (m: ScenePart, s: SI, f?: number[]): number => {
    const parts = withSliders(scene, s), i = order.indexOf(m.of!), set = setup(scene, parts), at = set.bodies.map((b, j) => (f ? { x: f[j * 4], y: f[j * 4 + 1] } : b.pos)), charges = set.bodies.map((b, j) => ({ ...at[j], q: b.charge }));
    if (i < 0) { const p = parts.find((q) => q.id === m.of)!, here = { x: p.x!, y: p.y! }, E = electricField(charges, here); return m.quantity === "potential" ? electricPotential(charges, here) : m.quantity === "field_x" ? E.x : len(E); }
    const v = f ? { x: f[i * 4 + 2], y: f[i * 4 + 3] } : set.bodies[i].vel;
    switch (m.quantity) {
      case "speed": return len(v);
      case "height": return at[i].y - (set.floor ?? 0) - set.bodies[i].radius;
      case "x": return at[i].x;
      case "energy": return 0.5 * set.bodies[i].mass * len(v) ** 2;
      default: { const w = set.regions.reduce((n, r) => n + (r.field === "magnetic" && at[i].x >= r.x && at[i].x <= r.x + r.w && at[i].y >= r.y && at[i].y <= r.y + r.h ? r.strength : 0), 0), a = acceleration(set, i, at), q = set.bodies[i].charge; return len({ x: a.x * set.bodies[i].mass + q * w * v.y, y: a.y * set.bodies[i].mass - q * w * v.x }); }
    }
  };
  const readouts: Record<string, Readout> = {};
  for (const m of scene.parts) if (m.type === "meter") { const q = QUANTITIES[m.quantity!]; readouts[m.id] = { label: m.label ?? `${q.label}: ${name(m.of!)}`, unit: q.unit, of: moving ? (s, f) => value(m, s, f) : (s) => value(m, s) }; }
  if (scene.parts.some((p) => p.type === "timer")) readouts.time = { label: "Time", unit: "s", of: (_s, f) => f?.at(-1) ?? 0 };
  return {
    id: "scene", area: "motion", title: "Scene", use: "", scene, readouts, world: { x0: 0, x1: scene.width * (scene.parts.some((p) => p.type === "graph") ? 1.6 : 1), y0: 0, y1: scene.height },
    params: Object.fromEntries(scene.sliders.map((q) => { const p = scene.parts.find((x) => x.id === q.part)!, scale = parseUnit(q.unit)?.scale ?? 1; return [`${q.part}.${q.property}`, { label: q.label, unit: q.unit, min: q.min, max: q.max, step: q.step, value: Number(((p[q.property as "x"] ?? 0) / scale).toPrecision(10)) }]; })),
    shows: { velocity: "Velocity", forces: "Net force", ...(scene.parts.some((p) => p.charge && !p.moves) ? { field: "Field arrows" } : {}), ...(scene.parts.some((p) => p.type === "trace") ? { trace: "Path" } : {}) },
    ...(moving ? { track: (s: SI) => { const set = setup(scene, withSliders(scene, s)), frames = runScene(set), dt = scene.seconds / (frames.length - 1); return { frames: frames.map((f, i) => [...f, i * dt]), dt, play: Math.min(6, Math.max(2, scene.seconds)) }; } } : {}),
    describe: (s) => {
      const parts = withSliders(scene, s), list = parts.filter((p) => !["meter", "timer", "trace", "graph"].includes(p.type)).map((p) => `${p.label ?? p.type}${p.x !== undefined && p.y !== undefined && p.type !== "surface" ? ` at ${formatNumber(p.x, 2)} m across and ${formatNumber(p.y, 2)} m up` : ""}${p.charge ? `, charge ${formatQuantity(p.charge, "uC", 2)}` : ""}`);
      const end = moving ? runScene(setup(scene, parts)).at(-1)! : null;
      const ends = end ? order.map((id, i) => ({ id, i })).filter(({ id }) => scene.parts.find((p) => p.id === id)!.moves).map(({ id, i }) => `${name(id)} ends ${formatNumber(end[i * 4], 2)} m across and ${formatNumber(end[i * 4 + 1], 2)} m up`) : [];
      return `The scene shows ${list.join("; ")}.${ends.length ? ` After ${formatNumber(scene.seconds, 2)} s, ${ends.join(", and ")}.` : ""}`;
    },
    scaleNote: "Positions are to scale. Small things are drawn larger than life.",
  };
}
