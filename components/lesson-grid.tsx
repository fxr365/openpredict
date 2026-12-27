"use client";
import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ImportLessons } from "@/components/import-lessons";
import { ViewPanel } from "@/components/lesson/view-panel";
import { statusName } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { here, screens, stepsOf } from "@/lib/lesson/screens";
import { isReview, type AnyLesson } from "@/lib/lesson/schema";
import { deleteLesson, lessons, progress, useStoreReady } from "@/lib/store";
import { cn } from "cn";

function where(l: AnyLesson): string {
  const p = progress(l.id);
  if (!p) return "Not started";
  if (p.done) return "Finished";
  const s = screens(l, p);
  return stepsOf(l)[s[here(s, p)].step];
}

export function LessonGrid() {
  const ready = useStoreReady(), [open, setOpen] = useState(false), [removing, setRemoving] = useState<AnyLesson | null>(null);
  if (!ready) return null;
  const all = lessons(), shown = open ? all.filter((l) => !progress(l.id)?.done) : all;
  return (
    <>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">My lessons</h1>
        {all.length > 0 && (
          <div role="group" aria-label="Filter" className="flex rounded-full bg-secondary p-1">
            {[["All", false], ["In progress", true]].map(([n, v]) => <button key={String(n)} type="button" aria-pressed={open === v} onClick={() => setOpen(v as boolean)} className={cn("min-h-10 rounded-full px-4 transition-colors", open === v ? "bg-card font-medium" : "text-muted-foreground hover:text-foreground")}>{n}</button>)}
          </div>
        )}
      </div>
      {!all.length ? <div className="space-y-5"><p className="text-muted-foreground">Lessons you make will be kept here. You can also import a lessons file someone gave you.</p><ImportLessons><Button asChild><Link href="/">Make a lesson</Link></Button></ImportLessons></div> : !shown.length ? <p className="text-muted-foreground">Nothing in progress.</p> : (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((l) => (
            <li key={l.id} className="group relative overflow-hidden rounded-2xl border bg-card transition-colors focus-within:border-primary hover:bg-secondary">
              <div className="pointer-events-none h-44 overflow-hidden" aria-hidden inert><Still lesson={l} /></div>
              <div className="p-5 pr-14">
                <Link href={`/lesson/${l.id}`} className="line-clamp-2 font-medium outline-none after:absolute after:inset-0">{l.plan.title}</Link>
                <p className="mt-1 text-sm text-muted-foreground">{where(l)} · {statusName(l.status)}</p>
              </div>
              <Button variant="ghost" size="icon" className="absolute right-2 bottom-3" aria-label={`Delete ${l.plan.title}`} onClick={() => setRemoving(l)}><Trash2 /></Button>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent>
          <DialogTitle>Delete this lesson?</DialogTitle>
          <DialogDescription className="text-base">Its progress goes too, along with any ideas on your graph that no other lesson uses. This can&apos;t be undone.</DialogDescription>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setRemoving(null)}>Keep it</Button><Button onClick={() => { deleteLesson(removing!.id); setRemoving(null); }}>Delete</Button></div>
        </DialogContent>
      </Dialog>
    </>
  );
}
/** A small still of the lesson's own sim, with no results showing. A review's first view is its picture. */
function Still({ lesson }: { lesson: AnyLesson }) {
  const v = isReview(lesson) ? Object.values(lesson.views)[0] : lesson.views[lesson.open.view];
  if (!v) return null;
  return v.kind === "sim" || v.kind === "still" ? <ViewPanel view={{ kind: "still", id: v.id, ask: v.ask, template: v.template, settings: v.settings, show: [] }} reveal={false} /> : <div className="p-3"><ViewPanel view={v} reveal={false} /></div>;
}
