"use client";
import { useMemo, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { formatNumber, formatQuantity, parseQuantity, parseUnit, prettyUnit } from "@/lib/physics";
import { bounds, curve, graphSlider, type GraphView as View } from "@/lib/lesson/views";
import { smooth } from "./paint";
import { useSize } from "./sim-view";

export const SKETCH_POINTS = 7;
const M = { l: 58, r: 16, t: 14, b: 46 };

/** Round numbers for an axis. */
export function ticks(lo: number, hi: number, n = 5): number[] {
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw)!;
  const out = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-6 ? 0 : v);
  return out;
}

type AxisSpec = { label: string; unit: string; lo: number; hi: number };
/** Axes in SVG. `lo` and `hi` are already in the shown unit. */
export function Axes({ w, h, x, y, children, blankY }: { w: number; h: number; x: AxisSpec; y: AxisSpec; children: (X: (v: number) => number, Y: (v: number) => number) => React.ReactNode; blankY?: boolean }) {
  const X = (v: number) => M.l + ((v - x.lo) / (x.hi - x.lo)) * (w - M.l - M.r), Y = (v: number) => h - M.b - ((v - y.lo) / (y.hi - y.lo)) * (h - M.t - M.b);
  const xt = ticks(x.lo, x.hi, w < 420 ? 4 : 6), yt = ticks(y.lo, y.hi);
  // Large and small values share one power of ten, shown in the axis title.
  const pow = (hi: number, lo: number) => { const e = Math.floor(Math.log10(Math.max(Math.abs(hi), Math.abs(lo)))); return e >= 4 || e <= -3 ? e : 0; };
  const px = pow(x.hi, x.lo), py = pow(y.hi, y.lo);
  const num = (v: number, e: number) => Number((v / 10 ** e).toPrecision(3)).toString().replace("-", "−");
  const title = (a: AxisSpec, e: number) => `${a.label}${a.unit || e ? ` (${e ? formatNumber(10 ** e, 1).replace("1×", "") + " " : ""}${prettyUnit(a.unit)})`.replace(" )", ")") : ""}`;
  return (
    <>
      {xt.map((v) => <g key={v}><line x1={X(v)} x2={X(v)} y1={M.t} y2={h - M.b} className="stroke-border" /><text x={X(v)} y={h - M.b + 18} textAnchor="middle" className="fill-muted-foreground text-[13px]">{num(v, px)}</text></g>)}
      {!blankY && yt.map((v) => <g key={v}><line x1={M.l} x2={w - M.r} y1={Y(v)} y2={Y(v)} className="stroke-border" /><text x={M.l - 8} y={Y(v) + 4} textAnchor="end" className="fill-muted-foreground text-[13px]">{num(v, py)}</text></g>)}
      <line x1={M.l} x2={M.l} y1={M.t} y2={h - M.b} className="stroke-muted-foreground" strokeWidth={1.5} />
      <line x1={M.l} x2={w - M.r} y1={Y(Math.max(y.lo, Math.min(y.hi, 0)))} y2={Y(Math.max(y.lo, Math.min(y.hi, 0)))} className="stroke-muted-foreground" strokeWidth={1.5} />
      <text x={(M.l + w - M.r) / 2} y={h - 8} textAnchor="middle" className="fill-foreground text-[14px]">{title(x, px)}</text>
      <text transform={`translate(15 ${(M.t + h - M.b) / 2}) rotate(-90)`} textAnchor="middle" className="fill-foreground text-[14px]">{title(y, blankY ? 0 : py)}</text>
      {children(X, Y)}
    </>
  );
}

