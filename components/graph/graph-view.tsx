"use client";
import { List, Maximize, Minus, Plus, Waypoints } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useSize } from "@/components/sims/sim-view";
import { dependents, SPACING, type Bubble, type Edge, type Graph } from "@/lib/graph";
import { AREAS } from "@/lib/physics";
import { cn } from "cn";

export type Pick = { bubble?: string; edge?: string } | null;
type Props = { graph: Graph; solved: Set<string>; pick: Pick; onPick: (p: Pick) => void; className?: string; focusIds?: string[]; hideLinks?: boolean };

const wrap = (t: string, n = 16) => t.split(" ").reduce<string[]>((ls, w) => (ls.length && (ls.at(-1) + " " + w).length <= n ? [...ls.slice(0, -1), ls.at(-1) + " " + w] : [...ls, w]), []);
export const areaName = (a: string) => (AREAS as Record<string, string>)[a] ?? a;

/** The learner's ideas as bubbles. Size: how much depends on it. Filled with a tick: solved unaided. */
export function GraphView({ graph, solved, pick, onPick, className, focusIds, hideLinks }: Props) {
  const [box, width] = useSize<HTMLDivElement>();
  const [asList, setAsList] = useState<boolean | null>(null);
  const [view, setView] = useState({ k: 1, x: 0, y: 0 });
  const fitted = useRef(false);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number; moved: boolean } | null>(null);
  const list = asList ?? (width > 0 && width < 560);
  const height = box.current?.clientHeight ?? 480;
  const size = useMemo(() => Object.fromEntries(graph.bubbles.map((b) => [b.id, Math.min(42, 23 + 7 * Math.sqrt(dependents(graph, b.id)))])), [graph]);
  const edges = hideLinks ? [] : graph.edges.filter((e) => !e.missing);
  const at = useMemo(() => new Map(graph.bubbles.map((b) => [b.id, b])), [graph]);

  const fit = useCallback(() => {
    const bs = focusIds?.length ? graph.bubbles.filter((b) => focusIds.includes(b.id)) : graph.bubbles;
    if (!bs.length || !width) return;
    const x0 = Math.min(...bs.map((b) => b.x)) - 95, x1 = Math.max(...bs.map((b) => b.x)) + 95, y0 = Math.min(...bs.map((b) => b.y)) - 85, y1 = Math.max(...bs.map((b) => b.y)) + 95;
    // The bottom strip belongs to the buttons. Labels stay readable: a large graph is panned, not shrunk to nothing.
    const k = Math.max(0.62, Math.min(1.25, width / (x1 - x0), (height - 56) / (y1 - y0)));
    setView({ k, x: width / 2 - ((x0 + x1) / 2) * k, y: (height - 56) / 2 - ((y0 + y1) / 2) * k });
  }, [graph.bubbles, focusIds, width, height]);
  const zoom = (f: number) => setView((v) => { const k = Math.max(0.35, Math.min(2.2, v.k * f)), r = k / v.k; return { k, x: width / 2 - (width / 2 - v.x) * r, y: height / 2 - (height / 2 - v.y) * r }; });
  const intoView = (b: Bubble) => setView((v) => { const sx = b.x * v.k + v.x, sy = b.y * v.k + v.y; return sx > 50 && sx < width - 50 && sy > 50 && sy < height - 60 ? v : { ...v, x: width / 2 - b.x * v.k, y: height / 2 - b.y * v.k }; });

  // Opening the details narrows the graph. Keep its scale then, and only slide the chosen idea into view.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- on a new size or number of ideas, not on every edit
  useEffect(() => { const e = edges.find((x) => x.id === pick?.edge), b = at.get(pick?.bubble ?? e?.from ?? ""); if (b && fitted.current) intoView(b); else fit(); if (width) fitted.current = true; }, [width, graph.bubbles.length]);

  const near = new Set<string>();
  const edge = pick?.edge ? edges.find((e) => e.id === pick.edge) : undefined;
  if (pick?.bubble) { near.add(pick.bubble); for (const e of edges) if (e.from === pick.bubble || e.to === pick.bubble) { near.add(e.from); near.add(e.to); } }
  if (edge) { near.add(edge.from); near.add(edge.to); }
  const lit = (e: Edge) => e === edge || (!!pick?.bubble && (e.from === pick.bubble || e.to === pick.bubble));
  const areas = [...new Set(graph.bubbles.map((b) => b.area))], font = Math.max(14, 13 / view.k), chars = Math.min(16, Math.floor(SPACING / (font * 0.55)));

  return (
    <div className={cn("relative", className)}>
      <div ref={box} className={cn("relative h-full overflow-hidden", list && "overflow-y-auto pb-12")}>
        {list ? (
          <div className="space-y-6 pr-1 pb-16">
            {areas.map((a) => (
              <section key={a}>
                <h3 className="mb-2 text-sm text-muted-foreground">{areaName(a)}</h3>
                <ul className="space-y-1">
                  {graph.bubbles.filter((b) => b.area === a).map((b) => (
                    <li key={b.id}><button type="button" onClick={() => onPick({ bubble: b.id })} aria-pressed={pick?.bubble === b.id} className={cn("flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left hover:bg-secondary", pick?.bubble === b.id && "bg-secondary")}>
                      <State on={solved.has(b.id)} /><span className="flex-1">{b.name}</span><span className="text-sm text-muted-foreground">{solved.has(b.id) ? "Solved unaided" : "Learning"}</span>
                    </button></li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : width > 0 && (
          <svg width={width} height={height} className="touch-pan-y cursor-grab select-none active:cursor-grabbing" role="group" aria-label={`Concept graph with ${graph.bubbles.length} ideas and ${edges.length} links. Use Tab to move between ideas.`}
            onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, ox: view.x, oy: view.y, moved: false }; }}
            onPointerMove={(e) => { const d = drag.current; if (!d || !(e.buttons & 1)) return; if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) { if (!d.moved) e.currentTarget.setPointerCapture(e.pointerId); d.moved = true; } if (d.moved) setView((v) => ({ ...v, x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y })); }}
            onClick={(e) => { if (drag.current?.moved) return; if (e.target === e.currentTarget) onPick(null); }}
          >
            <defs><marker id="tip" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M1 1 9 5 1 9" fill="none" stroke="context-stroke" strokeWidth="1.6" /></marker></defs>
            <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
              {areas.map((a) => {
                const bs = graph.bubbles.filter((b) => b.area === a);
                const top = bs.reduce((m, b) => (b.y - size[b.id] < m.y - size[m.id] ? b : m));
                return <text key={a} x={Math.min(...bs.map((b) => b.x)) - 40} y={top.y - size[top.id] - 26} className="fill-muted-foreground" fontSize={font + 1}>{areaName(a)}</text>;
              })}
              {edges.map((e) => {
                const a = at.get(e.from)!, b = at.get(e.to)!, L = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
                const on = lit(e), x1 = a.x + ux * (size[a.id] + 3), y1 = a.y + uy * (size[a.id] + 3), x2 = b.x - ux * (size[b.id] + 5), y2 = b.y - uy * (size[b.id] + 5);
                // A gentle bend keeps links off the bubbles between them.
                const bend = L > 200 ? 28 : 0, mx = (x1 + x2) / 2 - uy * bend, my = (y1 + y2) / 2 + ux * bend, d = `M${x1} ${y1} Q${mx} ${my} ${x2} ${y2}`;
                const label = `${a.name} ${e.type} ${b.name}. ${e.sentence}`;
                return (
                  <g key={e.id} className={cn("transition-opacity duration-150", pick && !on ? "opacity-15" : on ? "opacity-100" : "opacity-60")}>
                    <path d={d} fill="none" className={on ? "stroke-foreground" : "stroke-input"} strokeWidth={on ? 2 : 1.5} strokeDasharray={e.type === "is like" ? "2 5" : undefined} strokeLinecap="round" markerEnd={on && e.type !== "is like" ? "url(#tip)" : undefined} />
                    {on && <path d={d} fill="none" stroke="transparent" strokeWidth={22} role="button" tabIndex={0} aria-label={label} className="cursor-pointer outline-offset-4" onClick={() => onPick({ edge: e.id })} onKeyDown={(k) => (k.key === "Enter" || k.key === " ") && (k.preventDefault(), onPick({ edge: e.id }))} />}
                    {e === edge && <text x={(x1 + 2 * mx + x2) / 4} y={(y1 + 2 * my + y2) / 4 - 5} textAnchor="middle" className="pointer-events-none fill-foreground stroke-background" fontSize={font - 1} strokeWidth={5} paintOrder="stroke">{e.type}</text>}
                  </g>
                );
              })}
              {graph.bubbles.map((b) => {
                const r = size[b.id], done = solved.has(b.id), on = pick?.bubble === b.id;
                return (
                  <g key={b.id} transform={`translate(${b.x} ${b.y})`} role="button" tabIndex={0} aria-pressed={on} aria-label={`${b.name}. ${done ? "Solved unaided" : "Learning"}. ${b.sentence}`}
                    className={cn("cursor-pointer outline-none transition-opacity duration-150 [&:focus-visible>.ring]:stroke-ring", pick && !near.has(b.id) && "opacity-30")}
                    onClick={() => { if (!drag.current?.moved) onPick(on ? null : { bubble: b.id }); }} onFocus={(e) => e.currentTarget.matches(":focus-visible") && intoView(b)}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onPick(on ? null : { bubble: b.id }))}>
                    <circle className={cn("ring fill-transparent", on ? "stroke-primary" : "stroke-transparent")} r={r + 6} strokeWidth={2.5} />
                    <circle r={r} className={cn("transition-colors", done ? "fill-foreground stroke-foreground" : "fill-secondary stroke-input")} strokeWidth={1.5} />
                    {done && <path d="M-9 0 L-3 7 L10 -7" fill="none" className="stroke-background" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />}
                    <text textAnchor="middle" y={r + font + 5} fontSize={font} className="fill-foreground stroke-background font-medium" strokeWidth={5} paintOrder="stroke">{wrap(b.name, chars).map((l, i) => <tspan key={i} x={0} dy={i ? font * 1.15 : 0}>{l}</tspan>)}</text>
                  </g>
                );
              })}
            </g>
          </svg>
        )}
      </div>
      <div className="absolute right-0 bottom-0 flex rounded-full border bg-card">
        {!list && <><Tool label="Zoom out" onClick={() => zoom(1 / 1.25)}><Minus /></Tool><Tool label="Zoom in" onClick={() => zoom(1.25)}><Plus /></Tool><Tool label="Fit the graph" onClick={fit}><Maximize /></Tool></>}
        <Tool label={list ? "Show as a graph" : "Show as a list"} onClick={() => setAsList(!list)}>{list ? <Waypoints /> : <List />}</Tool>
      </div>
    </div>
  );
}
const Tool = ({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) => <Button variant="ghost" size="icon" aria-label={label} title={label} onClick={onClick}>{children}</Button>;
export const State = ({ on }: { on: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden className="shrink-0"><circle cx="9" cy="9" r="7.5" className={on ? "fill-foreground stroke-foreground" : "fill-secondary stroke-input"} strokeWidth="1.5" />{on && <path d="M5.5 9 8 11.5 12.5 6.5" fill="none" className="stroke-background" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}</svg>
);
