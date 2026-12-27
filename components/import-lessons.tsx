"use client";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { importLessons } from "@/lib/store";

const n = (x: number) => `${x} lesson${x === 1 ? "" : "s"}`;
/** Adds every lesson in a file someone shared. Their progress and the learner's own are left alone. */
export function ImportLessons({ children, onDone }: { children?: React.ReactNode; /** After at least one lesson was added */ onDone?: () => void }) {
  const file = useRef<HTMLInputElement>(null), [note, setNote] = useState("");
  const load = async (f?: File) => {
    if (!f) return;
    if (f.size > 60e6) return setNote("That file is too large to be a lessons file.");
    try {
      const r = importLessons(await f.text());
      setNote([r.added || !(r.updated || r.same || r.skipped) ? `Added ${n(r.added)}.` : "", r.updated ? `Updated ${n(r.updated)}.` : "", r.same ? `You already had ${n(r.same)}.` : "", r.skipped ? `Skipped ${n(r.skipped)} that couldn't be read.` : ""].filter(Boolean).join(" "));
      if (r.added) onDone?.();
    } catch { setNote("That isn't an OpenPredict lessons file."); }
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => file.current?.click()}>Import lessons</Button>{children}</div>
      <input ref={file} type="file" hidden accept="application/json,.json" aria-label="Lessons file" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ""; }} />
      <p role="status">{note}</p>
    </div>
  );
}
