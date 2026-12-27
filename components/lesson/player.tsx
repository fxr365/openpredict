"use client";
import { ArrowLeft, LifeBuoy, Lightbulb, MessageCircle, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ConnectIdeas } from "@/components/graph/connect";
import { Inline, Maths, Rich } from "@/components/rich-text";
import { Status } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SKETCH_POINTS } from "@/components/sims/graph-view";
import { HANDS_ON } from "@/data/hands-on";
import { likelyCause } from "@/lib/graph";
import { prettyUnit } from "@/lib/physics";
import { canCoach } from "@/lib/lesson/coachable";
import { ALONE, onScreen } from "@/lib/lesson/onscreen";
import { givensFor, hintsFor, isChoice } from "@/lib/lesson/questions";
import { before, here, isGentle, keyOf, pickMixed, pickWarmup, screens, stepsOf, UNSURE } from "@/lib/lesson/screens";
import { isReview, REFRESHERS, type AnyLesson, type Depth, type Lesson, type Question, type Review, type View } from "@/lib/lesson/schema";
import { sketchKind } from "@/lib/lesson/views";
import { finishLesson, get, graph, lesson as getLesson, lessons, mistakes, progress as getProgress, put, saveMistake, solvedIdeas, type Progress, type Saved } from "@/lib/store";
import { cn } from "cn";
import { Ask } from "./ask";
import { Coach } from "./coach";
import { Explain } from "./explain";
import { AnswerBox, canCheck, check, Choices, Confidence, CONFIDENCE, Feedback, freshWork, fullResponse, Working, type Work } from "./question";
import { Refresher } from "./refreshers";
import { ViewPanel, type ViewState } from "./view-panel";

const usedBefore = () => new Set(lessons().flatMap((l) => [...(getProgress(l.id)?.warmup ?? [])].map((r) => `${r.lesson}/${r.question}`)));
export function newProgress(l: AnyLesson): Progress {
  const earlier = lessons().filter((x) => x.id !== l.id).map((lesson) => ({ lesson, progress: getProgress(lesson.id) }));
  return { screen: 0, route: "full", depth: get<Depth>("depth") ?? "course", started: Date.now(), answers: {}, notes: {}, reports: [], warmup: pickWarmup(l, earlier, mistakes(), usedBefore()), mixed: pickMixed(l, earlier, mistakes()) };
}
/** A question from this lesson, or "lesson/question" from an earlier one. */
const find = (l: AnyLesson, ref: string): { lesson: AnyLesson; q: Question } | null => {
  const [a, b] = ref.includes("/") ? ref.split("/") : [l.id, ref];
  const from = a === l.id ? l : getLesson(a), q = from?.questions[b];
  return from && q ? { lesson: from, q } : null;
};
const blankView = (v?: View): ViewState => {
  const k = sketchKind(v);
  return k === "graph" ? { graph: Array(SKETCH_POINTS).fill(0.5) } : k === "arrows" ? { sketch: { arrows: [0, 0] } } : k === "path" ? { sketch: { path: Array(5).fill(0) } } : v?.kind === "forces" ? { arrows: [] } : {};
};
const movable = (v: View) => v.kind === "sim" || v.kind === "scene";
/** One try, no hints. */
const SINGLE = ["precheck", "ready", "transfer", "exit", "warmup"];
type Panel = null | "hint" | "maths" | "words" | "equations" | "coach" | "report" | "example" | "ask";

