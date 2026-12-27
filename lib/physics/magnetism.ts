import { defineArea } from "./engine";

type I = [string, string, number, number];
const B = (label = "magnetic field"): I => [label, "T", 0, 100];
const q: I = ["size of the charge", "C", 1e-19, 1];
const v: I = ["speed", "m/s", 0, 3e7];
const m: I = ["mass", "kg", 1e-31, 10];
const theta = (label: string): I => [label, "rad", 0, Math.PI];
const cur = (label = "current"): I => [label, "A", 0, 1e6];

export const magnetism = defineArea("magnetism", {
  forceOnCharge: {
    title: "Magnetic force on a moving charge",
    eq: "FM = q*v*B*sin(theta)",
    in: { q, v, B: B(), theta: theta("angle between the velocity and the field") },
    out: ["magnetic force", "N"],
    idea: "The force needs motion across the field. A charge at rest, or moving along the field, feels nothing.",
  },
  circleRadius: {
    title: "Radius of a charge's circle in a magnetic field",
    eq: "r = m*v/(q*B)",
    in: { m, v, q, B: ["magnetic field", "T", 1e-9, 100] },
    out: ["radius", "m"],
    idea: "The magnetic force always points sideways, so it turns the charge without changing its speed.",
    check: ({ m, v, q, B }) => (v === 0 ? 0 : (m * v * v) / (q * v * B)),
  },
  circlePeriod: {
    title: "Time for one circle in a magnetic field",
    eq: "T = 2*pi*m/(q*B)",
    in: { m, q, B: ["magnetic field", "T", 1e-9, 100] },
    out: ["period", "s"],
    idea: "Faster charges go round bigger circles, so the time for one turn doesn't depend on speed.",
  },
  velocitySelector: {
    title: "Speed that passes straight through crossed fields",
    eq: "v = E/B",
    in: { E: ["electric field", "N/C", 0, 1e9], B: ["magnetic field", "T", 1e-9, 100] },
    out: ["speed", "m/s"],
    idea: "At one speed the electric and magnetic forces cancel. The charge and mass don't matter.",
  },
  forceOnWire: {
    title: "Magnetic force on a wire",
    eq: "F = B*I*L*sin(theta)",
    in: { B: B(), I: cur(), L: ["length in the field", "m", 0, 1e5], theta: theta("angle between the wire and the field") },
    out: ["force", "N"],
    idea: "The field pushes on every moving charge in the wire, and those pushes add up along its length.",
  },
  fieldOfWire: {
    title: "Magnetic field near a long straight wire",
    eq: "B = mu0*I/(2*pi*r)",
    in: { I: cur(), r: ["distance from the wire", "m", 1e-6, 1e4] },
    use: ["mu0"],
    out: ["magnetic field", "T"],
    idea: "The field circles the wire and falls with 1/r.",
  },
  fieldInSolenoid: {
    title: "Magnetic field inside a long coil",
    eq: "B = mu0*N*I/L",
    in: { N: ["number of turns", "", 1, 1e7], I: cur(), L: ["coil length", "m", 1e-3, 1e3] },
    use: ["mu0"],
    out: ["magnetic field", "T"],
    idea: "The fields of all the turns add up inside. What matters is the turns per metre.",
  },
  forceBetweenWires: {
    title: "Force between two parallel wires",
    eq: "F = mu0*I1*I2*L/(2*pi*r)",
    in: { I1: cur("first current"), I2: cur("second current"), L: ["length", "m", 0, 1e5], r: ["distance between wires", "m", 1e-6, 1e3] },
    use: ["mu0"],
    out: ["force", "N"],
    idea: "Each wire sits in the other's field. Currents in the same direction attract.",
  },
  flux: {
    title: "Magnetic flux through a loop",
    eq: "Phi = B*A*cos(theta)",
    in: { B: B(), A: ["loop area", "m^2", 0, 1e4], theta: theta("angle between the field and the loop's normal") },
    out: ["magnetic flux", "Wb"],
    idea: "Flux measures how much field passes through the loop.",
  },
  inducedVoltage: {
    title: "Voltage from changing flux",
    eq: "emf = N*dPhi/t",
    in: { N: ["number of turns", "", 1, 1e7], dPhi: ["change in flux", "Wb", 0, 1e4], t: ["time", "s", 1e-9, 1e6] },
    out: ["size of the induced voltage", "V"],
    idea: "A steady flux gives nothing. Only a change in flux makes a voltage.",
  },
  movingRod: {
    title: "Voltage across a moving rod",
    eq: "emf = B*L*v",
    in: { B: B(), L: ["rod length", "m", 0, 1e3], v: ["speed across the field", "m/s", 0, 1e5] },
    out: ["induced voltage", "V"],
    idea: "Moving the rod carries its charges across the field, which pushes them toward one end.",
  },
  transformer: {
    title: "Transformer output voltage",
    eq: "Vs = Vp*Ns/Np",
    in: { Vp: ["input voltage", "V", 0, 1e7], Ns: ["output turns", "", 1, 1e7], Np: ["input turns", "", 1, 1e7] },
    out: ["output voltage", "V"],
    idea: "The same changing flux passes through every turn, so the voltages follow the turns.",
  },
});
