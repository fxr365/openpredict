"use client";
import { getData } from "@/data";
import type { View } from "@/lib/lesson/schema";
import { formatNumber, prettyUnit } from "@/lib/physics";
import { PatternPlot } from "./experiment-view";

/** Printed as the source prints it, unless it needs a power of ten. */
const shown = (v: number) => (v < 1e7 ? v.toLocaleString("en", { maximumFractionDigits: 6 }) : formatNumber(v, 4));

/** A real data set with its source, and axes for finding the pattern in it. */
export function DataView({ view }: { view: Extract<View, { kind: "data" }> }) {
  const d = getData(view.dataset)!, [x, y] = [view.x, view.y].map((k) => d.columns.find((c) => c.key === k)!);
  return (
    <div className="space-y-5">
      <div className="max-h-104 overflow-auto" tabIndex={0} role="region" aria-label={d.title}>
        <table className="w-full text-left text-base tabular-nums">
          <caption className="mb-2 text-left font-medium">{d.title}</caption>
          <thead className="text-sm text-muted-foreground"><tr><th className="py-1.5 pr-4 font-medium">Name</th>{[x, y].map((c) => <th key={c.key} className="py-1.5 pr-4 font-medium">{c.label} ({c.says ?? prettyUnit(c.unit)})</th>)}</tr></thead>
          <tbody>{d.rows.map((r) => <tr key={r.name} className="border-t"><td className="py-1.5 pr-4">{r.name}</td>{[x, y].map((c) => <td key={c.key} className="py-1.5 pr-4">{shown(r.values[c.key])}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <PatternPlot rows={d.rows.map((r) => ({ x: r.values[x.key], y: r.values[y.key], name: r.name }))} x={{ label: x.label, unit: x.says ?? x.unit }} y={{ label: y.label, unit: y.says ?? y.unit }} squareY />
      <p className="text-sm text-muted-foreground">Real measurements from <a className="underline underline-offset-4" href={d.url} target="_blank" rel="noreferrer">{d.source}</a>. {d.licence}{d.note && ` ${d.note}`}</p>
    </div>
  );
}