export function Player({ lesson: saved_ }: { lesson: AnyLesson }) {
  // A review has no opening, model, practice or checks, and none of the screens below that use them.
  const lesson = saved_ as Lesson, review = isReview(saved_) ? saved_.review : undefined;
  const router = useRouter();
  const [p, setP] = useState<Progress>(() => getProgress(lesson.id) ?? newProgress(lesson));
  const [works, setWorks] = useState<Record<string, Work>>({});
  const [panel, setPanel] = useState<Panel>(null);
  const [free, setFree] = useState<ViewState>({});
  /** Screens left with "Continue" since the page was opened. */
  const [left, setLeft] = useState<string[]>([]);
  const title = useRef<HTMLHeadingElement>(null);

  const order = (x: Progress) => screens(saved_, x).filter((s) => s.kind !== "question" || find(lesson, s.id));
  const all = order(p), index = here(all, p), s = all[index];
  // Built on what is stored now, because the coach can answer after the learner has moved on.
  const save = (x: Partial<Progress>) => { const n = { ...(getProgress(lesson.id) ?? p), ...x }; setP(n); put(`progress:${lesson.id}`, n); };

  // The question on this screen, if it has one.
  const ref = s.kind === "question" ? s.id : s.kind === "predict" || s.kind === "again" ? lesson.open.question : s.kind === "faded" ? lesson.practice.faded : null;
  const key = s.kind === "again" ? `again:${ref}` : (ref ?? s.kind);
  const found = ref ? find(lesson, ref) : null, q = found?.q;
  const viewId = s.kind === "ready" ? lesson.ready.view : s.kind === "run" || s.kind === "explain" || s.kind === "gap" || s.kind === "again" || s.kind === "predict" ? lesson.open.view : s.kind === "model" ? lesson.model.diagram : s.kind === "graph" ? lesson.model.graph : s.kind === "worked" || s.kind === "worked2" ? lesson.questions[lesson.practice[s.kind]!].spec.view : q?.spec.view;
  const view = viewId ? (found?.lesson ?? lesson).views[viewId] : undefined;
  const role = s.kind === "question" ? s.role : s.kind;
  const saved = p.answers[key];
  /** They went back to a prediction they made. It stays as it was, because they have seen what happens. */
  const guessed = s.kind === "predict" && !!p.prediction;
  const w: Work = works[key] ?? (guessed ? { ...freshWork(), response: { choice: p.prediction!.choice }, note: p.prediction!.reason, confidence: p.prediction!.choice === UNSURE ? undefined : p.prediction!.confidence, view: { ...blankView(view), ...(p.prediction!.sketch && { sketch: p.prediction!.sketch }) } } : saved ? { ...freshWork(), response: saved.response, view: { ...blankView(view), ...(saved.response.settings && { settings: saved.response.settings }), ...(saved.response.arrows && { arrows: saved.response.arrows }), ...(saved.response.points && { graph: saved.response.points.map((q) => q.y) }) }, tries: saved.tries, hints: saved.hints, revealed: saved.shown !== false, confidence: saved.confidence, firstRight: saved.firstRight, mark: saved.shown === false ? undefined : { right: saved.right, message: saved.right === null ? "You've done this one." : saved.right ? "You got this one." : "You've tried this one." } } : { ...freshWork(), view: blankView(view) });
  const setW = (n: Work) => setWorks((x) => ({ ...x, [key]: n }));
  const single = SINGLE.includes(role);
  const asksConfidence = role === "predict" || role === "exit" || role === "transfer";

  /** Saves, then moves to the next screen or the one named. What was saved can change the order, so the place is looked up in the new one. */
  const go = (x: Partial<Progress> = {}, to?: string) => {
    const list = order({ ...(getProgress(lesson.id) ?? p), ...x }), at = to ? list.findIndex((n) => keyOf(n) === to) : Math.min(list.findIndex((n) => keyOf(n) === keyOf(s)) + 1, list.length - 1);
    setPanel(null);
    setFree({});
    if (!to) setLeft((n) => [...n, keyOf(s)]);
    save({ ...x, screen: at, at: keyOf(list[at]) });
  };
  const next = () => go(), back = before(all, index, p);
  const place = keyOf(s);
  useEffect(() => { window.scrollTo(0, 0); title.current?.focus({ preventScroll: true }); }, [place]);

  const record = (n: Work) => {
    const a: Saved = { right: n.mark!.right, tries: n.tries, hints: n.hints, response: fullResponse(q!, n, view), at: Date.now(), confidence: n.confidence, firstRight: n.firstRight, shown: n.revealed };
    if (n.mark?.mistake && n.tries === 1) saveMistake({ text: n.mark.mistake, concepts: q!.spec.concepts, lesson: found!.lesson.id, question: q!.id });
    return { answers: { ...p.answers, [key]: a } };
  };
  const submit = () => {
    if (guessed) return next();
    if (role === "predict") return go({ prediction: unsure ? { choice: UNSURE, reason: "", confidence: 0 } : { choice: w.response.choice!, reason: w.note!.trim(), confidence: w.confidence!, sketch: w.view.sketch } });
    let n = check(q!, w, view);
    if (n.mark?.unread) return setW(n);
    if (single) n = { ...n, revealed: true };
    if (role !== "precheck") { setW(n); return save(record(n)); }
    // The pre-check gives nothing away before the prediction. Learners who pass it start at the problems.
    const done = record(n), asked = lesson.checks.precheck;
    go({ ...done, ...(asked.every((id) => done.answers[id]) && { route: asked.every((id) => done.answers[id].firstRight) ? "problems" as const : "full" as const }) });
  };
  const giveUp = () => { const n: Work = { ...w, revealed: true, mark: w.mark ?? { right: false, message: "Here is how it works out." } }; setW(n); save(record(n)); };

  /** Not knowing is an honest answer. In the pre-check it leads to the full teaching, because nothing is revealed before the prediction. */
  const dontKnow = () => {
    if (role === "precheck") return go({ known: "little", route: "full" }, "ready");
    const n: Work = { ...w, revealed: true, firstRight: false, mark: { right: null, message: "That's fine. Here is how it works out." } };
    setW(n); save(record(n));
  };

  const hints = q && !single && role !== "predict" && role !== "again" ? hintsFor(q) : [];
  const unsure = role === "predict" && w.response.choice === UNSURE;
  const ready = guessed || unsure || q && canCheck(q, w) && (!asksConfidence || w.confidence !== undefined) && (role !== "predict" || (w.note?.trim().length ?? 0) >= 5) && !(w.mark?.right === false && !w.revealed && !changedSince(w));
  const coaching = canCoach(q, role, w.tries) && !w.revealed;
  const aside = panel === "maths" || panel === "words" || panel === "report" || (panel === "coach" && coaching) || panel === "example" || panel === "equations" || panel === "ask";
  const setDepth = (depth: Depth) => { put("depth", depth); save({ depth }); };

  // ---------- What the view shows ----------
  const pre = p.prediction;
  const hideGoal = q?.spec.type === "set" && !w.tries ? [q.spec.readout] : undefined;
  const playing = s.kind === "ready" || s.kind === "run" || s.kind === "explain" || s.kind === "gap" || s.kind === "again" || s.kind === "graph" || s.kind === "model";
  const reveal = s.kind === "graph" ? !!w.revealed : playing || w.revealed || q?.spec.type === "set" || s.kind === "worked" || s.kind === "worked2";
  const viewState: ViewState = playing && s.kind !== "graph" ? { ...free, sketch: s.kind !== "ready" && pre?.sketch?.arrows?.some(Boolean) || pre?.sketch?.path?.some(Boolean) ? pre.sketch : undefined } : role === "predict" ? w.view : { ...w.view, sketch: undefined };
  const onView = (v: ViewState) => (playing && s.kind !== "graph" ? setFree(v) : setW({ ...w, view: v, mark: w.mark?.right === false ? undefined : w.mark }));
  const locked = role === "predict" ? guessed : w.revealed;

  const heading = s.kind === "start" ? lesson.plan.title : s.kind === "question" ? s.title : { ready: "Start with the basics", predict: "What do you think will happen?", run: "Now watch what happens", explain: "Why it happens", gap: "Two explanations", again: pre?.choice === UNSURE ? "Now answer it yourself" : "Answer it again", model: "The model", graph: "Its shape", equations: "Key equations", compare: "Two fields side by side", worked: "A worked example", worked2: "A harder example", faded: "Finish the working", summary: "How it went", connect: "Connect your ideas" }[s.kind];
  const wide = !!view, steps = stepsOf(lesson), from = review?.problems.find((x) => x.question === ref);

  // ---------- What the AI is told when the learner asks about the screen ----------
  const alone = s.kind === "question" && ALONE.includes(s.role) && !w.revealed;
  const example = s.kind === "worked" || s.kind === "worked2" ? lesson.questions[lesson.practice[s.kind]!] : undefined;
  // Before the prediction, the AI gets that question too, so that it doesn't tell them what happens.
  const soon = !review && (s.kind === "start" || s.kind === "ready");
  const asked = q ?? example ?? (soon ? lesson.questions[lesson.open.question] : undefined);
  const asking = {
    lesson: { title: lesson.plan.title, level: lesson.plan.level, functions: lesson.plan.functions, words: lesson.ready?.words ?? [], mainIdea: s.step >= 3 || review ? lesson.plan.mainIdea : undefined },
    screen: { step: steps[s.step], number: s.step + 1, of: steps.length, title: heading, role, text: onScreen(saved_, p, s, w.revealed || guessed).slice(0, 12_000), from: found && found.lesson.id !== lesson.id ? found.lesson.plan.title : undefined },
    depth: p.depth, question: asked, soon, revealed: !!example || (!!q && (w.revealed || guessed)),
    view, questionView: asked?.spec.view && asked.spec.view !== view?.id ? (found?.lesson ?? lesson).views[asked.spec.view] : undefined, settings: viewState.settings,
    response: q ? fullResponse(q, w, view) : {}, tries: q ? w.tries : 0, hints: q ? w.hints : 0,
  };

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-3 sm:gap-4 sm:px-6">
          <Button asChild variant="ghost" size="icon"><Link href="/" aria-label="Leave the lesson. Your progress is saved."><X /></Link></Button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-muted-foreground" id="step-name">{steps[s.step]}<span className="sr-only">, step {s.step + 1} of {steps.length}</span></p>
            <div className="mt-1.5 flex gap-1" role="progressbar" aria-labelledby="step-name" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={s.step + 1}>
              {steps.map((n, i) => <span key={n} className={cn("h-1 flex-1 rounded-full", i < s.step ? "bg-muted-foreground" : i === s.step ? "bg-primary" : "bg-secondary")} />)}
            </div>
          </div>
          <span className="hidden sm:block"><Status lesson={lesson} /></span>
          <Popover>
            <PopoverTrigger asChild><Button variant="ghost" size="icon" aria-label="Help"><LifeBuoy /></Button></PopoverTrigger>
            <PopoverContent align="end" className="w-64 p-2">
              {(([["maths", "Maths refreshers"], ...(lesson.ready?.words.length && s.kind !== "start" && s.kind !== "ready" && s.step < 6 ? [["words", "Words to know"]] : []), ...(p.route === "problems" && s.step === 5 ? [["example", "See a worked example"]] : []), ...(!review && lesson.model.equations && s.step === 5 ? [["equations", "Key equations"]] : []), ["report", "Something's wrong here"]]) as [Panel, string][]).map(([k, name]) => (
                <PopoverClose asChild key={k}><button type="button" onClick={() => setPanel(k)} className="flex min-h-11 w-full items-center rounded-lg px-3 text-left hover:bg-secondary">{name}</button></PopoverClose>
              ))}
              <div className="px-1 pt-1 sm:hidden"><Status lesson={lesson} /></div>
            </PopoverContent>
          </Popover>
        </div>
      </header>

      <main className={cn("mx-auto grid gap-8 px-4 pt-8 pb-24 sm:px-6 lg:pt-12", wide ? "max-w-7xl lg:grid-cols-2 lg:gap-12" : s.kind === "connect" ? "max-w-6xl" : s.kind === "compare" ? "max-w-4xl" : "max-w-2xl", !wide && aside && "lg:mr-[max(29rem,calc(50vw-21rem))]")}>
        {view && (
          <section aria-label="Interactive" className="lg:order-2">
            <div className="rounded-3xl border bg-card p-4 sm:p-6 lg:sticky lg:top-24">
              <ViewPanel key={`${s.kind}-${view.id}`} view={view} state={viewState} onState={s.kind === "model" || guessed || (locked && !playing && !movable(view)) ? undefined : onView} reveal={reveal} controls={s.kind === "predict" || (q && isChoice(q) && !w.revealed && s.kind === "question" && movable(view)) ? [] : q?.spec.type === "set" ? q.spec.controls : undefined} hideReadouts={hideGoal} autoPlay={s.kind === "run"} />
            </div>
          </section>
        )}
        <section className="min-w-0 space-y-7">
          {back && <Button variant="ghost" size="sm" className="mb-3 -ml-3 text-muted-foreground" onClick={() => go({}, keyOf(back))}><ArrowLeft />Back</Button>}
          <h1 ref={title} tabIndex={-1} className="text-2xl font-semibold outline-none sm:text-[1.75rem] sm:leading-tight">{heading}</h1>
          {s.kind === "start" && <Start lesson={saved_} onNext={(known) => go({ known })} />}
          {s.kind === "ready" && (
            <>
              {p.known === "yes" && <p className="text-muted-foreground">Not all three were right, so here is the full lesson.</p>}
              <Rich className="prose-width">{lesson.ready.intro}</Rich>
              {lesson.ready.words.length > 0 && <Words ready={lesson.ready} />}
              {lesson.ready.example && <div className="prose-width"><h2 className="mb-1 text-lg font-semibold">For example</h2><Rich>{lesson.ready.example}</Rich></div>}
              <Button size="lg" onClick={next}>Continue</Button>
            </>
          )}
          {s.kind === "compare" && review && <Compare review={review} note={p.notes.compare ?? ""} onNote={(compare) => save({ notes: { ...p.notes, compare } })} onNext={next} />}
          {s.kind === "run" && <Run lesson={lesson} p={p} view={view!} works={w} setW={setW} onNext={next} />}
          {s.kind === "explain" && <><Explain text={lesson.open.explanation} depth={p.depth} onDepth={setDepth} /><Button size="lg" onClick={next}>Continue</Button></>}
          {s.kind === "gap" && <Gap lesson={lesson} explained={isGentle(p)} w={w} setW={setW} onNext={(note) => go({ notes: { ...p.notes, gap: note } })} depth={p.depth} onDepth={setDepth} onReveal={(note) => save({ notes: { ...p.notes, gap: note } })} />}
          {s.kind === "model" && (
            <>
              <Explain text={lesson.model.model} depth={p.depth} onDepth={setDepth} />
              <div className="space-y-4 border-t pt-6">
                <Maths tex={lesson.model.equation.latex} block className="text-lg" />
                <Symbols of={lesson.model.equation.symbols} />
              </div>
              <OwnWords id={`${lesson.id}-model`} ask="Say the main idea in one sentence, in your own words." value={p.notes.model ?? ""} onNext={(v) => go({ notes: { ...p.notes, model: v } })} />
            </>
          )}
          {s.kind === "graph" && view && <GraphScreen view={view} w={w} setW={setW} onNext={next} />}
          {s.kind === "equations" && (
            <>
              <EquationList lesson={lesson} />
              {lesson.model.slip && <div className="prose-width border-t pt-6"><p className="mb-1 font-medium">Easy to get wrong</p><Rich>{lesson.model.slip}</Rich></div>}
              <Button size="lg" onClick={next}>Continue</Button>
            </>
          )}
          {(s.kind === "worked" || s.kind === "worked2") && <Worked key={s.kind} seen={left.includes(s.kind)} q={lesson.questions[lesson.practice[s.kind]!]} whys={s.kind === "worked" ? lesson.practice.whys : []} onNext={next} />}
          {s.kind === "summary" && <Summary lesson={saved_} p={p} onNext={() => { finishLesson(lesson.id); next(); }} />}
          {s.kind === "connect" && <ConnectIdeas lessonId={lesson.id} onDone={() => router.push("/")} />}

          {q && (
            <>
              {role === "contradiction" && <div className="prose-width"><p className="mb-1 text-sm text-muted-foreground">A tempting idea</p><Rich>{lesson.model.wrongIdea}</Rich></div>}
              {role === "predict" && <p className="text-muted-foreground">{guessed ? "This was your guess. It stays as it was, because you've seen what happens." : "Take a guess. It's never graded, and wrong guesses are useful."}</p>}
              <Rich className="prose-width">{q.spec.prompt}</Rich>
              {s.kind === "faded" && <Working q={q} upto={q.solved.work!.length * 3 - 2} />}
              {role === "predict" && !guessed && sketchKind(view) === "arrows" && <p className="text-muted-foreground">If you like, drag the two amber arrows to show the force you expect on each charge.</p>}
              {role === "predict" && !guessed && sketchKind(view) === "path" && <p className="text-muted-foreground">If you like, drag the amber points to sketch the path you expect.</p>}
              <AnswerBox q={q} w={w} set={setW} locked={locked} given={s.kind === "faded" ? 1 : 0} extra={role === "predict" ? { key: UNSURE, text: "I'm not sure" } : undefined} />
              {role === "predict" && !unsure && (
                <div>
                  <label htmlFor="reason" className="mb-1.5 block text-base font-medium">Why do you think so? <span className="font-normal text-muted-foreground">One sentence</span></label>
                  <Textarea id="reason" rows={2} disabled={guessed} value={w.note ?? ""} onChange={(e) => setW({ ...w, note: e.target.value })} />
                </div>
              )}
              {asksConfidence && !unsure && <Confidence value={w.confidence} onChange={(confidence) => setW({ ...w, confidence })} locked={locked} />}
              <Feedback q={q} w={w} />
              {w.revealed && role === "contradiction" && <Rich className="prose-width">{lesson.model.contradiction}</Rich>}
              {w.revealed && q.solved.work && role !== "predict" && (single || review || !w.mark?.right ? <Working q={q} /> : <details><summary className="min-h-11 content-center font-medium">See every step</summary><div className="pt-3"><Working q={q} /></div></details>)}
              {w.revealed && from && <p className="text-muted-foreground">This one uses {review!.lessons[from.from].title}.</p>}
              {w.revealed && role === "experiment" && <OwnWords id="falsify" ask="What result would have shown that this pattern is wrong?" value={p.notes.falsify ?? ""} onNext={(v) => go({ notes: { ...p.notes, falsify: v } })} />}
              {panel === "hint" && hints.length > 0 && !w.revealed && (
                <div className="space-y-4 rounded-2xl bg-secondary p-5" role="status">
                  {hints.slice(0, w.hints).map((h) => <div key={h.title}><p className="font-medium">{h.title}</p><Rich>{h.text}</Rich>{h.latex && <Maths tex={h.latex} block className="mt-2" />}</div>)}
                  {w.hints < hints.length ? <Button variant="ghost" size="sm" className="-ml-3" onClick={() => setW({ ...w, hints: w.hints + 1 })}>Show more</Button> : hints.length === 3 && (
                    <div><label htmlFor="whystep" className="mb-1.5 block font-medium">Why does that step work?</label><Textarea id="whystep" rows={2} value={p.notes[`why:${key}`] ?? ""} onChange={(e) => save({ notes: { ...p.notes, [`why:${key}`]: e.target.value } })} /></div>
                  )}
                </div>
              )}
              {!(w.revealed && role === "experiment") && (
                <div className="flex flex-wrap items-center gap-2">
                  {w.revealed && role !== "predict" ? <Button size="lg" onClick={next}>Continue</Button> : <Button size="lg" onClick={submit} disabled={!ready}>{guessed ? "Continue" : unsure ? "Show me what happens" : role === "predict" ? "Lock in my prediction" : single ? "Submit" : w.tries ? "Check again" : "Check"}</Button>}
                  {!w.revealed && !w.tries && (single || role === "contradiction") && <Button variant="ghost" onClick={dontKnow}>I don&apos;t know yet</Button>}
                  {!w.revealed && hints.length > 0 && w.tries > 0 && panel !== "hint" && <Button variant="ghost" onClick={() => { setPanel("hint"); setW({ ...w, hints: Math.max(1, w.hints) }); }}><Lightbulb />Hint</Button>}
                  {coaching && panel !== "coach" && <Button variant="ghost" onClick={() => setPanel("coach")}><MessageCircle />Ask the coach</Button>}
                  {!w.revealed && !single && role !== "predict" && w.tries >= 2 && <Button variant="ghost" onClick={giveUp}>Show the answer</Button>}
                </div>
              )}
            </>
          )}
        </section>
      </main>

      {!aside && !get("hide-ask") && (
        <Tooltip>
          <TooltipTrigger asChild><button type="button" aria-label="Ask AI" onClick={() => setPanel("ask")} className="fixed right-4 bottom-4 z-20 grid size-12 place-items-center rounded-full border bg-card text-primary shadow-lg transition-colors hover:bg-secondary sm:right-6 sm:bottom-6"><Sparkles className="size-5" aria-hidden /></button></TooltipTrigger>
          <TooltipContent side="left">Ask AI</TooltipContent>
        </Tooltip>
      )}

      <SidePanel open={aside} title={{ maths: "Maths refreshers", words: "Words to know", report: "Something's wrong here", coach: "Coach", ask: "Ask about this", example: "A worked example", equations: "Key equations" }[panel as "maths"] ?? ""} onClose={() => setPanel(null)}>
        {panel === "maths" && (
          <div className="divide-y">
            {[...new Set([...(lesson.checks?.refreshers ?? []), ...REFRESHERS])].map((r) => <details key={r} className="py-2"><summary className="min-h-11 content-center font-medium first-letter:uppercase">{r}</summary><div className="pt-2 pb-4"><Refresher name={r} /></div></details>)}
          </div>
        )}
        {panel === "words" && <Words ready={lesson.ready} />}
        {panel === "equations" && <EquationList lesson={lesson} />}
        {panel === "example" && <div className="space-y-5"><Rich>{lesson.questions[lesson.practice.worked].spec.prompt}</Rich><Working q={lesson.questions[lesson.practice.worked]} /></div>}
        {panel === "coach" && coaching && <Coach key={key} q={q!} view={view} role={role} response={fullResponse(q!, w, view)} tries={w.tries} hints={w.hints} turns={p.coach?.[key] ?? []} onTurns={(t) => save({ coach: { ...getProgress(lesson.id)?.coach, [key]: t } })} />}
        {panel === "ask" && (alone
          ? <p>This one is for you to try alone, so you can see what you know. Answer it, or choose &quot;I don&apos;t know yet&quot;, and then you can ask anything about it.</p>
          : <Ask place={asking} turns={p.ask ?? []} onTurns={(t) => save({ ask: t.slice(-60) })} />)}
        {panel === "report" && <Report onSave={(text) => save({ reports: [...p.reports, { at: Date.now(), screen: `${index}:${key}`, text }] })} />}
      </SidePanel>
    </div>
  );
}

