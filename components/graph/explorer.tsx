"use client";
import { X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { QuickQuestion } from "@/components/lesson/quick-question";
import { Inline } from "@/components/rich-text";
import { Button } from "@/components/ui/button";
import { compareGraphs, connect, sharedProblem, type Edge, type Graph } from "@/lib/graph";
import { graph as savedGraph, lessons, put, solvedIdeas } from "@/lib/store";
import type { Idea } from "@/lib/lesson/schema";
import { cn } from "cn";
import { blankLink, fillLink, LinkForm, type LinkDraft } from "./connect";
import { areaName, GraphView, type Pick } from "./graph-view";

/** On a phone the details open below the list, so bring them up. */
const showOnPhone = (el: HTMLElement | null) => { if (el && el.getBoundingClientRect().top > window.innerHeight * 0.6) el.scrollIntoView({ block: "start" }); };
/** Enough ideas in one area to rebuild it from memory. */
const REBUILD_AT = 10;

export function GraphExplorer({ className }: { className?: string }) {
  const g = savedGraph(), all = lessons();
  const solved = solvedIdeas(g);
  // A lesson can point here at one idea: /graph?idea=its-id
  const [pick, setPick] = useState<Pick>(() => { const id = new URLSearchParams(window.location.search).get("idea"); return id && g.bubbles.some((b) => b.id === id) ? { bubble: id } : null; }), [draft, setDraft] = useState<LinkDraft | null>(null), [problem, setProblem] = useState<string | null>(null), [trying, setTrying] = useState(false), [area, setArea] = useState<Idea["area"] | null>(null);
  const choose = (p: Pick) => { if (draft && p?.bubble) return setDraft(fillLink(draft, p.bubble)); setPick(p); setTrying(false); setDraft(null); };
  const bubble = g.bubbles.find((b) => b.id === pick?.bubble), edge = g.edges.find((e) => e.id === pick?.edge && !e.missing);
  const name = (id: string) => g.bubbles.find((b) => b.id === id)?.name ?? id;
  const links = bubble ? g.edges.filter((e) => !e.missing && (e.from === bubble.id || e.to === bubble.id)) : [];
  const shared = edge && sharedProblem(g, edge, all);
  const big = ([...new Set(g.bubbles.map((b) => b.area))]).find((a) => g.bubbles.filter((b) => b.area === a).length >= REBUILD_AT);
  if (area) return <Rebuild graph={g} area={area} onDone={() => setArea(null)} />;
  const save = () => { const r = connect(g, draft!); setProblem(r.problem ?? null); if (!r.problem) { put("graph", r.graph); setPick({ edge: r.graph.edges.at(-1)!.id }); setDraft(null); } };
  const panel = !!(bubble || edge || draft);
  return (
    <div className={cn("relative flex flex-col gap-6 lg:flex-row", panel && "h-auto! lg:h-[inherit]", className)}>
      <GraphView graph={g} solved={solved} pick={draft ? (draft.to ? { bubble: draft.to } : draft.from ? { bubble: draft.from } : null) : pick} onPick={choose} className="h-[26rem] min-w-0 flex-1 lg:h-full" />
      {panel ? (
        <aside ref={showOnPhone} key={draft ? "draft" : (pick?.bubble ?? pick?.edge)} aria-label="Details" className="relative scroll-mt-4 shrink-0 space-y-4 rounded-3xl border bg-card p-6 lg:max-h-full lg:w-88 lg:overflow-y-auto">
          <Button variant="ghost" size="icon" aria-label="Close details" className="absolute top-3 right-3" onClick={() => { setPick(null); setDraft(null); }}><X /></Button>
          {draft ? (
            <><h2 className="pr-10 text-lg font-semibold">Connect two ideas</h2><LinkForm graph={g} value={draft} onChange={setDraft} onSave={save} />{problem && <p role="alert" className="text-destructive">{problem}</p>}</>
          ) : bubble ? (
            <>
              <h2 className="pr-10 text-lg font-semibold">{bubble.name}</h2>
              <p><Inline>{bubble.sentence}</Inline></p>
              <p className="text-sm text-muted-foreground">{solved.has(bubble.id) ? "You solved a problem on this unaided." : "Still learning: solve a problem on this without hints to fill it in."}</p>
              {links.length > 0 && <ul className="-mx-2">{links.map((e) => <li key={e.id}><button type="button" onClick={() => choose({ edge: e.id })} className="min-h-11 w-full rounded-lg px-2 py-1.5 text-left hover:bg-secondary">{e.from === bubble.id ? <>{e.type} <b className="font-medium">{name(e.to)}</b></> : <><b className="font-medium">{name(e.from)}</b> {e.type} this</>}</button></li>)}</ul>}
              {all.filter((l) => bubble.lessons.includes(l.id)).slice(0, 1).map((l) => <Button key={l.id} asChild variant="secondary"><Link href={`/lesson/${l.id}`}>Open its lesson</Link></Button>)}
            </>
          ) : edge && (
            <>
              <h2 className="pr-10 text-lg font-semibold">{name(edge.from)} <span className="font-normal text-muted-foreground">{edge.type}</span> {name(edge.to)}</h2>
              <p><Inline>{edge.sentence}</Inline></p>
              {trying && shared ? <div className="border-t pt-4"><QuickQuestion key={shared.question.id} q={shared.question} view={shared.question.spec.view ? shared.lesson.views[shared.question.spec.view] : undefined} /></div> : (
                <div className="flex flex-wrap gap-2">
                  {shared && <Button variant="secondary" onClick={() => setTrying(true)}>Try a problem using both</Button>}
                  <Button variant="ghost" onClick={() => setDraft({ from: edge.from, to: edge.to, type: edge.type, sentence: edge.sentence })}>Edit</Button>
                  <Button variant="ghost" onClick={() => { put("graph", { ...g, edges: g.edges.filter((e) => e.id !== edge.id) }); setPick(null); }}>Remove</Button>
                </div>
              )}
            </>
          )}
        </aside>
      ) : (
        <div className="flex gap-2 lg:absolute lg:bottom-0 lg:left-0">
          <Button variant="secondary" size="sm" onClick={() => { setDraft(blankLink); setProblem(null); }}>Connect ideas</Button>
          {big && <Button variant="ghost" size="sm" onClick={() => setArea(big)}>Rebuild {areaName(big).toLowerCase()} from memory</Button>}
        </div>
      )}
    </div>
  );
}

/** The learner rebuilds one area's links from blank, then compares. Nothing here changes the saved graph. */
function Rebuild({ graph, area, onDone }: { graph: Graph; area: Idea["area"]; onDone: () => void }) {
  const bubbles = useMemo(() => graph.bubbles.filter((b) => b.area === area), [graph, area]), ids = new Set(bubbles.map((b) => b.id));
  const real: Graph = { bubbles, edges: graph.edges.filter((e) => ids.has(e.from) && ids.has(e.to)).map((e) => ({ ...e, missing: undefined })) };
  const [mine, setMine] = useState<Graph>({ bubbles, edges: [] }), [draft, setDraft] = useState<LinkDraft>(blankLink), [done, setDone] = useState(false);
  const name = (id: string) => bubbles.find((b) => b.id === id)!.name;
  const r = compareGraphs(mine, real), say = (e: Edge) => `${name(e.from)} ${e.type} ${name(e.to)}`;
  const group = (title: string, es: Edge[]) => es.length > 0 && <div><h3 className="mb-1 font-medium">{title}</h3><ul className="list-disc space-y-1 pl-5 text-muted-foreground">{es.map((e) => <li key={e.id}>{say(e)}</li>)}</ul></div>;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <GraphView graph={done ? real : mine} solved={new Set()} pick={draft.to ? { bubble: draft.to } : draft.from ? { bubble: draft.from } : null} onPick={(p) => !done && p?.bubble && setDraft(fillLink(draft, p.bubble))} className="h-[32rem]" />
      <div className="space-y-5">
        <h2 className="text-lg font-semibold">{done ? "How yours compares" : `Rebuild ${areaName(area).toLowerCase()}`}</h2>
        {done ? (
          <>{group("You both have", r.same)}{group("Same pair, different relationship", r.different)}{group("On your graph, not here", r.missed)}{group("New links you added here", r.extra)}<Button onClick={onDone}>Finish</Button></>
        ) : (
          <>
            <p className="text-muted-foreground">Connect the ideas from memory. You have made {mine.edges.length} so far.</p>
            <LinkForm noSentence graph={mine} value={draft} onChange={setDraft} action="Add link" onSave={() => { const n = connect(mine, { ...draft, sentence: "From memory" }); if (!n.problem) { setMine(n.graph); setDraft(blankLink); } }} />
            <div className="flex gap-2"><Button variant="secondary" disabled={!mine.edges.length} onClick={() => { setDone(true); setDraft(blankLink); }}>Compare</Button><Button variant="ghost" onClick={onDone}>Stop</Button></div>
          </>
        )}
      </div>
    </div>
  );
}
