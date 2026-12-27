// Inputs for making test lessons. Every passage here is original.
import { readFileSync } from "node:fs";
import { readImages } from "@/lib/lesson-maker/pipeline";
import type { Lesson } from "@/lib/lesson/schema";

type Case = { source: Lesson["source"]; text: () => string | Promise<string> };
const passage = (text: string): Case => ({ source: { kind: "text" }, text: () => text.trim() });
const topic = (text: string): Case => ({ source: { kind: "topic" }, text: () => text });

const photo = (file: string): Case => ({ source: { kind: "photo" }, text: async () => (await readImages([`data:image/jpeg;base64,${readFileSync(`tests/fixtures/${file}`, "base64")}`])).text });

export const CASES: Record<string, Case> = {
  "coulomb-text": passage(`
Coulomb's law. Two charged objects push or pull on each other. If the objects are small compared with the gap between them we can treat them as points. The size of the force is F = k q1 q2 / r^2, where k = 9.0 x 10^9 N m^2/C^2, the charges are in coulombs and r is the distance between their centres in metres. Like charges repel and unlike charges attract. If you double one charge the force doubles. If you double the distance the force becomes one quarter. Newton's third law still applies: the force on the first charge from the second is equal in size and opposite in direction to the force on the second from the first. When there are more than two charges, find each force separately and add them as vectors.`),
  "coulomb-topic": topic("Coulomb's law"),
  "orbits-topic": topic("Why satellites stay in orbit"),
  // Typed as "Gravitational fields", which the site splits into seven topics. This is one of the topics it offered.
  "gravity-topic": topic("Weight and g on a planet's surface and at altitude"),
  "refraction-photo": photo("refraction-notes.jpg"),
};