/** Stops the same wrong answer being checked twice. Editing clears the mark. */
const changedSince = (w: Work) => w.mark === undefined;

function SidePanel({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: React.ReactNode }) {
  const [phone, setPhone] = useState(false);
  useEffect(() => { const m = matchMedia("(max-width: 640px)"); const f = () => setPhone(m.matches); f(); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()} modal={false}>
      <SheetContent side={phone ? "bottom" : "right"} aria-describedby={undefined} onInteractOutside={(e) => e.preventDefault()}>
        <SheetTitle className="px-6 pt-5 pb-3 text-lg font-semibold">{title}</SheetTitle>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">{children}</div>
      </SheetContent>
    </Sheet>
  );
}

const Symbols = ({ of }: { of: Lesson["ready"]["symbols"] }) => <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5 text-base">{of.map((x) => <div key={x.symbol} className="contents"><dt><Maths tex={x.latex} /></dt><dd className="text-muted-foreground"><Inline>{x.meaning}</Inline>{x.unit && !/^(1|none|-)$/i.test(x.unit) ? ` (${prettyUnit(x.unit)})` : ""}</dd></div>)}</dl>;

/** The new words and symbols. */
const Words = ({ ready }: { ready: Lesson["ready"] }) => (
  <div className="prose-width space-y-5">
    <dl className="space-y-4">{ready.words.map((b) => <div key={b.term}><dt className="font-medium"><Inline>{b.term}</Inline></dt><dd><Inline>{b.meaning}</Inline></dd></div>)}</dl>
    {ready.symbols.length > 0 && <Symbols of={ready.symbols} />}
  </div>
);

