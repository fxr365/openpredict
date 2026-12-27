// Answers worked out by hand from the wording of each question, without the engine. Each is [value, unit].
const k = 9.0e9, e = 1.6e-19, G = 6.67e-11, me = 9.11e-31, mp = 1.67e-27;
/** Snell's law with angles in degrees, solved for the angle after the boundary. */
const snell = (n1: number, deg: number, n2: number) => (Math.asin((n1 * Math.sin((deg * Math.PI) / 180)) / n2) * 180) / Math.PI;
export const WORKED: Record<string, Record<string, [number, string]>> = {
  "coulomb-text": {
    pq1: [(k * 3e-6 * 5e-6) / 0.25 ** 2, "N"],
    pq2: [(k * 4e-6 * 7e-6) / 0.12 ** 2, "N"],
    pq3: [(k * 2e-6 * 2e-9) / 0.05 ** 2, "N"],
    pq4: [(k * ((1.8 * 0.2 ** 2) / (k * 5e-6)) * 2e-6) / 0.1 ** 2, "N"],
    cq4: [5e12 * e, "C"],
    mq3: [7e-6, "C"],
  },
  "orbits-topic": {
    pq1: [(G * 5.97e24 * 350) / 6.77e6 ** 2, "N"],
    pq2: [(G * 7.35e22 * 250) / 1.837e6 ** 2, "N"],
    // T = 2πr/v and v² = GM/r give v = (2πGM/T)^(1/3).
    pq3: [Math.cbrt((2 * Math.PI * G * 5.97e24) / 43200), "m/s"],
    pq5: [(G * 5.97e24) / 4.217e7 ** 2, "N/kg"],
  },
  "gravity-topic": {
    // W = GMm/r², with r measured from the planet's centre.
    pq1: [(G * 5.98e24 * 65) / (6.38e6 + 6e5) ** 2, "N"],
    pq2: [(G * 6.42e23 * 25) / (3.39e6 + 2e5) ** 2, "N"],
    pq3: [(G * 5.98e24 * 2500) / (6.38e6 + 3.58e7) ** 2, "N"],
    pq5: [(G * 5.98e24 * 4) / (6.38e6 + 3e4) ** 2, "N"],
  },
  "refraction-photo": {
    pq1: [snell(1, 35, 1.52), "deg"],
    pq2: [snell(1, 50, 1.31), "deg"],
    // n sin θ is the same in every flat layer, so the oil in between makes no difference.
    pq3: [snell(1, 55, 1.33), "deg"],
    pq5: [(Math.asin(1 / 1.49) * 180) / Math.PI, "deg"],
    mq3: [1.45, ""],
  },
};
