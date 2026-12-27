"use client";
import { ArrowDown, ArrowUp, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Inline, Maths, Rich } from "@/components/rich-text";
import { formatNumber, parseQuantity, prettyUnit } from "@/lib/physics";
import { constantsFor, isChoice, mark, type Mark, type Response } from "@/lib/lesson/questions";
import type { Question, View } from "@/lib/lesson/schema";
import { startSettings } from "@/lib/lesson/views";
import { cn } from "cn";
import type { ViewState } from "./view-panel";

export type Work = { response: Response; view: ViewState; mark?: Mark; tries: number; hints: number; revealed: boolean; confidence?: number; note?: string; firstRight?: boolean | null };
export const freshWork = (): Work => ({ response: {}, view: {}, tries: 0, hints: 0, revealed: false });

/** The response the checker needs, gathered from the answer boxes and the interactive. */
export const fullResponse = (q: Question, w: Work, view?: View): Response => ({
  ...w.response,
  order: w.response.order ?? (q.spec.type === "rank" ? q.spec.items.map((_, i) => i) : undefined),
  settings: w.view.settings ?? (view?.kind === "sim" || view?.kind === "scene" ? startSettings(view) : undefined),
  arrows: w.view.arrows,
  points: w.view.graph?.map((y, i, a) => ({ x: i / (a.length - 1), y })),
});

export function canCheck(q: Question, w: Work): boolean {
  const r = w.response;
  switch (q.spec.type) {
    case "calculate": case "measure": return !!r.answer?.trim();
    case "fix": return r.line !== undefined;
    case "explain": return (r.text?.trim().length ?? 0) > 9;
    case "draw_forces": return !!w.view.arrows?.length;
    case "sketch": return !!w.view.graph?.some((y) => y !== 0.5);
    case "set": return !!w.view.settings;
    case "rank": return true;
    default: return !!r.choice;
  }
}

/** Marks the work and returns the next state. Unreadable answers don't count as a try. */
export function check(q: Question, w: Work, view?: View): Work {
  const m = mark(q, fullResponse(q, w, view), view);
  if (m.unread) return { ...w, mark: m };
  const tries = w.tries + 1;
  return { ...w, mark: m, tries, firstRight: tries === 1 ? m.right : w.firstRight, revealed: m.right !== false || (isChoice(q) && tries >= 2) };
}

type Props = { q: Question; w: Work; set: (w: Work) => void; locked?: boolean; given?: number; /** One more answer to a choice, such as "I'm not sure". */ extra?: { key: string; text: string } };

