"use client";
import { ArrowUp, FileText, ImageIcon, Paperclip, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { fileProblem, waiting } from "@/lib/intake";
import { newId, put, type Draft } from "@/lib/store";

/** The way in: a topic, pasted notes, a PDF or photos. */
export function InputBox({ initial = "" }: { initial?: string }) {
  const [text, setText] = useState(initial), [files, setFiles] = useState<File[]>([]), [problem, setProblem] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null), router = useRouter();
  const add = (list: FileList | File[]) => { const n = [...files, ...list], bad = fileProblem(n); setProblem(bad); if (!bad) setFiles(n); };
  const go = () => {
    const t = text.trim();
    if (!t && !files.length) return;
    if (t.length > 20000) return setProblem("That's a lot of text. Paste up to about 20,000 characters, or add it as a PDF.");
    const id = newId(), pdf = files[0]?.type === "application/pdf";
    const kind = pdf ? "pdf" : files.length ? "photo" : t.length < 140 && !t.includes("\n") ? "topic" : "text";
    if (files.length) waiting.set(id, files);
    put(`draft:${id}`, { id, created: Date.now(), source: { kind, ...(files[0] ? { name: files[0].name.slice(0, 200) } : {}) }, text: t, stage: "plan", parts: {} } satisfies Draft);
    router.push(`/make?draft=${id}`);
  };
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); go(); }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files.length) add(e.dataTransfer.files); }}
      className="relative before:pointer-events-none before:absolute before:-inset-8 before:-z-10 before:rounded-full before:bg-primary/15 before:blur-3xl"
    >
      <div className="rounded-3xl border bg-card p-3 transition-colors focus-within:border-primary">
        <label htmlFor="topic" className="sr-only">What physics do you want to learn?</label>
        <textarea
          id="topic" rows={3} value={text} onChange={(e) => { setText(e.target.value); setProblem(null); }} placeholder="What physics do you want to learn? Name a topic, paste your notes, or add a PDF."
          className="field-sizing-content max-h-80 min-h-24 w-full resize-none bg-transparent px-3 py-2 text-lg outline-none placeholder:text-muted-foreground"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(); } }}
          onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); add(e.clipboardData.files); } }}
        />
        {files.length > 0 && (
          <ul className="flex flex-wrap gap-2 px-2 pb-2">
            {files.map((f, i) => (
              <li key={i} className="flex max-w-full items-center gap-2 rounded-lg bg-secondary pl-3 text-base">
                {f.type === "application/pdf" ? <FileText className="size-4 shrink-0" aria-hidden /> : <ImageIcon className="size-4 shrink-0" aria-hidden />}<span className="truncate">{f.name}</span>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}><X /></Button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center justify-between">
          <Button type="button" variant="ghost" size="icon" aria-label="Add a PDF or photos" title="Add a PDF or photos" onClick={() => input.current?.click()}><Paperclip /></Button>
          <input ref={input} type="file" hidden multiple accept="application/pdf,image/jpeg,image/png,image/webp" aria-label="PDF or photos" onChange={(e) => { if (e.target.files) add(e.target.files); e.target.value = ""; }} />
          <Button type="submit" size="icon" aria-label="Make a lesson" title="Make a lesson" disabled={!text.trim() && !files.length}><ArrowUp /></Button>
        </div>
      </div>
      {problem && <p role="alert" className="mt-3 px-3 text-destructive">{problem}</p>}
    </form>
  );
}