const KNOWN = [{ key: "new", text: "New to me" }, { key: "little", text: "A little" }, { key: "yes", text: "Yes" }];
function Start({ lesson, onNext }: { lesson: AnyLesson; onNext: (known?: Progress["known"]) => void }) {
  const [known, setKnown] = useState<string>(), first = !get("seen-effort-note"), time = isReview(lesson) ? `${lesson.review.problems.length} problems, from easier to harder. Each answer stays hidden until you've tried.` : lesson.practice.more ? "About an hour." : "About 40 minutes.";
  return (
    <div className="space-y-6">
      <p className="prose-width">{time} Your progress saves at every step, so you can stop and come back.</p>
      {isReview(lesson) && <div className="prose-width"><p className="mb-1 text-sm text-muted-foreground">It helps to know</p><ul className="list-disc space-y-0.5 pl-5">{lesson.plan.needs.map((n) => <li key={n}><Inline>{n}</Inline></li>)}</ul></div>}
      {first && <p className="prose-width">You&apos;ll get the basics first, then guess and solve before you&apos;re told the rest. That often feels harder than watching a clear lecture, but the effort can teach you more.</p>}
      {!isReview(lesson) && <Choices name="known" legend="Have you learned this before?" options={KNOWN} value={known} onChange={setKnown} />}
      {known === "yes" && <p className="prose-width text-muted-foreground" role="status">Three quick questions come first. Get them all right and you start at the problems.</p>}
      <Button size="lg" disabled={!isReview(lesson) && !known} onClick={() => { put("seen-effort-note", true); onNext(known as Progress["known"]); }}>Start</Button>
    </div>
  );
}