export function GraphView({ view, reveal, sketch, onSketch }: { view: View; reveal: boolean; sketch?: number[]; onSketch?: (s: number[]) => void }) {
  const [box, w] = useSize<HTMLDivElement>();
  const [moved, setMoved] = useState<Record<string, number>>({});
  const c = useMemo(() => curve(view, moved), [view, moved]);
  const first = useMemo(() => curve(view), [view]);
  const h = Math.max(240, Math.min(400, w * 0.62));
  const xs = parseUnit(c.x.unit)!.scale, ys = parseUnit(c.y.unit)!.scale;
  const [lo, hi] = bounds(first.points.map((p) => p.y / ys));
  const x = { ...c.x, lo: view.from / xs, hi: view.to / xs }, y = { ...c.y, lo, hi };
  const pw = w - M.l - M.r, ph = h - M.t - M.b;
  const at = (i: number, v: number): [number, number] => [M.l + (pw * i) / (SKETCH_POINTS - 1), M.t + ph * (1 - v)];
  const ends = [c.points[0], c.points.at(-1)!].map((p) => formatQuantity(p.y, c.y.unit));
  const rising = c.points.at(-1)!.y - c.points[0].y;
  const text = reveal ? `Graph of ${c.y.label} against ${c.x.label}. It ${Math.abs(rising) < 1e-9 * Math.max(...c.points.map((p) => Math.abs(p.y))) || !rising ? "stays level" : rising > 0 ? "rises" : "falls"} from ${ends[0]} to ${ends[1]}.` : `Blank graph of ${c.y.label} against ${c.x.label}.`;
  return (
    <div className="space-y-4">
      <div ref={box} className="relative" style={{ height: h }}>
        {w > 0 && (
          <svg width={w} height={h} role="img" aria-label={text}>
            <defs><clipPath id={`clip-${view.id}`}><rect x={M.l} y={M.t} width={pw} height={ph} /></clipPath></defs>
            <Axes w={w} h={h} x={x} y={y} blankY={!reveal}>
              {(X, Y) => (
                <g clipPath={`url(#clip-${view.id})`} fill="none" strokeLinecap="round" strokeLinejoin="round">
                  {sketch && <polyline points={smooth(sketch.map((v, i) => at(i, v))).map((p) => p.join()).join(" ")} className="stroke-prediction" strokeWidth={2.5} strokeDasharray="7 6" />}
                  {reveal && <polyline points={c.points.map((p) => `${X(p.x / xs)},${Y(p.y / ys)}`).join(" ")} className="stroke-foreground" strokeWidth={2.5} />}
                </g>
              )}
            </Axes>
          </svg>
        )}
        {w > 0 && sketch && onSketch && sketch.map((v, i) => {
          const [px, py] = at(i, v);
          const write = (n: number) => onSketch(sketch.map((s, j) => (j === i ? Math.max(0, Math.min(1, n)) : s)));
          return (
            <div key={i} role="slider" tabIndex={0} aria-orientation="vertical" aria-label={`Your line, point ${i + 1} of ${SKETCH_POINTS}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)}
              className="absolute grid size-11 -translate-1/2 cursor-grab touch-none place-items-center rounded-full active:cursor-grabbing" style={{ left: px, top: py }}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); }}
              onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) write(1 - (e.clientY - box.current!.getBoundingClientRect().top - M.t) / ph); }}
              onKeyDown={(e) => { const d = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05 }[e.key]; if (d) { e.preventDefault(); write(v + d * (e.shiftKey ? 3 : 1)); } }}
            ><span className="size-4 rounded-full border-2 border-prediction bg-card" /></div>
          );
        })}
      </div>
      {reveal && sketch && <p className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground"><Key dash>Your sketch</Key><Key>Calculated</Key></p>}
      {reveal && view.sliders.length > 0 && (
        <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {view.sliders.map((k) => {
            const s = graphSlider(view, k), v = moved[k] ?? s.start, unit = parseQuantity(view.args[k])!.unit || s.unit;
            return (
              <div key={k}>
                <div className="mb-2 flex justify-between gap-3"><span className="text-sm text-muted-foreground">{s.label}</span><span className="font-medium tabular-nums">{formatQuantity(v, unit)}</span></div>
                <Slider min={s.min} max={s.max} step={(s.max - s.min) / 200} value={[v]} onValueChange={([n]) => setMoved({ ...moved, [k]: n })} aria-label={s.label} aria-valuetext={formatQuantity(v, unit)} />
              </div>
            );
          })}
        </div>
      )}
      <p className="sr-only" aria-live="polite">{text}</p>
    </div>
  );
}
export const Key = ({ dash, children }: { dash?: boolean; children: React.ReactNode }) => (
  <span className="inline-flex items-center gap-2"><svg width="28" height="6" aria-hidden><line x1="1" x2="27" y1="3" y2="3" strokeWidth="2.5" strokeDasharray={dash ? "6 5" : undefined} className={dash ? "stroke-prediction" : "stroke-foreground"} /></svg>{children}</span>
);
