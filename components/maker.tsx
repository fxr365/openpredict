"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Inline, Maths } from "@/components/rich-text";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { call } from "@/lib/api";
import { headings, LIMITS, openPdf, pagesToSee, pageTexts, renderPage, shrinkPhoto, waiting } from "@/lib/intake";
import { about, filled, learn, slow, timeLeft, type Leg, type Pace, type Runs } from "@/lib/pace";
import { sameIdea, sameName } from "@/lib/tools/bench";
import type { Lesson, Plan } from "@/lib/lesson/schema";
import { checkLesson, type Problem } from "@/lib/lesson-maker/check";
import { assemble, opening } from "@/lib/lesson-maker/assemble";
import { dropUntaught } from "@/lib/lesson/taught";
import type { PartResult, PlanAnswer, Reading, Review, Topic } from "@/lib/lesson-maker/pipeline";
import type { PartName } from "@/lib/lesson-maker/prompts";
import { drafts, get, graph, lessons, put, useStoreReady, type Draft } from "@/lib/store";
import type { PDFDocumentProxy } from "pdfjs-dist";

type Stage =
  | { at: "working"; label: string }
  | { at: "topics"; topics: { title: string; go: () => void }[]; note: string }
  | { at: "equations"; reading: Reading; pageText: string; title?: string }
  | { at: "plan" }
  | { at: "stopped"; message: string; retry?: () => void };

export function Maker() {
  const ready = useStoreReady(), id = useSearchParams().get("draft") ?? "";
  if (!ready) return null;
  return <Opened key={id} id={id} />;
}
/** Holds on to the draft it opened with, since a finished or refused draft is cleared while this page is still showing. */
function Opened({ id }: { id: string }) {
  const [draft] = useState(() => get<Draft>(`draft:${id}`));
  if (!draft) return <Stopped message="There's no lesson being made here." />;
  return <Making first={draft} />;
}

const Stopped = ({ message, retry }: { message: string; retry?: () => void }) => (
  <div className="mx-auto max-w-xl space-y-6 pt-10">
    <h1 className="text-2xl font-semibold">This stopped before it was finished</h1>
    <p role="alert">{message}</p>
    <div className="flex gap-2">{retry && <Button onClick={retry}>Try again</Button>}<Button asChild variant={retry ? "ghost" : "default"}><Link href="/">Start somewhere else</Link></Button></div>
  </div>
);

const OVER = { since: 0, done: true };

