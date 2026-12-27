// What the lesson maker is told it can use. Built from the engine and the templates, so it can't drift.
import { allFns, AREAS, formatNumber, getFn, type Area } from "@/lib/physics";
import { TEMPLATES, getTemplate } from "@/lib/sims";
import { PICTURES } from "@/data/pictures";

export const functionIndex = () =>
  Object.keys(AREAS).map((a) => `${AREAS[a as Area]}\n${allFns().filter((f) => f.area === a).map((f) => `- ${f.id}: ${f.title}`).join("\n")}`).join("\n");

export const templateIndex = () => TEMPLATES.map((t) => `- ${t.id}: ${t.use}`).join("\n");

export const pictureIndex = (area: Area) => PICTURES.filter((p) => p.areas.includes(area)).map((p) => `- ${p.id}: ${p.use}`).join("\n");

export const fnDetail = (id: string, slips: boolean) => {
  const f = getFn(id)!;
  const inputs = Object.entries(f.inputs).map(([k, i]) => `${k} = ${i.label} [${i.unit || "no unit"}, ${formatNumber(i.min, 2)} to ${formatNumber(i.max, 2)}]`).join("; ");
  return `- ${f.id}: ${f.eq}. Inputs: ${inputs}. Gives ${f.out.label} [${f.out.unit || "no unit"}].${f.out.positive ? ` SIGNED: positive = ${f.out.positive}; negative = ${f.out.negative}.` : ""}${slips ? ` Common slips: ${f.slips.slice(0, 5).map((s, i) => `${i} ${s.note}`).join("; ")}.` : ""}`;
};

/** Full details for the plan's functions, plus the rest of the same area in brief. */
export function functionDetails(chosen: string[], area: Area): string {
  const rest = allFns().filter((f) => f.area === area && !chosen.includes(f.id));
  return `Functions chosen for this lesson:\n${chosen.map((id) => fnDetail(id, true)).join("\n")}\n\nOthers in this area:\n${rest.map((f) => fnDetail(f.id, false)).join("\n")}`;
}

export const templateDetails = (ids: string[]) =>
  ids.map((id) => {
    const t = getTemplate(id)!;
    const params = Object.entries(t.params).map(([k, p]) => `${k} = ${p.label} (${p.options ? p.options.join(" | ") : `${p.min} to ${p.max} ${p.unit}`.trim()})`).join("; ");
    const outs = Object.entries(t.readouts).map(([k, r]) => `${k} = ${r.label} (${r.unit || "plain number"}${r.signs ? `, + ${r.signs[0]}, − ${r.signs[1]}` : ""})`).join("; ");
    return `- ${t.id}: ${t.use}\n  settings: ${params}\n  readouts: ${outs}\n  overlays: ${Object.entries(t.shows).map(([k, v]) => `${k} (${v})`).join("; ")}`;
  }).join("\n");

/** Templates in the same area, so a plan that names none still has something to use. */
export const templatesFor = (ids: string[], area: Area) => [...new Set([...ids, ...TEMPLATES.filter((t) => t.area === area).map((t) => t.id)])].slice(0, 7);