function OwnWords({ id, ask, value, onNext }: { id: string; ask: string; value: string; onNext: (v: string) => void }) {
  const [v, set] = useState(value);
  return (
    <div className="space-y-4">
      <div><label htmlFor={id} className="mb-1.5 block text-base font-medium">{ask}</label><Textarea id={id} rows={2} value={v} onChange={(e) => set(e.target.value)} /></div>
      <Button size="lg" disabled={v.trim().length < 5} onClick={() => onNext(v.trim())}>Continue</Button>
    </div>
  );
}

function Run({ lesson, p, view, works, setW, onNext }: { lesson: Lesson; p: Progress; view: View; works: Work; setW: (w: Work) => void; onNext: () => void }) {
  const q = lesson.questions[lesson.open.question], unsure = p.prediction?.choice === UNSURE, mine = q.solved.options!.find((o) => o.key === p.prediction?.choice);
  const said = works.response.choice;
  return (
    <div className="space-y-7">
      {mine && <div className="prose-width border-l-2 border-dashed border-prediction pl-4"><p className="text-sm text-muted-foreground">You predicted</p><p><Inline>{mine.text}</Inline></p></div>}
      <Rich className="prose-width">{view.ask}</Rich>
      {!unsure && <Choices small name="match" legend="Did it match your prediction?" options={[{ key: "yes", text: "Yes" }, { key: "partly", text: "Partly" }, { key: "no", text: "No" }]} value={said} onChange={(choice) => setW({ ...works, response: { choice } })} />}
      <Button size="lg" disabled={!said && !unsure} onClick={onNext}>Continue</Button>
    </div>
  );
}

