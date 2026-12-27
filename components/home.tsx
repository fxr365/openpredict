"use client";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GraphExplorer } from "@/components/graph/explorer";
import { ImportLessons } from "@/components/import-lessons";
import { InputBox } from "@/components/input-box";
import { here, screens, stepsOf } from "@/lib/lesson/screens";
import { ownKey } from "@/lib/own-key";
import { graph, lessons, progress, useStoreReady } from "@/lib/store";

export function Home({ topic }: { topic: string }) {
  const ready = useStoreReady(), router = useRouter();
  const all = ready ? lessons() : [];
  // The lesson most recently worked on and not finished, or else the newest one.
  const open = all.filter((l) => !progress(l.id)?.done).sort((a, b) => (progress(b.id)?.started ?? b.createdAt) - (progress(a.id)?.started ?? a.createdAt))[0];
  const at = open && progress(open.id), places = open && at ? screens(open, at) : [], step = open && at ? stepsOf(open)[places[here(places, at)].step] : "";
  return (
    <>
      <div className="mx-auto max-w-2xl pt-6 sm:pt-16">
        <h1 className="mb-8 text-center text-3xl font-semibold sm:text-4xl">Predict it. Then see what happens.</h1>
        <InputBox key={topic} initial={topic} />
        {ready && !all.length && <p className="mt-6 text-center text-muted-foreground">You get a 40-minute lesson made from what you add, with sims, problems and feedback on each step.</p>}
        {ready && !all.length && <div className="mt-6 flex flex-col items-center gap-3 text-center">{!ownKey() && <p className="text-muted-foreground">Making lessons needs an AI key. <Link href="/settings" className="font-medium text-primary underline underline-offset-4">Add yours in Settings</Link>, or import lessons someone gave you.</p>}<ImportLessons onDone={() => router.push("/lessons")} /></div>}
        {open && (
          <Link href={`/lesson/${open.id}`} className="mt-6 flex min-h-14 items-center gap-3 rounded-2xl px-4 transition-colors hover:bg-card">
            <span className="min-w-0 flex-1"><span className="block text-sm text-muted-foreground">Continue{at ? `, at ${step.toLowerCase()}` : ""}</span><span className="block truncate font-medium">{open.plan.title}</span></span><ArrowRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        )}
      </div>
      {ready && (
        <section aria-label="Concept graph" className="mt-28">
          {graph().bubbles.length ? <GraphExplorer className="h-[32rem]" /> : <p className="text-center text-muted-foreground">Ideas will appear here, connected, as you learn.</p>}
        </section>
      )}
    </>
  );
}
