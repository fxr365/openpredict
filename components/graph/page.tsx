"use client";
import { graph, useStoreReady } from "@/lib/store";
import { GraphExplorer } from "./explorer";
export function GraphPage() {
  if (!useStoreReady()) return null;
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">Concept graph</h1>
      {graph().bubbles.length ? <GraphExplorer className="h-[calc(100dvh-13rem)] min-h-96" /> : <p className="text-muted-foreground">Ideas will appear here, connected, as you finish lessons.</p>}
    </>
  );
}