function Gap({ lesson, explained, w, setW, onNext, onReveal, depth, onDepth }: { lesson: Lesson; /** They have read the explanation already. */ explained: boolean; w: Work; setW: (w: Work) => void; onNext: (note: string) => void; onReveal: (note: string) => void; depth: Depth; onDepth: (d: Depth) => void }) {
  const right = lesson.questions[lesson.open.question].solved.correct, students = lesson.open.students;
  const good = students.find((s) => s.picks === right)!, picked = w.response.choice;
  return (
    <div className="space-y-6">
      <p className="text-muted-foreground">Whose explanation fits what happened?</p>
      <fieldset className="space-y-3" disabled={w.revealed}>
        <legend className="sr-only">Choose an explanation</legend>
        {students.map((s) => (
          <label key={s.name} className={cn("flex cursor-pointer gap-3 rounded-2xl border border-input bg-card p-4 transition-colors hover:bg-secondary has-checked:border-primary has-checked:bg-secondary has-disabled:cursor-default", w.revealed && s === good && "border-good!")}>
            <input type="radio" name="student" className="mt-1.5 size-4 shrink-0 accent-primary" checked={picked === s.name} onChange={() => setW({ ...w, response: { choice: s.name } })} />
            <span><span className="font-medium">{s.name}</span><span className="block"><Inline>{s.says}</Inline></span></span>
          </label>
        ))}
      </fieldset>
      <div><label htmlFor="gapwhy" className="mb-1.5 block font-medium">What makes it fit?</label><Textarea id="gapwhy" rows={2} disabled={w.revealed} value={w.note ?? ""} onChange={(e) => setW({ ...w, note: e.target.value })} /></div>
      {w.revealed ? (
        <>
          <p role="status" className="font-medium">{picked === good.name ? `Yes. ${good.name}'s explanation fits what happened.` : `${good.name}'s explanation is the one that fits what happened.`}</p>
          {!explained && <Explain text={lesson.open.explanation} depth={depth} onDepth={onDepth} />}
          <Button size="lg" onClick={() => onNext(w.note!)}>Continue</Button>
        </>
      ) : <Button size="lg" disabled={!picked || (w.note?.trim().length ?? 0) < 5} onClick={() => { setW({ ...w, revealed: true }); onReveal(w.note!); }}>Compare</Button>}
    </div>
  );
}

