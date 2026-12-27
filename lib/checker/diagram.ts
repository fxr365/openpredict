// Checks force arrows from their data, never from an image.

export type Arrow = { name: string; angle: number; size?: number };
export type ArrowIssue = { kind: "missing" | "extra" | "reversed" | "direction" | "length"; name: string; message: string };

const turn = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

export function checkArrows(drawn: Arrow[], expected: Arrow[], opts: { lengths?: boolean; tolerance?: number } = {}): ArrowIssue[] {
  const tol = opts.tolerance ?? 20;
  const issues: ArrowIssue[] = [];
  for (const e of expected) {
    const d = drawn.find((x) => x.name === e.name);
    if (!d) { issues.push({ kind: "missing", name: e.name, message: `There's no arrow for ${e.name}.` }); continue; }
    const off = turn(d.angle, e.angle);
    if (off > 180 - tol) issues.push({ kind: "reversed", name: e.name, message: `The arrow for ${e.name} points the opposite way.` });
    else if (off > tol) issues.push({ kind: "direction", name: e.name, message: `The arrow for ${e.name} needs a different direction.` });
  }
  for (const d of drawn) if (!expected.some((e) => e.name === d.name)) issues.push({ kind: "extra", name: d.name, message: `${d.name[0].toUpperCase()}${d.name.slice(1)} doesn't act on this object. Which other object would be causing it?` });
  if (opts.lengths && !issues.length) {
    const pairs = expected.map((e) => ({ e, d: drawn.find((x) => x.name === e.name)! })).filter((p) => p.e.size && p.d.size);
    const base = pairs[0];
    for (const p of pairs.slice(1)) {
      const want = p.e.size! / base.e.size!, got = p.d.size! / base.d.size!;
      if (got / want > 1.35 || want / got > 1.35)
        issues.push({ kind: "length", name: p.e.name, message: Math.abs(want - 1) < 0.05 ? `The arrows for ${base.e.name} and ${p.e.name} should be the same length.` : `Compare the lengths of the arrows for ${base.e.name} and ${p.e.name}.` });
    }
  }
  return issues;
}
