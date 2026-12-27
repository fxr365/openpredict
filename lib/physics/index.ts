import { setRegistry } from "./engine";
import { gravity } from "./gravity";
import { electricity } from "./electricity";
import { motion } from "./motion";
import { energy } from "./energy";
import { waves } from "./waves";
import { circuits } from "./circuits";
import { magnetism } from "./magnetism";
import { modern } from "./modern";

setRegistry([...gravity, ...electricity, ...motion, ...energy, ...waves, ...circuits, ...magnetism, ...modern]);

export * from "./engine";
export * from "./units";
export { CONST } from "./constants";
export * from "./sim";
export * from "./scene";
export { symbolLatex } from "./expr";