function GraphScreen({ view, w, setW, onNext }: { view: View; w: Work; setW: (w: Work) => void; onNext: () => void }) {
  const drawn = view.kind !== "graph" || w.view.graph?.some((y) => y !== 0.5);
  return (
    <div className="space-y-6">
      {!w.revealed && view.kind === "graph" ? <p className="prose-width">Drag the seven amber points to sketch the line you expect. Then compare it with the calculated one.</p> : <Rich className="prose-width">{view.ask}</Rich>}
      {w.revealed || view.kind !== "graph" ? <Button size="lg" onClick={onNext}>Continue</Button> : <Button size="lg" disabled={!drawn} onClick={() => setW({ ...w, revealed: true })}>Show the graph</Button>}
    </div>
  );
}

/** The topic's equations, each with when to use it. The symbols stay folded away until wanted. */
function EquationList({ lesson }: { lesson: Lesson }) {
  return (
    <ul className="space-y-6">
      {lesson.model.equations?.map((e) => (
        <li key={e.text} className="space-y-1">
          <Maths tex={e.latex} block className="text-lg" />
          <p><Inline>{e.when}</Inline></p>
          <details className="text-base">
            <summary className="min-h-9 content-center text-muted-foreground">What the symbols mean</summary>
            <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1 pt-1 pb-2">{e.symbols.map((x) => <div key={x.symbol} className="contents"><dt><Maths tex={x.latex} /></dt><dd className="text-muted-foreground"><Inline>{x.meaning}</Inline>{x.unit && !/^(1|none|-)$/i.test(x.unit) ? ` (${prettyUnit(x.unit)})` : ""}</dd></div>)}</dl>
          </details>
        </li>
      ))}
    </ul>
  );
}

/** One side of the comparison is shown. The learner says what changes before seeing the other. */
function Compare({ review, note, onNote, onNext }: { review: Review["review"]; note: string; onNote: (n: string) => void; onNext: () => void }) {
  const [text, setText] = useState(note), open = !!note;
  return (
    <div className="space-y-7">
      <p className="prose-width"><Inline>{review.ask}</Inline></p>
      <table className="w-full table-fixed text-left">
        <thead className="text-muted-foreground"><tr>{review.columns.map((c) => <th key={c} scope="col" className="pr-4 pb-2 font-medium">{c}</th>)}</tr></thead>
        {review.rows.map((r) => (
          <tbody key={r.name} className="border-t align-top">
            <tr><th scope="rowgroup" colSpan={2} className="pt-4 text-base font-medium">{r.name}</th></tr>
            <tr><td className="py-3 pr-4 pb-5"><Rich>{r.cells[0]}</Rich></td><td className="py-3 pb-5">{open ? <Rich>{r.cells[1]}</Rich> : <span className="text-muted-foreground">hidden</span>}</td></tr>
          </tbody>
        ))}
      </table>
      {open ? <><Rich className="prose-width">{review.differs}</Rich><Button size="lg" onClick={onNext}>Start the problems</Button></> : (
        <>
          <div className="prose-width"><label htmlFor="compare" className="mb-1.5 block font-medium">What changes on the hidden side? <span className="font-normal text-muted-foreground">One or two sentences</span></label><Textarea id="compare" rows={2} value={text} onChange={(e) => setText(e.target.value)} /></div>
          <Button size="lg" disabled={text.trim().length < 5} onClick={() => onNote(text.trim())}>Compare</Button>
        </>
      )}
    </div>
  );
}

function Worked({ q, whys: asks, seen, onNext }: { q: Question; /** They finished it, then came back. */ seen: boolean; whys: Lesson["practice"]["whys"]; onNext: () => void }) {
  const given = givensFor(q), total = q.solved.work!.length * 3;
  const [shown, setShown] = useState(seen ? total : 1), [answered, setAnswered] = useState<number[]>(seen ? asks.map((_, i) => i) : []), [text, setText] = useState("");
  const whys = asks.map((y, i) => ({ ...y, i }));
  const open = whys.find((y) => y.step < shown && !answered.includes(y.i));
  return (
    <div className="space-y-7">
      <Rich className="prose-width">{q.spec.prompt}</Rich>
      <div className="space-y-1 text-base text-muted-foreground"><p>You know</p><ul className="list-disc pl-5">{given.know.map((x) => <li key={x}><Inline>{x}</Inline></li>)}</ul><p className="pt-2">You want the {given.want}</p></div>
      <Working q={q} upto={shown} />
      {whys.filter((y) => answered.includes(y.i)).slice(-1).map((y) => <div key={y.i} className="prose-width space-y-1"><p className="text-muted-foreground"><Inline>{y.ask}</Inline></p><Rich>{y.answer}</Rich></div>)}
      {open ? (
        <div className="space-y-4">
          <div><label htmlFor="why" className="mb-1.5 block font-medium"><Inline>{open.ask}</Inline></label><Textarea id="why" rows={2} value={text} onChange={(e) => setText(e.target.value)} /></div>
          <Button size="lg" disabled={text.trim().length < 5} onClick={() => { setAnswered([...answered, open.i]); setText(""); }}>Compare</Button>
        </div>
      ) : shown < total ? <Button size="lg" onClick={() => setShown(shown + 1)}>Next line</Button> : <><Rich className="prose-width">{q.spec.why}</Rich><Button size="lg" onClick={onNext}>Continue</Button></>}
    </div>
  );
}

function Report({ onSave }: { onSave: (t: string) => void }) {
  const [t, set] = useState(""), [done, setDone] = useState(false);
  if (done) return <p role="status">Saved with this lesson. It will be in the file if you export your lessons.</p>;
  return (
    <div className="space-y-4">
      <div><label htmlFor="report" className="mb-1.5 block">What looks wrong on this screen?</label><Textarea id="report" rows={4} value={t} onChange={(e) => set(e.target.value)} /></div>
      <Button disabled={t.trim().length < 5} onClick={() => { onSave(t.trim()); setDone(true); }}>Save the report</Button>
    </div>
  );
}

