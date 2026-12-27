import type { Template } from "./types";
import { electricitySims } from "./electricity";
import { circuitSims } from "./circuits";
import { gravitySims } from "./gravity";
import { motionSims } from "./motion";
import { waveSims } from "./waves";

export const TEMPLATES: Template[] = [...electricitySims, ...gravitySims, ...motionSims, ...waveSims, ...circuitSims];
export const getTemplate = (id: string) => TEMPLATES.find((t) => t.id === id);
export * from "./types";
export { sceneTemplate } from "./scene";
