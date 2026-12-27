import { parseUnit, type Dim } from "./units";

const c = (value: number, unit: string, label: string) => ({ value, unit, label, dim: parseUnit(unit)!.dim as Dim });

/** Values match the Nelson 12 textbook. */
export const CONST = {
  G: c(6.67e-11, "N*m^2/kg^2", "gravitational constant"),
  k: c(9.0e9, "N*m^2/C^2", "Coulomb's constant"),
  e: c(1.6e-19, "C", "elementary charge"),
  me: c(9.11e-31, "kg", "electron mass"),
  mp: c(1.67e-27, "kg", "proton mass"),
  ME: c(5.98e24, "kg", "Earth's mass"),
  RE: c(6.38e6, "m", "Earth's radius"),
  g: c(9.8, "N/kg", "gravitational field near the ground"),
  c: c(3.0e8, "m/s", "speed of light"),
  h: c(6.63e-34, "J*s", "Planck's constant"),
  mu0: c(4 * Math.PI * 1e-7, "T*m/A", "permeability of free space"),
  eps0: c(8.85e-12, "F/m", "permittivity of free space"),
} as const;
export type ConstName = keyof typeof CONST;
