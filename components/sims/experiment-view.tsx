"use client";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatNumber, parseUnit, prettyUnit } from "@/lib/physics";
import type { View } from "@/lib/lesson/schema";
import { lowerFirst } from "@/lib/lesson/text";
import { getTemplate, noisy, read, type Settings } from "@/lib/sims";
import { cn } from "cn";
import { Axes } from "./graph-view";
import { showSetting, SimView, useSize } from "./sim-view";

type Experiment = Extract<View, { kind: "experiment" }>;
export type Reading = { x: number; y: number };
const SHAPES: { key: string; name: (x: string) => string; f: (x: number) => number }[] = [
  { key: "x", name: (x) => x, f: (x) => x },
  { key: "x2", name: (x) => `${x}²`, f: (x) => x * x },
  { key: "1/x", name: (x) => `1/${x}`, f: (x) => 1 / x },
  { key: "1/x2", name: (x) => `1/${x}²`, f: (x) => 1 / (x * x) },
];
const POWERS = { x: 1, x2: 2, "1/x": -1, "1/x2": -2, x3: 3 } as Record<string, number>;
const raised = (unit: string, n: number): string => (unit === "" ? "" : n === -1 && unit.includes(" ") ? `1/(${unit})` : n < 0 ? `1/${raised(unit, -n)}` : n === 1 ? unit : `${unit.includes(" ") ? `(${unit})` : unit}${{ 2: "²", 3: "³" }[n]}`);

/** Points on axes the learner can reshape to look for a straight line. */
export function PatternPlot({ rows, x, y, spread, squareY }: { rows: (Reading & { name?: string })[]; x: { label: string; unit: string }; y: { label: string; unit: string }; spread?: number; squareY?: boolean }) {
  const shapes = squareY ? [...SHAPES, { key: "x3", name: (n: string) => `${n}³`, f: (v: number) => v ** 3 }] : SHAPES;
  const [shape, setShape] = useState(SHAPES[0]);
  const [square, setSquare] = useState(false);
  const [box, w] = useSize<HTMLDivElement>();
  const pts = rows.map((r) => ({ x: shape.f(r.x), y: square ? r.y * r.y : r.y, name: r.name })).filter((q) => Number.isFinite(q.x)), h = 280;
  const top = { x: Math.max(...pts.map((q) => q.x), 1e-30) * 1.1, y: Math.max(...pts.map((q) => q.y), 0) * 1.15, low: Math.min(...pts.map((q) => q.y), 0) * 1.15 };
  const chip = (on: boolean) => cn("min-h-9 rounded-full border px-3.5 text-base", on ? "border-primary bg-secondary" : "border-input");
  return (
    <div ref={box}>
      <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Plot against">
        <span className="text-sm text-muted-foreground">Plot against</span>
        {shapes.map((s) => <button key={s.key} type="button" aria-pressed={s.key === shape.key} onClick={() => setShape(s)} className={chip(s.key === shape.key)}>{s.name("x")}</button>)}
        {squareY && <button type="button" aria-pressed={square} onClick={() => setSquare(!square)} className={chip(square)}>Square y</button>}
        <span className="text-sm text-muted-foreground">where x is {lowerFirst(x.label)}{squareY && ` and y is ${lowerFirst(y.label)}`}. A straight line through zero shows the pattern.</span>
      </div>
      {w > 0 && (
        <svg width={w} height={h} role="img" aria-label={`Plot of ${rows.length} readings of ${y.label} against ${shape.name(x.label)}`}>
          <Axes w={w} h={h} x={{ label: shape.name(lowerFirst(x.label)), unit: raised(prettyUnit(x.unit), POWERS[shape.key]), lo: 0, hi: top.x }} y={{ label: square ? `${y.label}²` : y.label, unit: square ? raised(prettyUnit(y.unit), 2) : y.unit, lo: top.low, hi: top.y || 1 }}>
            {(X, Y) => pts.map((q, i) => (
              <g key={i} className="stroke-foreground">
                {spread && <line x1={X(q.x)} x2={X(q.x)} y1={Y(q.y * (1 + spread))} y2={Y(q.y * (1 - spread))} strokeWidth={1.5} />}
                <circle cx={X(q.x)} cy={Y(q.y)} r={4.5} className="fill-foreground">{q.name && <title>{q.name}</title>}</circle>
              </g>
            ))}
          </Axes>
        </svg>
      )}
    </div>
  );
}

