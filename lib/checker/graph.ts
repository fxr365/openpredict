// Compares the shape of a sketched graph with the calculated curve.

export type Pt = { x: number; y: number };

const at = (pts: Pt[], x: number) => {
  const i = pts.findIndex((p) => p.x >= x);
  if (i <= 0) return pts[i === 0 ? 0 : pts.length - 1].y;
  const a = pts[i - 1], b = pts[i];
  return b.x === a.x ? b.y : a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
};
const sample = (pts: Pt[], n: number) => Array.from({ length: n + 1 }, (_, i) => at(pts, i / n));
const trend = (d: number) => (Math.abs(d) < 0.04 ? 0 : Math.sign(d));

/** Both curves use 0–1 on each axis of the same picture. */
export function checkSketch(drawn: Pt[], truth: Pt[]): { right: boolean; message: string } {
  const pts = [...drawn].sort((a, b) => a.x - b.x);
  if (pts.length < 2 || pts.at(-1)!.x - pts[0].x < 0.6) return { right: false, message: "Draw the line across the whole graph." };
  const n = 12, d = sample(pts, n), t = sample(truth, n);
  const error = d.reduce((s, y, i) => s + Math.abs(y - t[i]), 0) / (n + 1);
  const dTrend = trend(d[n] - d[0]), tTrend = trend(t[n] - t[0]);
  if (dTrend !== tTrend) return { right: false, message: `Your line ${["falls", "stays level", "rises"][dTrend + 1]} overall. Think about what happens to the quantity as you move right.` };
  const bend = (y: number[]) => { const m = y[n / 2] - (y[0] + y[n]) / 2; return Math.abs(m) < 0.05 ? 0 : Math.sign(m); };
  if (bend(d) !== bend(t)) {
    const say = bend(t) === 0 ? "This one is a straight line." : bend(d) === 0 ? "You drew a straight line, but the change isn't steady." : "The steep part is at the other end.";
    return { right: false, message: `The direction is right. ${say}` };
  }
  return error < 0.16 ? { right: true, message: "The shape matches the calculated curve." } : { right: false, message: "The shape is close. Compare the starting and finishing heights." };
}
