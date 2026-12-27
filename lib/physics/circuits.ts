import { defineArea } from "./engine";

type I = [string, string, number, number];
const V = (label = "voltage"): I => [label, "V", 0, 1e6];
const Ic: I = ["current", "A", 0, 1e5];
const R = (label = "resistance"): I => [label, "ohm", 1e-4, 1e9];
const C: I = ["capacitance", "F", 1e-15, 10];
const t: I = ["time", "s", 0, 1e9];

export const circuits = defineArea("circuits", {
  current: {
    title: "Current from voltage and resistance (Ohm's law)",
    eq: "I = V/R",
    in: { V: V(), R: R() },
    out: ["current", "A"],
    idea: "A bigger voltage drives more current. A bigger resistance lets less through.",
  },
  voltage: { title: "Voltage across a resistor", eq: "V = I*R", in: { I: Ic, R: R() }, out: ["voltage", "V"], idea: "The voltage across a resistor is the current through it times its resistance." },
  resistance: { title: "Resistance from voltage and current", eq: "R = V/I", in: { V: V(), I: ["current", "A", 1e-12, 1e5] }, out: ["resistance", "ohm"], idea: "Resistance is the volts needed for each amp." },
  charge: { title: "Charge from current and time", eq: "Q = I*t", in: { I: Ic, t }, out: ["charge", "C"], idea: "Current is the charge passing each second." },
  series: {
    title: "Two resistors in series",
    eq: "Rs = R1+R2",
    in: { R1: R("first resistance"), R2: R("second resistance") },
    out: ["total resistance", "ohm"],
    idea: "In series the same current goes through both, so the resistances add.",
  },
  parallel: {
    title: "Two resistors in parallel",
    eq: "Rp = 1/(1/R1+1/R2)",
    in: { R1: R("first resistance"), R2: R("second resistance") },
    out: ["total resistance", "ohm"],
    idea: "A second path lets more current through, so the total is less than either resistor alone.",
    slips: [["Rp = R1+R2", "this is the rule for series"], ["Rp = 1/R1+1/R2", "this is 1/R, so turn it over", "algebra"]],
    check: ({ R1, R2 }) => (R1 * R2) / (R1 + R2),
  },
  seriesCurrent: {
    title: "Current in a two-resistor series circuit",
    eq: "I = V/(R1+R2)",
    in: { V: V("battery voltage"), R1: R("first resistance"), R2: R("second resistance") },
    out: ["current", "A"],
    idea: "The current is the same everywhere in a series loop. Nothing is used up on the way round.",
  },
  dividerVoltage: {
    title: "Voltage across the second of two series resistors",
    eq: "V2 = V*R2/(R1+R2)",
    in: { V: V("battery voltage"), R2: R("second resistance"), R1: R("first resistance") },
    out: ["voltage across the second resistor", "V"],
    idea: "Series resistors share the battery voltage in proportion to their resistance.",
    check: ({ V, R1, R2 }) => V - (V / (R1 + R2)) * R1,
  },
  parallelCurrent: {
    title: "Total current from a battery with two parallel resistors",
    eq: "I = V/R1+V/R2",
    in: { V: V("battery voltage"), R1: R("first resistance"), R2: R("second resistance") },
    out: ["total current", "A"],
    idea: "Each branch gets the full battery voltage, and the branch currents add.",
  },
  power: { title: "Electrical power", eq: "P = V*I", in: { V: V(), I: Ic }, out: ["power", "W"], idea: "Each coulomb carries V joules, and I coulombs pass each second." },
  powerInResistor: {
    title: "Power in a resistor from its current",
    eq: "P = I^2*R",
    in: { I: Ic, R: R() },
    out: ["power", "W"],
    idea: "Twice the current means four times the heating.",
  },
  powerFromVoltage: { title: "Power in a resistor from its voltage", eq: "P = V^2/R", in: { V: V(), R: R() }, out: ["power", "W"], idea: "For a fixed voltage, a smaller resistance draws more power." },
  energy: { title: "Electrical energy", eq: "E = P*t", in: { P: ["power", "W", 0, 1e12], t }, out: ["energy", "J"], idea: "Energy is power multiplied by time." },
  terminalVoltage: {
    title: "Voltage of a real battery under load",
    eq: "V = emf-I*r",
    in: { emf: V("voltage with nothing connected"), I: Ic, r: ["internal resistance", "ohm", 0, 1e6] },
    out: ["voltage at the terminals", "V"],
    idea: "Some voltage is used inside the battery, and more is used when the current is larger.",
  },
  wireResistance: {
    title: "Resistance of a wire",
    eq: "R = rho*L/A",
    in: { rho: ["resistivity", "ohm*m", 1e-9, 1e6], L: ["length", "m", 1e-6, 1e7], A: ["cross-section area", "m^2", 1e-12, 10] },
    out: ["resistance", "ohm"],
    idea: "A longer wire resists more. A thicker wire resists less.",
  },
  capacitorCharge: { title: "Charge on a capacitor", eq: "Q = C*V", in: { C, V: V() }, out: ["charge", "C"], idea: "Capacitance is the charge stored for each volt." },
  capacitorEnergy: {
    title: "Energy in a capacitor",
    eq: "E = 1/2*C*V^2",
    in: { C, V: V() },
    out: ["energy", "J"],
    idea: "The voltage builds up as charge is added, so the average is half the final voltage.",
  },
  plateCapacitance: {
    title: "Capacitance of parallel plates",
    eq: "C = eps0*A/d",
    in: { A: ["plate area", "m^2", 1e-9, 1e4], d: ["plate separation", "m", 1e-9, 1] },
    use: ["eps0"],
    out: ["capacitance", "F"],
    idea: "Larger plates hold more charge. Closer plates hold more for each volt.",
  },
  rcTime: { title: "Time constant of a resistor and capacitor", eq: "tau = R*C", in: { R: R(), C }, out: ["time constant", "s"], idea: "A bigger resistor slows the flow, and a bigger capacitor needs more charge." },
  rcCharging: {
    title: "Capacitor voltage while charging",
    eq: "Vc = V*(1-exp(-t/(R*C)))",
    in: { V: V("battery voltage"), t, R: R(), C },
    out: ["capacitor voltage", "V"],
    idea: "The current falls as the capacitor fills, so the voltage rises quickly at first and then levels off.",
    check: ({ V, t, R, C }) => { const n = 4000, dt = t / n; let v = 0; for (let i = 0; i < n; i++) { const k1 = (V - v) / (R * C), k2 = (V - v - k1 * dt / 2) / (R * C); v += k2 * dt; } return t / (R * C) > 200 ? V : v; },
  },
});