/** The answer area for every question type. */
export function AnswerBox({ q, w, set, locked, given = 0, extra }: Props) {
  const spec = q.spec, r = w.response;
  const put = (x: Partial<Response>) => set({ ...w, response: { ...r, ...x }, mark: w.mark?.right === false || w.mark?.unread ? undefined : w.mark });
  if (isChoice(q)) return <Choices options={[...q.solved.options!, ...(extra ? [extra] : [])]} value={r.choice} onChange={(choice) => put({ choice })} locked={locked} correct={w.revealed ? q.solved.correct : undefined} wrong={w.mark?.right === false ? r.choice : undefined} name={q.id} />;
  switch (spec.type) {
    case "calculate": {
      const constants = constantsFor(q);
      const lines = r.lines ?? [];
      return (
        <div className="space-y-5">
          {constants.length > 0 && <p className="flex flex-wrap gap-x-5 gap-y-1 text-base text-muted-foreground">{constants.map((c) => <span key={c.symbol}><Maths tex={`${c.symbol} = ${c.text}`} /></span>)}</p>}
          <div>
            <label htmlFor={`${q.id}-work`} className="mb-1.5 block text-base font-medium">Your working <span className="font-normal text-muted-foreground">one step on each line{given ? "" : ", if you like"}</span></label>
            <Textarea id={`${q.id}-work`} rows={Math.max(3, lines.length + 1)} value={lines.join("\n")} disabled={locked} onChange={(e) => put({ lines: e.target.value.split("\n") })} className="font-mono text-base" spellCheck={false} placeholder={"F = m*a\nF = 2.0*3.0"} />
            {w.mark?.work && w.mark.work.lines.some((l) => l.message) && (
              <ol className="mt-3 space-y-1.5 text-base">
                {w.mark.work.lines.map((l, i) => l.line.trim() && (
                  <li key={i} className="flex gap-2.5">
                    {l.status === "right" ? <Check className="mt-1 size-4 shrink-0 text-good" aria-label="Right" /> : l.status === "wrong" ? <X className="mt-1 size-4 shrink-0 text-destructive" aria-label="Needs another look" /> : <span className="w-4 shrink-0 text-center text-muted-foreground" aria-label="Not marked">–</span>}
                    <span><span className="font-mono">{l.line}</span>{l.status !== "right" || l.message !== "Right." ? <span className="block text-muted-foreground">{l.message}</span> : null}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
          <AmountInput bare={!/[A-Za-z°%Ωµμ]/.test(q.solved.answer ?? "N")} id={q.id} value={r.answer ?? ""} onChange={(answer) => put({ answer })} locked={locked} />
          {spec.direction && <Choices small options={[{ key: spec.direction.positive, text: spec.direction.positive }, { key: spec.direction.negative, text: spec.direction.negative }]} value={r.direction ?? undefined} onChange={(direction) => put({ direction })} locked={locked} name={`${q.id}-dir`} legend="Which one?" />}
        </div>
      );
    }
    case "measure":
      return <AmountInput bare={!/[A-Za-z°%Ωµμ]/.test(q.solved.answer ?? "N")} id={q.id} value={r.answer ?? ""} onChange={(answer) => put({ answer })} locked={locked} />;
    case "rank": {
      const order = r.order ?? spec.items.map((_, i) => i);
      const move = (i: number, d: number) => { const n = [...order]; [n[i], n[i + d]] = [n[i + d], n[i]]; put({ order: n }); };
      return (
        <div>
          <p className="mb-2 text-sm text-muted-foreground">Smallest at the top</p>
          <ol className="space-y-2">
            {order.map((item, i) => (
              <li key={item} className="flex items-center gap-2 rounded-lg border bg-card py-2 pr-2 pl-4">
                <span className="flex-1"><Inline>{spec.items[item].label}</Inline></span>
                <Button variant="ghost" size="icon" disabled={locked || i === 0} aria-label={`Move ${spec.items[item].label} up`} onClick={() => move(i, -1)}><ArrowUp /></Button>
                <Button variant="ghost" size="icon" disabled={locked || i === order.length - 1} aria-label={`Move ${spec.items[item].label} down`} onClick={() => move(i, 1)}><ArrowDown /></Button>
              </li>
            ))}
          </ol>
        </div>
      );
    }
    case "fix":
      return (
        <fieldset disabled={locked} className="space-y-2">
          <legend className="mb-2 text-sm text-muted-foreground">Choose the first line that goes wrong</legend>
          {q.solved.lines!.map((l, i) => (
            <label key={i} className={cn("flex min-h-12 cursor-pointer items-center gap-3 overflow-x-auto rounded-lg border bg-card px-4 py-2.5 has-checked:border-primary has-checked:bg-secondary", w.revealed && i === q.solved.wrongLine && "border-good")}>
              <input type="radio" name={q.id} className="size-4 shrink-0 accent-primary" checked={r.line === i} onChange={() => put({ line: i })} />
              <span className="w-5 shrink-0 text-sm text-muted-foreground">{i + 1}</span>
              <Maths tex={l.latex} />
            </label>
          ))}
        </fieldset>
      );
    case "explain":
      return (
        <div className="space-y-4">
          <Textarea aria-label="Your explanation" rows={4} value={r.text ?? ""} disabled={locked} onChange={(e) => put({ text: e.target.value })} />
          {w.revealed && <div className="space-y-2"><Rich>{spec.model_answer}</Rich><ul className="list-disc space-y-1 pl-5 text-muted-foreground">{spec.look_for.map((x) => <li key={x}><Inline>{x}</Inline></li>)}</ul></div>}
        </div>
      );
    default:
      return null;
  }
}

function AmountInput({ id, value, onChange, locked, bare }: { /** The answer is a plain number. */ bare: boolean; id: string; value: string; onChange: (v: string) => void; locked?: boolean }) {
  const q = value.trim() ? parseQuantity(value) : null;
  return (
    <div>
      <label htmlFor={`${id}-answer`} className="mb-1.5 block text-base font-medium">{bare ? "Answer, a number with no unit" : "Answer, with its unit"}</label>
      <Input id={`${id}-answer`} value={value} disabled={locked} onChange={(e) => onChange(e.target.value)} autoComplete="off" spellCheck={false} placeholder={bare ? "2.5" : "4.5e-3 N"} className="h-12 max-w-72 text-lg" aria-describedby={`${id}-read`} />
      <p id={`${id}-read`} className="mt-1.5 min-h-6 text-sm text-muted-foreground">{q ? `Reads as ${formatNumber(q.raw, Math.max(1, Math.min(6, value.replace(/(e|x|×|\*).*|[^\d]/gi, "").replace(/^0+/, "").length)))} ${prettyUnit(q.unit)}` : value.trim() ? "Not a number with a unit yet" : ""}</p>
    </div>
  );
}

export function Choices({ options, value, onChange, locked, correct, wrong, name, legend, small }: { options: { key: string; text: string }[]; value?: string; onChange: (k: string) => void; locked?: boolean; correct?: string; wrong?: string; name: string; legend?: string; small?: boolean }) {
  return (
    <fieldset disabled={locked} className={cn("space-y-2", small && "flex flex-wrap gap-2 space-y-0")}>
      {legend ? <legend className="mb-1.5 text-base font-medium">{legend}</legend> : <legend className="sr-only">Choose one</legend>}
      {options.map((o) => (
        <label key={o.key} className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-input bg-card px-4 py-2.5 transition-colors hover:bg-secondary has-checked:border-primary has-checked:bg-secondary has-disabled:cursor-default", correct === o.key && "border-good!", wrong === o.key && "border-destructive!")}>
          <input type="radio" name={name} className="size-4 shrink-0 accent-primary" checked={value === o.key} onChange={() => onChange(o.key)} />
          <span className="flex-1"><Inline>{o.text}</Inline></span>
          {correct === o.key ? <Check className="size-4 text-good" aria-label="This is what happens" /> : wrong === o.key ? <X className="size-4 text-destructive" aria-label="This isn't what happens" /> : null}
        </label>
      ))}
    </fieldset>
  );
}

export const CONFIDENCE = ["Guessing", "Unsure", "Fairly sure", "Certain"];
export function Confidence({ value, onChange, locked }: { value?: number; onChange: (n: number) => void; locked?: boolean }) {
  return (
    <fieldset disabled={locked}>
      <legend className="mb-1.5 text-base font-medium">How sure are you?</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {CONFIDENCE.map((c, i) => <button key={c} type="button" aria-pressed={value === i} onClick={() => onChange(i)} className={cn("min-h-11 rounded-lg border px-3 text-base transition-colors", value === i ? "border-primary bg-secondary" : "border-input bg-card hover:bg-secondary")}>{c}</button>)}
      </div>
    </fieldset>
  );
}

/** The working for a solved calculation. */
export function Working({ q, upto }: { q: Question; upto?: number }) {
  const all = q.solved.work!.flatMap((s) => [{ tex: s.latex, note: s.idea }, { tex: s.filledLatex, note: "" }, { tex: s.resultLatex, note: "" }]);
  return (
    <ol className="space-y-3">
      {all.slice(0, upto ?? all.length).map((l, i) => (
        <li key={i} className="space-y-1">
          {l.note && <p className="text-base text-muted-foreground"><Inline>{l.note}</Inline></p>}
          <Maths tex={l.tex} block />
        </li>
      ))}
    </ol>
  );
}

export function Feedback({ q, w }: { q: Question; w: Work }) {
  if (!w.mark) return null;
  const m = w.mark;
  return (
    <div role="status" className="space-y-3">
      <p className={cn("flex items-start gap-2.5 font-medium", m.right ? "text-good" : m.right === false ? "text-destructive" : "")}>
        {m.right ? <Check className="mt-1 size-5 shrink-0" aria-hidden /> : m.right === false ? <X className="mt-1 size-5 shrink-0" aria-hidden /> : null}
        <span><Inline>{m.message}</Inline></span>
      </p>
      {m.issues && m.issues.length > 1 && <ul className="list-disc space-y-1 pl-6">{m.issues.slice(1).map((i) => <li key={i.kind + i.name}>{i.message}</li>)}</ul>}
      {w.revealed && <Rich className="prose-width">{q.spec.why}</Rich>}
      {w.revealed && m.right === false && q.solved.answer && !isChoice(q) && <p>Answer: <span className="font-medium">{q.solved.answer}{q.solved.direction ? `, ${q.solved.direction}` : ""}</span></p>}
    </div>
  );
}
