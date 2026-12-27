"use client";
import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { arrivals, lesson, useStoreReady } from "@/lib/store";
import { Player } from "./player";

export function LessonPage({ id }: { id: string }) {
  const ready = useStoreReady(), l = ready ? lesson(id) : undefined;
  useEffect(() => { if (l) document.title = `${l.plan.title} · OpenPredict`; }, [l]);
  if (!ready) return null;
  if (!l) return <main className="mx-auto max-w-xl space-y-5 px-4 py-24"><h1 className="text-2xl font-semibold">This lesson isn&apos;t here</h1><p className="text-muted-foreground">It may have been deleted, or made in a browser that hasn&apos;t shared it. If you exported it, import the file in settings.</p><Button asChild><Link href="/">Go home</Link></Button></main>;
  return <Player key={`${id} ${arrivals(`progress:${id}`)}`} lesson={l} />;
}
