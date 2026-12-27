"use client";
import { Pause, Play, RotateCcw, SkipForward, SlidersHorizontal } from "lucide-react";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { formatIn, formatQuantity } from "@/lib/physics";
import { defaults, getTemplate, si, snap, type Settings, type Template } from "@/lib/sims";
import { cn } from "cn";
import { DRAW, dragPoints, sketchHandles, type Handle } from "./draw";
import type { Paint } from "./paint";

export type Sketch = { arrows?: number[]; path?: number[] };
type Props = {
  template: string | Template;
  settings: Settings;
  onSettings?: (s: Settings) => void;
  controls?: string[];
  show?: string[];
  readouts?: string[];
  /** False hides every result until the learner commits. */
  reveal?: boolean;
  hidden?: string;
  /** Readouts to keep off the screen, the drawing and the text description. */
  secret?: string[];
  sketch?: Sketch;
  onSketch?: (s: Sketch) => void;
  autoPlay?: boolean;
  className?: string;
  still?: boolean;
};

export function useCanvasColors() {
  const { resolvedTheme } = useTheme();
  const [c, set] = useState<Paint["c"] | null>(null);
  useEffect(() => {
    const read = () => {
      const s = getComputedStyle(document.documentElement), v = (n: string) => s.getPropertyValue(n).trim();
      set({ text: v("--foreground"), quiet: v("--muted-foreground"), line: v("--border"), panel: v("--card"), raised: v("--secondary"), pos: v("--positive"), neg: v("--negative"), pred: v("--prediction") });
    };
    // Wait for the theme class to land on <html>.
    const id = requestAnimationFrame(read);
    return () => cancelAnimationFrame(id);
  }, [resolvedTheme]);
  return c;
}

export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const o = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    o.observe(ref.current);
    return () => o.disconnect();
  }, []);
  return [ref, width] as const;
}
const calm = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A setting as the learner reads it: "20.0 cm", or "3" for a count. */
export const showSetting = (p: Template["params"][string], v: number) => p.options?.[v] ?? (!p.unit && Number.isInteger(p.step) ? String(v).replace("-", "−") : formatIn(v, p.unit));

/** What the learner has set up, without giving any result away. */
export const describeSetup = (t: Template, s: Settings, hidden?: string) =>
  Object.entries(t.params).map(([k, p]) => `${p.label}: ${k === hidden ? "hidden" : showSetting(p, s[k])}`).join(". ") + ".";

