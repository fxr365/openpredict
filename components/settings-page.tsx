"use client";
import { X } from "lucide-react";
import { useTheme } from "next-themes";
import { useRef, useState } from "react";
import { AiKey } from "@/components/ai-key";
import { ImportLessons } from "@/components/import-lessons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { deleteAll, exportAll, exportLessons, get, importAll, lessons, mistakes, progress, put, saving, useStoreReady } from "@/lib/store";
import { setOwnKey } from "@/lib/own-key";
import { isReview } from "@/lib/lesson/schema";
import { cn } from "cn";

export function SettingsPage() {
  const ready = useStoreReady(), { theme, setTheme } = useTheme(), file = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState(""), [asking, setAsking] = useState(false), [cleared, setCleared] = useState(0);
  if (!ready) return null;
  const server = saving() === "saved" || (saving() === "waiting" && Object.keys(get<{ revs: object }>("sync")?.revs ?? {}).length > 0), list = mistakes(), done = lessons().map((l) => ({ l, p: progress(l.id) })).filter((x) => x.p?.done);
  const score = (l: (typeof done)[number]["l"], ids: string[]) => { const p = progress(l.id)!; const a = ids.map((i) => p.answers[i]).filter(Boolean); return a.length ? `${a.filter((x) => x.firstRight).length} of ${a.length}` : "–"; };
  // Matched questions that came back in the warm-ups of later lessons.
  const later = (l: (typeof done)[number]["l"]) => { const a = lessons().flatMap((x) => Object.entries(progress(x.id)?.answers ?? {})).filter(([k]) => k.startsWith(`${l.id}/`)).map(([, v]) => v); return a.length ? `${a.filter((x) => x.firstRight).length} of ${a.length}` : "–"; };
  const save = (text: string, name: string) => {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" })), a = document.createElement("a");
    a.href = url; a.download = `${name}-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const load = async (f?: File) => {
    if (!f) return;
    if (f.size > 60e6) return setNote("That file is too large to be a lesson export.");
    try { const r = importAll(await f.text()); setNote(`Added ${r.lessons} lesson${r.lessons === 1 ? "" : "s"}.${r.skipped ? ` Skipped ${r.skipped} item${r.skipped === 1 ? "" : "s"} that couldn't be read.` : ""}`); } catch { setNote("That isn't an OpenPredict export."); }
  };
  return (
    <div className="max-w-2xl space-y-14">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <AiKey key={cleared} />
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Share lessons</h2>
        <p className="text-muted-foreground">Add every lesson from a file someone gave you, or download yours to give away. The file holds the lessons only, never your answers, progress or key.</p>
        <ImportLessons>{lessons().length > 0 && <Button variant="secondary" onClick={() => save(exportLessons(), "openpredict-lessons")}>Download my lessons</Button>}</ImportLessons>
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Theme</h2>
        <div role="group" aria-label="Theme" className="inline-flex rounded-lg bg-secondary p-1">{["dark", "light", "system"].map((t) => <button key={t} type="button" aria-pressed={theme === t} onClick={() => { setTheme(t); put("theme", t); }} className={cn("min-h-10 rounded-sm px-4 capitalize", theme === t ? "bg-card font-medium" : "text-muted-foreground hover:text-foreground")}>{t}</button>)}</div>
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Ask AI button</h2>
        <p className="text-muted-foreground">A round button in every lesson. It answers questions about the screen you&apos;re on, and uses AI only when you send one.</p>
        <div role="group" aria-label="Ask AI button" className="inline-flex rounded-lg bg-secondary p-1">{[["On", undefined], ["Off", true]].map(([name, hide]) => <button key={String(name)} type="button" aria-pressed={!!get("hide-ask") === !!hide} onClick={() => put("hide-ask", hide)} className={cn("min-h-10 rounded-sm px-4", !!get("hide-ask") === !!hide ? "bg-card font-medium" : "text-muted-foreground hover:text-foreground")}>{name}</button>)}</div>
      </section>
      {done.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">What you solved first time, without help</h2>
          <div className="overflow-x-auto" tabIndex={0} aria-label="Learning record">
            <table className="w-full text-left"><thead className="text-sm text-muted-foreground"><tr><th className="py-2 pr-4 font-medium">Lesson</th><th className="py-2 pr-4 font-medium">Before</th><th className="py-2 pr-4 font-medium">Right after</th><th className="py-2 pr-4 font-medium">New problem</th><th className="py-2 font-medium">Weeks later</th></tr></thead>
              <tbody>{done.map(({ l }) => <tr key={l.id} className="border-t"><td className="py-3 pr-4">{l.plan.title}</td><td className="py-3 pr-4 tabular-nums">{isReview(l) ? "–" : score(l, l.checks.precheck)}</td><td className="py-3 pr-4 tabular-nums">{isReview(l) ? "–" : score(l, l.checks.exit)}</td><td className="py-3 pr-4 tabular-nums">{score(l, isReview(l) ? l.review.problems.map((x) => x.question) : [l.practice.transfer])}</td><td className="py-3 tabular-nums">{later(l)}</td></tr>)}</tbody></table>
          </div>
        </section>
      )}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Slips to revisit</h2>
        {list.length ? (
          <><p className="text-muted-foreground">These choose your warm-ups. Clear any you&apos;ve sorted out.</p>
            <ul className="divide-y">{list.slice(0, 40).map((m) => <li key={m.id} className="flex items-center gap-3 py-1.5"><span className="flex-1">{m.text}</span><Button variant="ghost" size="icon" aria-label={`Clear: ${m.text}`} onClick={() => put("mistakes", list.filter((x) => x.id !== m.id))}><X /></Button></li>)}</ul>
            <Button variant="secondary" onClick={() => put("mistakes", [])}>Clear all</Button></>
        ) : <p className="text-muted-foreground">None yet. When a step goes wrong, it&apos;s noted here and used to choose warm-ups.</p>}
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Your data</h2>
        <p className="text-muted-foreground">{server ? "Your lessons, progress, graph and settings are saved on this site's server, so they are the same on every computer you open it on. Export them to keep a copy." : "Lessons, progress and your graph are kept in this browser only. Export them to keep a copy or move to another device."}</p>
        {server && <p className="font-medium">{saving() === "saved" ? "Everything is saved." : "The server can't be reached. Changes are kept in this browser and sent when it's back."}</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => save(exportAll(), "openpredict")}>Export everything</Button><Button variant="secondary" onClick={() => file.current?.click()}>Import everything</Button><Button variant="ghost" onClick={() => setAsking(true)}>Delete everything</Button>
          <input ref={file} type="file" hidden accept="application/json,.json" aria-label="Import file" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
        <p role="status">{note}</p>
      </section>
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent><DialogTitle>Delete everything?</DialogTitle><DialogDescription className="text-base">Your AI key will be removed from this browser. All lessons, progress and your concept graph will be removed from {server ? "the server and every computer that opens this site" : "this browser"}. This can&apos;t be undone.</DialogDescription>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setAsking(false)}>Keep it</Button><Button onClick={() => { deleteAll(); setOwnKey(undefined); setCleared(cleared + 1); setAsking(false); setNote("Everything was deleted."); }}>Delete</Button></div></DialogContent>
      </Dialog>
    </div>
  );
}
