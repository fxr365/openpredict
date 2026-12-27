// Real measurements. Each set was copied from the page it names and checked against a law it should follow (data/data.test.ts).
export type DataSet = {
  id: string;
  title: string;
  /** For the lesson maker: when to use it. */
  use: string;
  source: string;
  url: string;
  licence: string;
  read: string;
  /** `says` is the everyday name for the unit, when it has one. */
  columns: { key: string; label: string; unit: string; says?: string }[];
  rows: { name: string; values: Record<string, number> }[];
  note?: string;
};
const table = (keys: string[], rows: [string, ...number[]][]) => rows.map(([name, ...v]) => ({ name, values: Object.fromEntries(keys.map((k, i) => [k, v[i]])) }));
const NASA = "NASA content is generally not under copyright in the United States and may be used for education. NASA is named as the source and doesn't endorse this site.";

export const DATA: DataSet[] = [
  {
    id: "planets", title: "The eight planets",
    use: "Kepler's third law, orbital speed against distance, surface gravity and escape speed of the planets",
    source: "NASA Planetary Fact Sheet, NSSDCA", url: "https://nssdc.gsfc.nasa.gov/planetary/factsheet/", licence: NASA, read: "2026-12-26",
    columns: [{ key: "r", label: "Distance from the Sun", unit: "Gm", says: "million km" }, { key: "T", label: "Orbital period", unit: "d", says: "days" }, { key: "v", label: "Orbital speed", unit: "km/s" }, { key: "M", label: "Mass", unit: "kg" }, { key: "R", label: "Radius at the equator", unit: "km" }, { key: "g", label: "Gravity at the surface", unit: "m/s^2" }, { key: "ve", label: "Escape speed", unit: "km/s" }],
    rows: table(["r", "T", "v", "M", "R", "g", "ve"], [
      ["Mercury", 57.9, 88, 47.4, 0.33e24, 2439.5, 3.7, 4.3],
      ["Venus", 108.2, 224.7, 35, 4.87e24, 6052, 8.9, 10.4],
      ["Earth", 149.6, 365.2, 29.8, 5.97e24, 6378, 9.8, 11.2],
      ["Mars", 228, 687, 24.1, 0.642e24, 3396, 3.7, 5],
      ["Jupiter", 778.5, 4331, 13.1, 1898e24, 71492, 23.1, 59.5],
      ["Saturn", 1432, 10747, 9.7, 568e24, 60268, 9, 35.5],
      ["Uranus", 2867, 30589, 6.8, 86.8e24, 25559, 8.7, 21.3],
      ["Neptune", 4515, 59800, 5.4, 102e24, 24764, 11, 23.5],
    ]),
    note: "Radius is half the diameter printed on the page. The gravity values for spinning planets include the effect of the spin.",
  },
  {
    id: "jupiter-moons", title: "Jupiter's four largest moons",
    use: "Kepler's third law for a planet other than the Sun, or finding Jupiter's mass from its moons",
    source: "NASA Jovian Satellite Fact Sheet, NSSDCA", url: "https://nssdc.gsfc.nasa.gov/planetary/factsheet/joviansatfact.html", licence: NASA, read: "2026-12-26",
    columns: [{ key: "r", label: "Distance from Jupiter's centre", unit: "km" }, { key: "T", label: "Orbital period", unit: "d", says: "days" }, { key: "M", label: "Mass", unit: "kg" }, { key: "R", label: "Radius", unit: "km" }],
    rows: table(["r", "T", "M", "R"], [
      ["Io", 421800, 1.769138, 893.2e20, 1821.5],
      ["Europa", 671100, 3.551181, 480e20, 1560.8],
      ["Ganymede", 1070400, 7.154553, 1481.9e20, 2631.2],
      ["Callisto", 1882700, 16.689017, 1075.9e20, 2410.3],
    ]),
  },
];
export const getData = (id: string) => DATA.find((d) => d.id === id);

/** The power linking two columns, from a straight-line fit of their logs, or null if one power doesn't fit well. */
export function dataPower(d: DataSet, x: string, y: string): number | null {
  const p = d.rows.map((r) => [Math.log(r.values[x]), Math.log(r.values[y])]).filter((q) => q.every(Number.isFinite)), n = p.length;
  const mx = p.reduce((s, q) => s + q[0], 0) / n, my = p.reduce((s, q) => s + q[1], 0) / n;
  const sxy = p.reduce((s, q) => s + (q[0] - mx) * (q[1] - my), 0), sxx = p.reduce((s, q) => s + (q[0] - mx) ** 2, 0), syy = p.reduce((s, q) => s + (q[1] - my) ** 2, 0);
  const slope = sxy / sxx;
  return n >= 4 && sxy ** 2 / (sxx * syy) > 0.999 ? slope : null;
}