/** The learner changes one thing, takes readings and looks for the pattern. */
export function ExperimentView({ view }: { view: Experiment }) {
  const t = getTemplate(view.template)!;
  const [settings, setSettings] = useState<Settings>(view.settings);
  const [change, setChange] = useState(view.change[0]);
  const [rows, setRows] = useState<Reading[]>([]);
  const p = t.params[change], out = t.readouts[view.measure], outScale = parseUnit(out.unit)!.scale;
  // Some readings are found by turning a control until something happens. The picture then shows that control where it ended up.
  const found = view.change.includes(out.found ?? "") ? undefined : out.found, start = found ? { [found]: view.settings[found] } : {};
  const take = () => { const y = Number((noisy(read(t, view.measure, settings), view.spread) / outScale).toPrecision(3)); setRows((r) => [...r, { x: settings[change], y }]); if (found) setSettings({ ...settings, [found]: y }); };
  const fixed = Object.entries(t.params).filter(([k, q]) => k !== change && k !== found && !["x", "y"].includes(k) && !q.options);
  const unit = prettyUnit(p.unit);
  return (
    <div className="space-y-5">
      <SimView template={view.template} settings={settings} onSettings={(s) => setSettings({ ...s, ...start })} controls={[change]} show={[]} reveal={false} hidden={view.hidden} />
      {view.change.length > 1 && (
        <fieldset disabled={rows.length > 0}>
          <legend className="mb-1.5 text-sm text-muted-foreground">What will you change?{rows.length > 0 && " Clear the readings to choose again."}</legend>
          <div className="flex flex-wrap gap-2">{view.change.map((k) => <button key={k} type="button" aria-pressed={k === change} onClick={() => setChange(k)} className={cn("min-h-10 rounded-full border px-4 disabled:opacity-60", k === change ? "border-primary bg-secondary" : "border-input")}>{t.params[k].label}</button>)}</div>
        </fieldset>
      )}
      <p className="text-sm text-muted-foreground">Kept the same: {fixed.map(([k, q]) => `${q.label.toLowerCase()} ${k === view.hidden ? "(hidden)" : showSetting(q, settings[k])}`).join(", ") || "everything else"}.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={take} disabled={rows.length >= 24}>Take a reading</Button>
        {rows.length > 0 && <Button variant="ghost" onClick={() => { setRows([]); setSettings({ ...settings, ...start }); }}><Trash2 />Clear</Button>}
        <span className="text-sm text-muted-foreground">Simulated readings, each with a spread of about {formatNumber(view.spread * 100, 1)}%</span>
      </div>
      {rows.length > 0 && (
        <div className="max-h-56 overflow-auto rounded-xl" tabIndex={0} aria-label="Readings">
          <table className="w-full text-left text-base tabular-nums">
            <thead className="sticky top-0 bg-card text-sm text-muted-foreground"><tr><th className="py-1.5 pr-4 font-medium">{p.label} ({unit})</th><th className="py-1.5 font-medium">{out.label} ({prettyUnit(out.unit)})</th></tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i} className="border-t"><td className="py-1.5 pr-4">{formatNumber(r.x, 3)}</td><td className="py-1.5">{formatNumber(r.y, 3)}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      <div hidden={rows.length < 2}>
        {rows.length >= 2 && (
          <PatternPlot rows={rows} x={{ label: p.label, unit: p.unit }} y={{ label: out.label, unit: out.unit }} spread={view.spread} />
        )}
      </div>
    </div>
  );
}