export function SimView({ template, settings: given, onSettings, controls = [], show = [], readouts = [], reveal = true, hidden, secret, sketch, onSketch, autoPlay, className, still }: Props) {
  const key = typeof template === "string" ? template : JSON.stringify((template as { scene?: unknown }).scene);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a scene template is rebuilt on each render, so its data is the key
  const t = useMemo(() => (typeof template === "string" ? getTemplate(template)! : template), [key]);
  // A lesson saved before a sim gained a control still opens, with that control at its usual value.
  const settings = useMemo(() => ({ ...defaults(t), ...given }), [t, given]);
  const [box, width] = useSize<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const colors = useCanvasColors();
  const [on, setOn] = useState(() => new Set(show));
  const [more, setMore] = useState(false);
  const height = Math.round(Math.max(230, Math.min(460, width * (t.world ? (t.world.y1 - t.world.y0) / (t.world.x1 - t.world.x0) : 0.6))));
  const s = useMemo(() => si(t, settings), [t, settings]);
  const track = useMemo(() => t.track?.(s), [t, s]);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const start = useRef(settings);
  const last = track ? track.frames.length - 1 : 0;

  const masked = useMemo(() => (secret ?? []).flatMap((k) => { const r = t.readouts[k], v = r?.of(s); return v !== undefined && Number.isFinite(v) ? [2, 3].flatMap((d) => [formatQuantity(v, r.unit, d), formatQuantity(Math.abs(v), r.unit, d)]) : []; }), [secret?.join(), t, s]); // eslint-disable-line react-hooks/exhaustive-deps
  const paint = useCallback((ctx: CanvasRenderingContext2D, i: number): Paint => {
    const w = t.world, u = w ? Math.min(width / (w.x1 - w.x0), height / (w.y1 - w.y0)) : 1;
    return {
      ctx, w: width, h: height, s, t, show: on, reveal, hidden, secret: masked, sketch, c: colors!, u,
      frame: track?.frames[Math.min(i, last)], past: track?.frames.slice(0, i + 1), frames: track?.frames,
      X: (m) => width / 2 + (m - (w ? (w.x0 + w.x1) / 2 + (t.mid?.(s) ?? 0) : 0)) * u, Y: (m) => height / 2 - (m - (w ? (w.y0 + w.y1) / 2 : 0)) * u,
    };
  }, [width, height, s, t, on, reveal, hidden, masked, sketch, colors, track, last]);

  // Redraw whenever anything visible changes.
  useEffect(() => {
    const el = canvas.current;
    if (!el || !width || !colors) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = width * dpr;
    el.height = height * dpr;
    const ctx = el.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    DRAW[t.id]?.(paint(ctx, frame));
  }, [paint, frame, width, height, colors, t.id]);

  // New settings start the motion again from rest.
  useEffect(() => {
    if (!track?.settles) { setFrame(0); if (!autoPlay) setPlaying(false); return; }
    const move = settings !== start.current && !calm();
    setFrame(move ? 0 : last);
    setPlaying(move);
  }, [s, autoPlay]); // eslint-disable-line react-hooks/exhaustive-deps -- only a new setting starts it again
  useEffect(() => { if (reveal && autoPlay && track) { setFrame(0); if (calm()) setFrame(last); else setPlaying(true); } }, [reveal, autoPlay, track, last]);
  useEffect(() => {
    if (!playing || !track) return;
    let id = 0, from = 0;
    const begin = frame >= last ? 0 : frame;
    const tick = (now: number) => {
      from ||= now;
      const i = begin + ((now - from) / 1000 / track.play) * last;
      if (i >= last) { setFrame(last); setPlaying(false); return; }
      setFrame(Math.floor(i));
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `frame` is only the starting point
  }, [playing, track, last]);

  const set = (k: string, v: number) => onSettings?.({ ...settings, [k]: snap(t.params[k], v) });
  const dims = colors && width ? paint(null as never, 0) : null;
  const handles: (Handle & { move: (px: number, py: number) => void; nudge: (d: number, axis: "x" | "y") => void; amber?: boolean })[] = [];
  if (dims && sketch && onSketch)
    sketchHandles(dims, sketch).forEach((h, i) => {
      const key = sketch.arrows ? "arrows" : "path";
      const write = (v: number) => onSketch({ [key]: sketch[key]!.map((x, j) => (j === i ? v : x)) });
      handles.push({ ...h, amber: true, move: (x, y) => write(h.from(x, y)), nudge: (d, axis) => axis === h.axis && write(Math.max(-1, Math.min(1, h.value + d * 0.1))) });
    });
  if (dims && onSettings) for (const d of dragPoints(dims)) {
    const free = (k?: string): k is string => !!k && controls.includes(k);
    if (!free(d.keys.x) && !free(d.keys.y)) continue;
    // The plates' point is counted from the right-hand plate, so right means less.
    const flip = t.id === "plate-potential" ? -1 : 1;
    handles.push({
      x: d.x, y: d.y, label: `Move ${d.label.startsWith("charge") ? "" : "the "}${d.label}`, value: settings[d.keys.x], axis: "x", from: () => 0,
      move: (px, py) => onSettings({ ...settings, ...Object.fromEntries(Object.entries(d.at(px, py)).filter(([k]) => free(k)).map(([k, v]) => [k, snap(t.params[k], v)])) }),
      nudge: (n, axis) => { const k = d.keys[axis]; if (free(k)) set(k, settings[k] + n * (axis === "x" ? flip : 1) * t.params[k].step); },
    });
  }

  const text = reveal && !hidden && !secret?.length ? t.describe(s) : describeSetup(t, settings, hidden);
  const sliders = controls.filter((k) => !t.params[k].drag), shownControls = more ? sliders : sliders.slice(0, 2);
  const toggles = Object.entries(t.shows);
  const changed = JSON.stringify(settings) !== JSON.stringify(start.current);

  return (
    <div className={cn("space-y-4", className)}>
      <div ref={box} className="relative w-full overflow-hidden rounded-2xl" style={{ height: width ? height : 300 }}>
        <canvas ref={canvas} role="img" aria-label={`${t.title}. ${text}`} className="absolute inset-0 size-full" />
        {handles.map((h, i) => <HandleDot key={i} h={h} box={box} />)}
      </div>
      <p className="sr-only" aria-live="polite">{text}</p>

      {!still && (
        <>
          {reveal && readouts.length > 0 && (
            <dl className="flex flex-wrap gap-x-8 gap-y-2">
              {readouts.filter((k) => t.readouts[k]).map((k) => {
                const r = t.readouts[k], v = r.of(s, track?.frames[frame]);
                return (
                  <div key={k}>
                    <dt className="text-sm text-muted-foreground">{r.label}</dt>
                    <dd className="text-lg font-semibold tabular-nums">{Number.isFinite(v) ? formatQuantity(r.signs ? Math.abs(v) : v, r.unit) + (r.signs && v !== 0 ? ` ${v > 0 ? r.signs[0] : r.signs[1]}` : "") : "none"}</dd>
                  </div>
                );
              })}
            </dl>
          )}
          {onSettings && shownControls.length > 0 && (
            <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
              {shownControls.map((k) => <Control key={k} p={t.params[k]} value={settings[k]} onChange={(v) => set(k, v)} />)}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {track && reveal && (
              <>
                <Button variant="secondary" size="sm" onClick={() => (calm() && !playing ? setFrame(frame >= last ? 0 : last) : setPlaying(!playing))}>
                  {playing ? <Pause /> : <Play />}{playing ? "Pause" : frame >= last ? "Play again" : "Play"}
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label="Step forward" title="Step forward" onClick={() => { setPlaying(false); setFrame(Math.min(last, frame + Math.ceil(last / 20))); }}><SkipForward /></Button>
              </>
            )}
            {onSettings && (changed || frame > 0) && (
              <Button variant="ghost" size="sm" onClick={() => { setPlaying(false); setFrame(0); onSettings(start.current); }}><RotateCcw />Reset</Button>
            )}
            {sliders.length > 2 && <Button variant="ghost" size="sm" onClick={() => setMore(!more)}>{more ? "Fewer controls" : "More controls"}</Button>}
            {reveal && toggles.length > 1 && (
              <Popover>
                <PopoverTrigger asChild><Button variant="ghost" size="sm" className="ml-auto"><SlidersHorizontal />Show</Button></PopoverTrigger>
                <PopoverContent align="end" className="w-60 space-y-1 rounded-2xl p-2">
                  {toggles.map(([k, name]) => (
                    <label key={k} className="flex min-h-10 cursor-pointer items-center gap-3 rounded-xl px-3 hover:bg-secondary">
                      <input type="checkbox" className="size-4 accent-primary" checked={on.has(k)} onChange={() => setOn((o) => { const n = new Set(o); if (!n.delete(k)) n.add(k); return n; })} />
                      {name}
                    </label>
                  ))}
                  {t.scaleNote && <p className="px-3 pt-1 pb-2 text-sm text-muted-foreground">{t.scaleNote}</p>}
                </PopoverContent>
              </Popover>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function HandleDot({ h, box }: { h: Handle & { move: (x: number, y: number) => void; nudge: (d: number, axis: "x" | "y") => void; amber?: boolean }; box: React.RefObject<HTMLDivElement | null> }) {
  const drag = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); h.move(e.clientX - r.left, e.clientY - r.top); };
  return (
    <div
      role="slider" tabIndex={0} aria-label={h.label} aria-valuenow={Math.round(h.value * 100) / 100} aria-orientation={h.axis === "x" ? "horizontal" : "vertical"}
      className={cn("absolute size-11 -translate-1/2 cursor-grab touch-none rounded-full active:cursor-grabbing", "grid place-items-center")}
      style={{ left: h.x, top: h.y }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.focus({ preventScroll: true }); }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e); }}
      onKeyDown={(e) => {
        const by = { ArrowLeft: [-1, "x"], ArrowRight: [1, "x"], ArrowUp: [1, "y"], ArrowDown: [-1, "y"] }[e.key] as [number, "x" | "y"] | undefined;
        if (!by) return;
        e.preventDefault();
        h.nudge(by[0] * (e.shiftKey ? 5 : 1), by[1]);
      }}
    >
      {h.amber && <span className="size-4 rounded-full border-2 border-prediction bg-card" />}
    </div>
  );
}

export function Control({ p, value, onChange }: { p: Template["params"][string]; value: number; onChange: (v: number) => void }) {
  if (p.options)
    return (
      <fieldset>
        <legend className="mb-1.5 text-sm text-muted-foreground">{p.label}</legend>
        <div className="inline-flex rounded-xl bg-secondary p-1">
          {p.options.map((o, i) => (
            <button key={o} type="button" aria-pressed={value === i} onClick={() => onChange(i)} className={cn("min-h-9 rounded-lg px-4 text-base transition-colors", value === i ? "bg-card font-medium shadow-sm" : "text-muted-foreground hover:text-foreground")}>{o}</button>
          ))}
        </div>
      </fieldset>
    );
  const shown = showSetting(p, value);
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <span className="text-sm text-muted-foreground">{p.label}</span>
        <span className="text-base font-medium tabular-nums">{shown}</span>
      </div>
      <Slider min={p.min} max={p.max} step={p.step} value={[value]} onValueChange={([v]) => onChange(v)} aria-label={p.label} aria-valuetext={shown} />
    </div>
  );
}
