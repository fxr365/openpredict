"use client";
import { formatNumber, prettyUnit } from "@/lib/physics";
import type { Arrow } from "@/lib/checker/diagram";
import type { View } from "@/lib/lesson/schema";
import { useSize } from "./sim-view";

type Forces = Extract<View, { kind: "forces" }>;
type Vectors = Extract<View, { kind: "vectors" }>;
const rad = (a: number) => (a * Math.PI) / 180;

/** Breaks a name into lines of about n characters. */
const wrap = (t: string, n: number) => t.split(" ").reduce<string[]>((a, w) => (a.length && `${a.at(-1)} ${w}`.length <= n ? [...a.slice(0, -1), `${a.at(-1)} ${w}`] : [...a, w]), []);
const CHAR = 7.6;

function Shaft({ x, y, w, angle, L, name, label, dash, className = "text-foreground" }: { x: number; y: number; /** width of the drawing */ w: number; angle: number; L: number; name: string; label?: string; dash?: boolean; className?: string }) {
  const ux = Math.cos(rad(angle)), uy = -Math.sin(rad(angle)), X = x + ux * L, Y = y + uy * L, h = Math.min(12, L * 0.5);
  const side = Math.abs(ux) < 0.35, right = side || ux > 0, past = (right ? w - X : X) - 14;
  // A label sits past the tip when there is room. If not, it wraps, and beside a level arrow it moves above the shaft.
  const fits = (name.length + (label ? label.length + 1 : 0)) * CHAR <= past, over = !fits && Math.abs(uy) < 0.35;
  const lines = fits ? [] : [...wrap(name, Math.max(9, (over ? (right ? w - x : x) - 40 : past) / CHAR)), ...(label ? [label] : [])];
  const tx = over ? x + (right ? 32 : -32) : X + (side ? 10 : ux * 10), ty = over ? y - 14 - (lines.length - 1) * 18 : Y + (side ? uy * 4 + 5 : uy * 14 + 5) - (uy < 0 ? (lines.length - 1) * 18 : 0);
  return (
    <g className={className} fill="currentColor" stroke="currentColor">
      <line x1={x} y1={y} x2={X - ux * h * 0.8} y2={Y - uy * h * 0.8} strokeWidth={3} strokeLinecap="round" strokeDasharray={dash ? "7 6" : undefined} />
      <polygon stroke="none" points={`${X},${Y} ${X - ux * h - uy * h * 0.5},${Y - uy * h + ux * h * 0.5} ${X - ux * h + uy * h * 0.5},${Y - uy * h - ux * h * 0.5}`} />
      <text stroke="none" x={tx} y={fits ? Y + (side ? uy * 4 + 5 : uy * 14 + 5) : ty} textAnchor={right ? "start" : "end"} className="text-[14px] font-medium">
        {fits ? <>{name}{label ? <tspan className="fill-muted-foreground font-normal" dx={6}>{label}</tspan> : null}</> : lines.map((t, i) => <tspan key={i} x={tx} dy={i ? 18 : 0} className={label && i === lines.length - 1 ? "fill-muted-foreground font-normal" : undefined}>{t}</tspan>)}
      </text>
    </g>
  );
}

