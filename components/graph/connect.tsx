"use client";
import { useMemo, useState } from "react";
import { Inline } from "@/components/rich-text";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { connect, type Edge, type Graph } from "@/lib/graph";
import { LINK_TYPES, type Link } from "@/lib/lesson/schema";
import { graph as savedGraph, put, solvedIdeas, useStoreReady } from "@/lib/store";
import { GraphView, type Pick } from "./graph-view";

const FIELD = "h-11 w-full rounded-lg border border-input bg-card px-3 text-base";
export type LinkDraft = { from: string; to: string; type: Link["type"]; sentence: string };
export const blankLink: LinkDraft = { from: "", to: "", type: "needs", sentence: "" };

/** Choose two ideas, say how they connect. Selecting bubbles in the graph fills this in too. */
export function LinkForm({ graph, value, onChange, onSave, action = "Connect", noSentence }: { graph: Graph; value: LinkDraft; onChange: (v: LinkDraft) => void; onSave: () => void; action?: string; noSentence?: boolean }) {
  const ideas = graph.bubbles.slice().sort((a, b) => a.name.localeCompare(b.name));
  const idea = (k: "from" | "to", label: string) => (
    <label className="block"><span className="mb-1 block text-sm text-muted-foreground">{label}</span>
      <select className={FIELD} value={value[k]} onChange={(e) => onChange({ ...value, [k]: e.target.value })}><option value="">Choose an idea</option>{ideas.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
    </label>
  );
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSave(); }}>
      {idea("from", "This idea")}
      <label className="block"><span className="mb-1 block text-sm text-muted-foreground">Relationship</span>
        <select className={FIELD} value={value.type} onChange={(e) => onChange({ ...value, type: e.target.value as Link["type"] })}>{LINK_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
      </label>
      {idea("to", "This one")}
      {!noSentence && <label className="block"><span className="mb-1 block text-sm text-muted-foreground">How, in one sentence</span><Textarea rows={2} value={value.sentence} onChange={(e) => onChange({ ...value, sentence: e.target.value })} /></label>}
      <Button type="submit" disabled={!value.from || !value.to || (!noSentence && value.sentence.trim().length < 8)}>{action}</Button>
    </form>
  );
}
/** Fills the first empty side of a link when a bubble is selected. */
export const fillLink = (d: LinkDraft, id: string): LinkDraft => (d.from === id ? { ...d, from: "" } : d.to === id ? { ...d, to: "" } : !d.from ? { ...d, from: id } : { ...d, to: id });

/** After a lesson: a few links are left out, and the learner puts them in. */
export function ConnectIdeas({ lessonId, onDone }: { lessonId: string; onDone: () => void }) {
  useStoreReady();
  const g = savedGraph();
  const [missing] = useState(() => g.edges.filter((e) => e.missing && e.lessons.includes(lessonId)));
  const [draft, setDraft] = useState<LinkDraft>(blankLink);
  const [note, setNote] = useState<{ text: string; compare?: Edge } | null>(null);
  const [shown, setShown] = useState(false);
  const focus = useMemo(() => g.bubbles.filter((b) => b.lessons.includes(lessonId)).map((b) => b.id), [g, lessonId]);
  const left = savedGraph().edges.filter((e) => missing.some((m) => m.id === e.id) && e.missing);
  const name = (id: string) => g.bubbles.find((b) => b.id === id)?.name ?? id;
  const pick: Pick = draft.to ? { bubble: draft.to } : draft.from ? { bubble: draft.from } : null;
  const save = () => {
    const r = connect(g, draft);
    if (r.problem) return setNote({ text: r.problem });
    const compare = missing.find((m) => (m.from === draft.from && m.to === draft.to) || (m.from === draft.to && m.to === draft.from));
    put("graph", r.graph);
    setNote({ text: compare ? "That's one of the missing links." : "Added. It wasn't one the lesson left out, and it stays on your graph.", compare });
    setDraft(blankLink);
  };
  const reveal = () => { put("graph", { ...g, edges: g.edges.map((e) => (left.some((l) => l.id === e.id) ? { ...e, missing: undefined } : e)) }); setShown(true); };
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
      <GraphView graph={g} solved={solvedIdeas(g)} focusIds={focus} pick={pick} onPick={(p) => p?.bubble && setDraft(fillLink(draft, p.bubble))} className="h-96 min-w-0 lg:h-[34rem]" />
      <div className="space-y-6">
        <p>{shown ? "Here are the links that were left out." : left.length ? `Your graph has grown. ${left.length === 1 ? "One link is" : `${left.length} links are`} missing. Which ideas belong together, and how?` : "Every link from this lesson is in place."}</p>
        {shown ? <ul className="space-y-3">{missing.map((m) => <li key={m.id}><span className="font-medium">{name(m.from)} {m.type} {name(m.to)}.</span> <Inline>{m.sentence}</Inline></li>)}</ul>
          : left.length > 0 && <LinkForm graph={g} value={draft} onChange={setDraft} onSave={save} />}
        {note && <div role="status" className="space-y-1"><p className="font-medium">{note.text}</p>{note.compare && <p className="text-muted-foreground">The lesson put it this way: {name(note.compare.from)} {note.compare.type} {name(note.compare.to)}. <Inline>{note.compare.sentence}</Inline></p>}</div>}
        <div className="flex flex-wrap gap-2 border-t pt-6">
          {left.length > 0 && !shown && <Button variant="ghost" onClick={reveal}>Show me the links</Button>}
          <Button variant={left.length && !shown ? "secondary" : "default"} onClick={onDone}>Finish</Button>
        </div>
      </div>
    </div>
  );
}
