"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Rich } from "@/components/rich-text";
import type { Question, View } from "@/lib/lesson/schema";
import { AnswerBox, canCheck, check, Feedback, freshWork, Working, type Work } from "./question";
import { ViewPanel } from "./view-panel";

/** One question outside a lesson's own order: from the graph or the coach. */
export function QuickQuestion({ q, view, onDone }: { q: Question; view?: View; onDone?: (w: Work) => void }) {
  const [w, setW] = useState<Work>(freshWork);
  return (
    <div className="space-y-5">
      <Rich>{q.spec.prompt}</Rich>
      {view && <ViewPanel view={view} state={w.view} onState={(v) => setW({ ...w, view: v })} reveal={w.revealed || q.spec.type === "set"} hideReadouts={q.spec.type === "set" && !w.tries ? [q.spec.readout] : undefined} />}
      <AnswerBox q={q} w={w} set={setW} locked={w.revealed} />
      <Feedback q={q} w={w} />
      {w.revealed && w.mark?.right === false && q.solved.work && <Working q={q} />}
      {!w.revealed && (
        <div className="flex gap-2">
          <Button disabled={!canCheck(q, w)} onClick={() => { const n = check(q, w, view); setW(n); if (!n.mark?.unread) onDone?.(n); }}>{w.tries ? "Check again" : "Check"}</Button>
          {w.tries > 0 && <Button variant="ghost" onClick={() => setW({ ...w, revealed: true })}>Show the answer</Button>}
        </div>
      )}
    </div>
  );
}