function Making({ first }: { first: Draft }) {
  const router = useRouter(), draft = useRef(get<Draft>(`draft:${first.id}`) ?? first), abort = useRef(new AbortController()), started = useRef(false);
  const [stage, setStage] = useState<Stage>({ at: "working", label: "Getting started" });
  const keep = (x: Partial<Draft>) => { draft.current = { ...draft.current, ...x }; put(`draft:${draft.current.id}`, draft.current); };
  const work = (label: string) => setStage({ at: "working", label });
  // Which stages have started and finished, for the progress bar. Parts kept from an earlier visit are already done.
  const [runs, setRuns] = useState<Runs>(() => Object.fromEntries([...(draft.current.plan ? ["plan"] : []), ...Object.keys(draft.current.parts)].map((l) => [l, OVER])));
  const mark = (x: Runs) => setRuns((r) => ({ ...r, ...x }));
  const timed = async <T,>(l: Leg, f: () => Promise<T>): Promise<T> => {
    const since = Date.now();
    mark({ [l]: { since } });
    const r = await f();
    put("pace", learn(get<Pace>("pace") ?? {}, l, (Date.now() - since) / 1000));
    mark({ [l]: { since, done: true } });
    return r;
  };
  const send = <T,>(body: object, onLabel?: (l: string) => void) => call<T>("/api/lesson", body, onLabel, abort.current.signal);
  /** Runs a step, and offers to repeat only that step if it fails. */
  const step = useCallback((f: () => Promise<void>) => {
    f().catch((e: Error) => { if (e.name !== "AbortError") setStage({ at: "stopped", message: e.message, retry: () => step(f) }); });
  }, []);

  // ---------- Plan ----------
  const plan = useCallback(async (isTopic: boolean) => {
    work("Finding the main idea");
    mark({ find: OVER, read: OVER });
    const a = await timed("plan", () => send<PlanAnswer>({ step: "plan", text: draft.current.text, isTopic, earlier: graph().bubbles.map((b) => b.name).slice(0, 60) }));
    if (a.status === "ok" && a.plan) { keep({ plan: a.plan }); return setStage({ at: "plan" }); }
    if (a.status === "too_wide") return setStage({ at: "topics", note: "That covers more than one main idea. One lesson covers one, so choose where to start.", topics: a.topics!.map((t) => ({ title: t, go: () => { keep({ text: isTopic ? t : `Topic to teach: ${t}\n\n${draft.current.text}`.slice(0, 20000) }); step(() => plan(isTopic)); } })) });
    waiting.delete(draft.current.id);
    put(`draft:${draft.current.id}`, undefined);
    setStage({ at: "stopped", message: a.message || (a.status === "not_physics" ? "This doesn't look like physics, so there's no lesson to make from it." : "This part of physics isn't supported yet.") });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- Read ----------
  const readPages = useCallback(async (doc: PDFDocumentProxy, from: number, to: number, title?: string) => {
    work("Reading the pages");
    const { reading, all } = await timed("read", async () => {
      const texts = await pageTexts(doc, from, to), see = pagesToSee(texts), images = [], all = texts.map((t) => t.text).join("\n\n");
      for (const n of see) images.push(await renderPage(doc, n));
      if (!see.length) return { all, reading: { text: "", equations: [], readable: true } };
      work("Reading the equations");
      return { all, reading: await send<Reading>({ step: "read", images }) };
    });
    void doc.loadingTask.destroy();
    if (all.trim().length < 80 && !reading.readable) return setStage({ at: "stopped", message: "Those pages were too hard to read. Try a clearer scan, or paste the text." });
    confirm(reading, all, title);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const confirm = (reading: Reading, pageText: string, title?: string) => {
    if (reading.equations.length) return setStage({ at: "equations", reading, pageText, title });
    useText(reading, pageText, title);
  };
  const useText = (r: Reading, pageText: string, title?: string) => {
    waiting.delete(draft.current.id); // the file is no longer needed
    const text = [title && `Topic to teach: ${title}`, r.equations.length && `Equations, checked by the learner:\n${r.equations.join("\n")}`, r.text, pageText, draft.current.text].filter(Boolean).join("\n\n").slice(0, 20000);
    if (text.trim().length < 20) return setStage({ at: "stopped", message: "There wasn't enough readable text there. Try a clearer photo, or paste the text." });
    keep({ text });
    step(() => plan(false));
  };
  const read = useCallback(async () => {
    const files = waiting.get(draft.current.id);
    if (!files?.length) return setStage({ at: "stopped", message: "The file isn't open any more. Add it again from the home page." });
    if (draft.current.source.kind === "photo") {
      work("Reading your photos");
      const reading = await timed("read", async () => send<Reading>({ step: "read", images: await Promise.all(files.map(shrinkPhoto)) }));
      if (!reading.readable) return setStage({ at: "stopped", message: "That was too hard to read. Try a sharper photo in better light, or type the main points instead." });
      return confirm(reading, "");
    }
    work("Opening the PDF");
    const { doc, topics } = await timed("find", async () => {
      const doc = await openPdf(files[0]);
      if (doc.numPages <= LIMITS.topicPages) return { doc };
      work("Looking for topics");
      const found = await headings(doc, work);
      return { doc, topics: found.length ? await send<Topic[]>({ step: "topics", headings: found, pages: doc.numPages }) : undefined };
    });
    if (!topics) return readPages(doc, 1, Math.min(doc.numPages, LIMITS.topicPages));
    if (!topics.length) return setStage({ at: "stopped", message: "No physics topics turned up in that PDF." });
    setStage({ at: "topics", note: `There are ${topics.length} topics in this PDF. One lesson covers one.`, topics: topics.map((t) => ({ title: t.title, go: () => step(() => readPages(doc, t.from, t.to, t.title)) })) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readPages]);

  // ---------- Build ----------
  const build = useCallback(async () => {
    const d = () => draft.current, plan = d().plan!, labels = new Map<PartName, string>();
    const existing = graph().bubbles.map(({ name, aka, sentence, area }) => ({ name, aka, sentence, area })).slice(0, 120);
    const part = async (p: PartName, problems?: string[]) => {
      if (d().parts[p] && !problems) return mark({ [p]: OVER });
      const open = p !== "open" && d().parts.open ? opening(d().parts.open!) : undefined;
      const r = await send<PartResult>({ step: "part", part: p, plan, text: d().text.slice(0, 6000), open, existing, problems: problems?.slice(0, 12).map((x) => x.slice(0, 600)) }, (l) => { labels.set(p, l); work(l); });
      keep({ parts: { ...d().parts, [p]: r } });
    };
    keep({ stage: "build" });
    work("Setting up the opening");
    await timed("open", () => part("open"));
    work("Building the model and the problems");
    // If one part fails, the others still finish and are kept.
    const rest = await Promise.allSettled((["model", "practice", "checks"] as const).map((p) => timed(p, () => part(p))));
    const failed = rest.find((r) => r.status === "rejected");
    if (failed) throw (failed as PromiseRejectedResult).reason;
    const put4 = () => assemble(d().id.replace(/[^\w-]/g, ""), plan, d().parts as Record<PartName, PartResult>, d().source, Date.now());
    let lesson = put4(), problems: Problem[] = [];
    await timed("review", async () => { for (let round = 0; ; round++) {
      work("Checking the answers");
      problems = checkLesson(lesson);
      if (!problems.length) {
        work("Reading it through once more");
        const r = await send<Review>({ step: "review", lesson, text: d().text.slice(0, 6000) });
        lesson = r.lesson;
        if (!r.redo.length || round >= 2) { lesson.reviewNotes = r.redo.map((x) => x.message); break; }
        problems = r.redo;
      }
      if (round >= 2) break;
      work("Fixing what didn't pass");
      for (const p of new Set(problems.map((x) => (x.part === "whole" ? "practice" : x.part)))) await part(p, problems.filter((x) => x.part === p || x.part === "whole").map((x) => x.message));
      // A question that still asks about something the lesson hasn't taught is left out.
      lesson = dropUntaught(put4());
    } });
    if (checkLesson(lesson).length) throw new Error("This lesson didn't pass its checks, so it wasn't opened. Trying again usually works.");
    put(`lesson:${lesson.id}`, lesson);
    put(`draft:${d().id}`, undefined);
    waiting.delete(d().id);
    router.replace(`/lesson/${lesson.id}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const d = draft.current;
    if (d.stage === "build") step(build);
    else if (d.plan) setStage({ at: "plan" });
    else if ((d.source.kind === "pdf" || d.source.kind === "photo") && !(d.text && !waiting.has(d.id))) step(read);
    else step(() => plan(d.source.kind === "topic"));
    // Unfinished drafts from earlier visits are cleared, apart from the newest few.
    for (const old of drafts().filter((x) => x.id !== d.id).slice(3)) put(`draft:${old.id}`, undefined);
  }, [build, plan, read, step]);

  const kind = draft.current.source.kind, file = kind === "pdf" || kind === "photo" ? kind : null;
  if (stage.at === "stopped") return <Stopped message={stage.message} retry={stage.retry} />;
  if (stage.at === "topics") return <Topics note={stage.note} topics={stage.topics} />;
  if (stage.at === "equations") return <Equations reading={stage.reading} onDone={(equations) => useText({ ...stage.reading, equations }, stage.pageText, stage.title)} />;
  if (stage.at === "plan") return <PlanReview plan={draft.current.plan!} onChange={(p) => keep({ plan: p })} onGo={(p) => { keep({ plan: p, parts: {} }); step(build); }} />;
  return (
    <div className="mx-auto max-w-xl space-y-8 pt-16 text-center">
      <div role="status"><h1 className="text-2xl font-semibold">{stage.label}</h1></div>
      <HowFar runs={runs} legs={[...(file ? FILE_LEGS[file] : []), "plan", "open", "model", "practice", "checks", "review"]} />
      <p className="text-muted-foreground">{draft.current.stage === "build" ? "Finished parts are kept if you leave." : file ? "Your file stays on this device. Text and pictures from the pages you choose go to an AI provider to make the lesson, and the file is dropped when that's done." : "You'll check the plan before the lesson is written."}</p>
    </div>
  );
}

const FILE_LEGS = { pdf: ["find", "read"], photo: ["read"] } satisfies Record<string, Leg[]>;
/** One bar for each stage, filled when that stage really finishes, and an estimate of the time left. */
function HowFar({ runs, legs }: { runs: Runs; legs: Leg[] }) {
  const [now, setNow] = useState(Date.now), pace = get<Pace>("pace") ?? {};
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const done = legs.filter((l) => runs[l]?.done).length, count = `${done} of ${legs.length} stages done`;
  return (
    <div className="space-y-3">
      <div role="progressbar" aria-label="Making your lesson" aria-valuemin={0} aria-valuemax={legs.length} aria-valuenow={done} aria-valuetext={count} className="flex gap-1.5">
        {legs.map((l) => <span key={l} className="h-2 flex-1 overflow-hidden rounded-full bg-secondary"><span className="block h-full rounded-full bg-primary transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${filled(pace, runs, l, now) * 100}%` }} /></span>)}
      </div>
      <p className="flex flex-wrap justify-between gap-x-4"><span>{count}</span><span>{about(timeLeft(pace, runs, legs, now))} left</span></p>
      {slow(pace, runs, legs, now) && <p className="text-muted-foreground">This stage is taking longer than usual, but it&apos;s still going.</p>}
    </div>
  );
}

function Topics({ note, topics }: { note: string; topics: { title: string; go: () => void }[] }) {
  const [find, setFind] = useState("");
  const shown = topics.filter((t) => t.title.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold">Choose one topic</h1>
      <p className="text-muted-foreground">{note}</p>
      {topics.length > 10 && <Input type="search" aria-label="Find a topic" placeholder="Find a topic" value={find} onChange={(e) => setFind(e.target.value)} />}
      <ul>{shown.map((t, i) => <li key={i}><button type="button" onClick={t.go} className="min-h-12 w-full rounded-lg px-4 py-2 text-left transition-colors hover:bg-card">{t.title}</button></li>)}</ul>
    </div>
  );
}

function Equations({ reading, onDone }: { reading: Reading; onDone: (e: string[]) => void }) {
  const [eqs, setEqs] = useState(reading.equations);
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold">Are these equations right?</h1>
      <p className="text-muted-foreground">They were read from your pages. Fix any that came out wrong, or clear ones that don&apos;t belong.</p>
      <ul className="space-y-5">
        {eqs.map((e, i) => <li key={i} className="space-y-2"><Maths tex={e} block className="min-h-8" /><Input aria-label={`Equation ${i + 1}`} className="font-mono text-base" value={e} maxLength={300} onChange={(v) => setEqs(eqs.map((x, j) => (j === i ? v.target.value : x)))} spellCheck={false} /></li>)}
      </ul>
      <Button size="lg" onClick={() => onDone(eqs.map((e) => e.trim()).filter(Boolean))}>These are right</Button>
    </div>
  );
}

function PlanReview({ plan, onChange, onGo }: { plan: Plan; onChange: (p: Plan) => void; onGo: (p: Plan) => void }) {
  const [p, setP] = useState(plan);
  const set = (x: Partial<Plan>) => { const n = { ...p, ...x }; setP(n); onChange(n); };
  const g = graph(), met = g.bubbles.map((b) => b.name), knows = p.known ?? p.needs.filter((n) => g.bubbles.some((b) => sameIdea(b, n)));
  const same = lessons().find((l) => sameName(l.plan.title, p.title) || (l.ideas[0] && l.plan.area === p.area && (sameIdea(l.ideas[0], p.title) || sameName(l.plan.mainIdea, p.mainIdea))));
  const area = "space-y-1.5";
  const ok = p.title.trim().length >= 3 && p.mainIdea.trim().length >= 10 && p.misconception.wrong.trim().length >= 8;
  return (
    <div className="mx-auto max-w-2xl space-y-7">
      <h1 className="text-2xl font-semibold">Here&apos;s the plan</h1>
      {same && <div className="rounded-2xl bg-secondary p-5"><p>You already made a lesson on this: {same.plan.title}.</p><Button asChild variant="link" className="h-auto min-h-11 px-0"><Link href={`/lesson/${same.id}`}>Open that one</Link></Button></div>}
      <div className={area}><label htmlFor="p-title" className="font-medium">Topic</label><Input id="p-title" value={p.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} /></div>
      <div className={area}><label htmlFor="p-idea" className="font-medium">Main idea</label><Textarea id="p-idea" value={p.mainIdea} maxLength={400} onChange={(e) => set({ mainIdea: e.target.value })} /></div>
      <div className={area}><label htmlFor="p-wrong" className="font-medium">Common wrong idea to clear up</label><Textarea id="p-wrong" value={p.misconception.wrong} maxLength={240} onChange={(e) => set({ misconception: { ...p.misconception, wrong: e.target.value } })} /></div>
      {p.needs.length > 0 && (
        <fieldset>
          <legend className="font-medium">It builds on these. Tick what you know</legend>
          {p.needs.map((n) => (
            <label key={n} className="flex min-h-11 cursor-pointer items-center gap-3">
              <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={knows.includes(n)} onChange={(e) => set({ known: e.target.checked ? [...knows, n] : knows.filter((k) => k !== n) })} />
              <span><Inline>{n}</Inline></span>
            </label>
          ))}
        </fieldset>
      )}
      {p.equations.length > 0 && <div className={area}><p className="font-medium">Equations</p><p className="font-mono text-base text-muted-foreground">{p.equations.map((e) => e.equation).join("   ")}</p></div>}
      {p.notCovered.length > 0 && <p className="text-muted-foreground">Some of this can&apos;t be calculated here yet, so it won&apos;t have graded numbers: {p.notCovered.join("; ")}.</p>}
      <Button size="lg" disabled={!ok} onClick={() => onGo({ ...p, known: [...new Set([...knows, ...met])].slice(0, 60) })}>{same ? "Make a new one" : "Make this lesson"}</Button>
    </div>
  );
}