/** Forces on one object. With `onDraw`, the learner builds it: pick a force, then drag or turn its arrow. */
export function ForcesView({ view, drawn, onDraw, reveal }: { view: Forces; drawn?: Arrow[]; onDraw?: (a: Arrow[]) => void; reveal: boolean }) {
  const [box, w] = useSize<HTMLDivElement>();
  const h = Math.max(280, Math.min(380, w * 0.62)), cx = w / 2, cy = h / 2, max = Math.min(h * 0.36, w * 0.28);
  const top = Math.max(...view.forces.map((f) => f.size));
  const names = [...view.forces.map((f) => f.name), ...view.distractors].sort();
  const describe = (a: Arrow[]) => a.map((f) => `${f.name} pointing ${compass(f.angle)}`).join(", ") || "none";
  const put = (name: string, v: Partial<Arrow>) => onDraw?.(drawn!.map((a) => (a.name === name ? { ...a, ...v } : a)));
  return (
    <div className="space-y-4">
      <div ref={box} className="relative" style={{ height: h }}>
        {w > 0 && (
          <svg width={w} height={h} role="img" aria-label={`Forces on ${view.object}. ${reveal ? describe(view.forces) : `You have drawn: ${describe(drawn ?? [])}`}`}>
            {reveal && view.forces.map((f) => <Shaft key={f.name} w={w} x={cx} y={cy} angle={f.angle} L={Math.max(26, (f.size / top) * max)} name={f.name} label={f.label} />)}
            {drawn?.map((a) => <Shaft key={a.name} w={w} x={cx} y={cy} angle={a.angle} L={a.size! * max} name={reveal ? "" : a.name} dash className="text-prediction" />)}
            {view.shape === "block" ? <rect x={cx - 26} y={cy - 18} width={52} height={36} rx={6} className="fill-secondary stroke-muted-foreground" strokeWidth={2} /> : <circle cx={cx} cy={cy} r={view.shape === "drop" ? 14 : 10} className="fill-secondary stroke-muted-foreground" strokeWidth={2} />}
          </svg>
        )}
        {w > 0 && onDraw && drawn?.map((a) => (
          <div key={a.name} role="slider" tabIndex={0} aria-label={`${a.name}: arrows left and right turn it, up and down change its length`} aria-valuenow={Math.round(a.angle)} aria-valuemin={0} aria-valuemax={359} aria-valuetext={`${compass(a.angle)}, length ${Math.round(a.size! * 100)}%`}
            className="absolute grid size-11 -translate-1/2 cursor-grab touch-none place-items-center rounded-full" style={{ left: cx + Math.cos(rad(a.angle)) * a.size! * max, top: cy - Math.sin(rad(a.angle)) * a.size! * max }}
            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
            onPointerMove={(e) => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
              const r = box.current!.getBoundingClientRect(), dx = e.clientX - r.left - cx, dy = cy - (e.clientY - r.top);
              const raw = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360, near = Math.round(raw / 90) * 90;
              put(a.name, { angle: Math.abs(raw - near) < 6 ? near % 360 : raw, size: Math.max(0.2, Math.min(1.15, Math.hypot(dx, dy) / max)) });
            }}
            onKeyDown={(e) => {
              const t = { ArrowLeft: 15, ArrowRight: -15 }[e.key], s = { ArrowUp: 0.1, ArrowDown: -0.1 }[e.key];
              if (t) put(a.name, { angle: (a.angle + t + 360) % 360 });
              else if (s) put(a.name, { size: Math.max(0.2, Math.min(1.15, a.size! + s)) });
              else return;
              e.preventDefault();
            }}
          ><span className="size-4 rounded-full border-2 border-prediction bg-card" /></div>
        ))}
      </div>
      {onDraw && (
        <fieldset>
          <legend className="mb-2 text-sm text-muted-foreground">Choose each force that acts on {view.object}. Then drag its arrow.</legend>
          <div className="flex flex-wrap gap-2">
            {names.map((n) => {
              const on = drawn!.some((a) => a.name === n);
              return <button key={n} type="button" aria-pressed={on} onClick={() => onDraw(on ? drawn!.filter((a) => a.name !== n) : [...drawn!, { name: n, angle: 45 + drawn!.length * 70, size: 0.6 }])} className={`min-h-10 rounded-full border px-4 text-base transition-colors ${on ? "border-primary bg-secondary" : "border-input hover:bg-secondary"}`}>{n}</button>;
            })}
          </div>
        </fieldset>
      )}
    </div>
  );
}
const compass = (a: number) => ["right", "up and right", "up", "up and left", "left", "down and left", "down", "down and right"][Math.round((((a % 360) + 360) % 360) / 45) % 8];

/** Vectors drawn tip to tail, with their sum. */
export function VectorsView({ view }: { view: Vectors }) {
  const [box, w] = useSize<HTMLDivElement>();
  const h = Math.max(260, Math.min(360, w * 0.6));
  let x = 0, y = 0;
  const pts = [{ x, y }, ...view.vectors.map((v) => { x += v.size * Math.cos(rad(v.angle)); y += v.size * Math.sin(rad(v.angle)); return { x, y }; })];
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), dx = Math.max(...xs) - Math.min(...xs) || 1, dy = Math.max(...ys) - Math.min(...ys) || 1;
  const k = Math.min((w - 220) / dx, (h - 90) / dy), ox = (w - dx * k) / 2 - Math.min(...xs) * k, oy = (h + dy * k) / 2 + Math.min(...ys) * k;
  const R = Math.hypot(x, y), ang = (Math.atan2(y, x) * 180) / Math.PI;
  const biggest = Math.max(...view.vectors.map((v) => v.size));
  const units = view.vectors[0].label?.match(/^[-\d.×x*^⁻⁰-⁹¹²³e+ ]+/)?.[0];
  const perUnit = units ? view.vectors[0].size / (Number.parseFloat(units) || 1) : 1;
  const sum = R < biggest * 1e-3 ? "zero: they cancel" : `${formatNumber(R / perUnit, 3)} ${prettyUnit(view.unit)}`;
  return (
    <div ref={box} style={{ height: h }}>
      {w > 0 && (
        <svg width={w} height={h} role="img" aria-label={`${view.vectors.map((v) => `${v.name}, ${v.label ?? ""}, pointing ${compass(v.angle)}`).join("; ")}. Together: ${sum}${R < biggest * 1e-3 ? "" : `, pointing ${compass(ang)}`}.`}>
          {view.vectors.map((v, i) => <Shaft key={v.name} w={w} x={ox + pts[i].x * k} y={oy - pts[i].y * k} angle={v.angle} L={v.size * k} name={v.name} label={v.label} className="text-muted-foreground" />)}
          {R > biggest * 1e-3 && <Shaft w={w} x={ox} y={oy + 5} angle={ang} L={R * k} name="together" label={sum} />}
        </svg>
      )}
    </div>
  );
}
