"use client";
import { ArrowUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Rich } from "@/components/rich-text";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { CoachTurn } from "@/lib/store";
import { cn } from "cn";

type Props = {
  /** Who answers: "the coach" or "the AI". */
  who: string; intro: string; busyLabel: string; note: string; turns: CoachTurn[]; onTurns: (t: CoachTurn[]) => void;
  reply: (chat: CoachTurn[], onLabel: (l: string) => void, signal: AbortSignal) => Promise<{ text: string } & Partial<CoachTurn>>;
  /** What to show when no answer comes. */
  failed: (chat: CoachTurn[], e: Error) => string;
  /** Something the newest answer put on show. */
  children?: React.ReactNode;
};

/** A conversation in the side panel. */
export function Chat({ who, intro, busyLabel, note, turns, onTurns, reply, failed, children }: Props) {
  const [text, setText] = useState(""), [busy, setBusy] = useState<string | null>(null), end = useRef<HTMLDivElement>(null), stop = useRef<AbortController>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [turns.length, busy]);
  useEffect(() => () => stop.current?.abort(), []);
  const send = async () => {
    const said = text.trim().slice(0, 600);
    if (!said || busy) return;
    const next: CoachTurn[] = [...turns, { who: "learner", text: said }], mine = (stop.current = new AbortController());
    onTurns(next);
    setText("");
    setBusy(busyLabel);
    try {
      const r = await reply(next, setBusy, AbortSignal.any([mine.signal, AbortSignal.timeout(100_000)]));
      onTurns([...next, { who: "coach", ...r }]);
    } catch (e) {
      if (mine.signal.aborted) return;
      onTurns([...next, { who: "coach", written: true, text: failed(next, e as Error) }]);
    } finally { setBusy(null); }
  };
  const name = who.replace(/^the /, "").replace(/^./, (c) => c.toUpperCase());
  return (
    <div className="flex min-h-full flex-col gap-5">
      <div className="flex-1 space-y-4" role="log" aria-label={`Conversation with ${who}`}>
        {!turns.length && <p>{intro}</p>}
        {turns.map((t, i) => (
          <div key={i} className={cn(t.who === "learner" && "ml-8 rounded-2xl bg-secondary px-4 py-3")}>
            <span className="sr-only">{t.who === "learner" ? "You: " : `${name}: `}</span><Rich>{t.text}</Rich>
          </div>
        ))}
        {!busy && children}
        {busy && <p role="status" className="text-muted-foreground">{busy}…</p>}
        <div ref={end} />
      </div>
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <div className="flex items-end gap-2">
          <Textarea aria-label={`Message to ${who}`} rows={2} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} />
          <Button type="submit" size="icon" className="rounded-full" aria-label="Send" disabled={!text.trim() || !!busy}><ArrowUp /></Button>
        </div>
        <p className="text-sm text-muted-foreground">{note}</p>
      </form>
    </div>
  );
}