/** Results by problem, then the lessons worth going back to. */
function ReviewSummary({ lesson: l, p, onNext }: { lesson: Review; p: Progress; onNext: () => void }) {
  const rows = l.review.problems.map((x, i) => ({ n: i + 1, from: x.from, right: p.answers[x.question]?.firstRight }));
  const back = l.review.lessons.map((x, i) => ({ ...x, missed: rows.filter((r) => r.from === i && r.right !== true && r.right !== null).map((r) => r.n) })).filter((x) => x.missed.length);
  return (
    <div className="space-y-7">
      <p className="prose-width">You got {rows.filter((r) => r.right).length} of {rows.filter((r) => r.right !== null).length} marked problems right first time.</p>
      {back.length ? (
        <div className="prose-width">
          <h2 className="mb-2 text-lg font-semibold">Go back to</h2>
          <ul className="divide-y">{back.map((x) => <li key={x.title} className="py-3">{x.id && getLesson(x.id) ? <Link className="font-medium text-primary underline underline-offset-4" href={`/lesson/${x.id}`}>{x.title}</Link> : <span className="font-medium">{x.title}</span>}<span className="block text-muted-foreground">Problem{x.missed.length > 1 ? "s" : ""} {x.missed.join(", ")}</span></li>)}</ul>
        </div>
      ) : <p className="prose-width">Nothing needs another look. Try the ones you found slowest again in a few days.</p>}
      {rows.some((r) => r.right === null) && <p className="prose-width text-muted-foreground">Written answers aren&apos;t marked. Compare yours with the one shown.</p>}
      <Button size="lg" onClick={onNext}>Continue</Button>
    </div>
  );
}

function Summary({ lesson, p, onNext }: { lesson: AnyLesson; p: Progress; onNext: () => void }) {
  return isReview(lesson) ? <ReviewSummary lesson={lesson} p={p} onNext={onNext} /> : <LessonSummary lesson={lesson} p={p} onNext={onNext} />;
}
function LessonSummary({ lesson, p, onNext }: { lesson: Lesson; p: Progress; onNext: () => void }) {
  const predict = lesson.questions[lesson.open.question];
  const rows = [
    ...(p.prediction && p.prediction.choice !== UNSURE ? [{ name: "Your prediction", guess: true, confidence: p.prediction.confidence, right: p.prediction.choice === predict.solved.correct }] : []),
    ...[[lesson.practice.transfer, "The problem on your own"], [lesson.checks.exit[0], "First exit question"], [lesson.checks.exit[1], "Second exit question"]].flatMap(([id, name]) => (p.answers[id] ? [{ name, confidence: p.answers[id].confidence ?? 0, right: !!p.answers[id].firstRight }] : [])),
  ];
  const sure = rows.filter((r) => r.confidence >= 2), sureRight = sure.filter((r) => r.right).length;
  const line = !sure.length ? "You weren't sure of any of these. Look at the ones you got: you know more than it felt like." : sureRight === sure.length ? "You were right each time you felt sure." : `You felt sure ${sure.length} time${sure.length > 1 ? "s" : ""}, and ${sureRight} of those ${sureRight === 1 ? "was" : "were"} right.`;
  const wrong = Object.entries(p.answers).filter(([k, a]) => a.firstRight === false && !k.includes(":") && !k.includes("/")).flatMap(([k]) => lesson.questions[k]?.spec.concepts ?? []);
  const g = graph(), solved = solvedIdeas(g), cause = likelyCause(g, wrong, (id) => solved.has(id));
  const missing = !cause && wrong.length ? lesson.plan.needs.find((n) => !g.bubbles.some((b) => b.name.toLowerCase() === n.toLowerCase())) : undefined;
  const real = HANDS_ON.find((h) => h.id === lesson.handsOn);
  const from = cause && lessons().find((l) => cause.lessons.includes(l.id) && l.id !== lesson.id);
  return (
    <div className="space-y-7">
      <table className="w-full text-left">
        <thead className="text-sm text-muted-foreground"><tr><th className="pb-2 font-medium">Question</th><th className="pb-2 font-medium">You felt</th><th className="pb-2 font-medium">Result</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.name} className="border-t"><td className="py-3 pr-3">{r.name}</td><td className="py-3 pr-3">{CONFIDENCE[r.confidence]}</td><td className={cn("py-3 font-medium", !("guess" in r) && (r.right ? "text-good" : "text-destructive"))}>{"guess" in r ? (r.right ? "It happened" : "Something else happened") : r.right ? "Right" : "Not yet"}</td></tr>)}</tbody>
      </table>
      <p className="prose-width">{line} Questions like these come back in the warm-ups of later lessons.</p>
      {from ? <p className="prose-width">The ones that went wrong may go back to an earlier idea: <Link className="font-medium text-primary underline underline-offset-4" href={`/graph?idea=${cause!.id}`}>{cause!.name}</Link>.</p>
        : missing ? <p className="prose-width">The ones that went wrong may rest on this: {missing}. <Link className="font-medium text-primary underline underline-offset-4" href={`/?topic=${encodeURIComponent(missing)}`}>Make a lesson on it</Link>.</p> : null}
      {real && (
        <details className="prose-width">
          <summary className="min-h-11 content-center font-medium">Try it for real: {real.title.toLowerCase()}</summary>
          <div className="space-y-2 pt-1 pb-3"><p className="text-muted-foreground">You need {real.need.charAt(0).toLowerCase() + real.need.slice(1)}.</p><ol className="list-decimal space-y-1 pl-5">{real.steps.map((x) => <li key={x}>{x}</li>)}</ol><p>{real.ask}</p></div>
        </details>
      )}
      <Button size="lg" onClick={onNext}>Continue</Button>
    </div>
  );
}
