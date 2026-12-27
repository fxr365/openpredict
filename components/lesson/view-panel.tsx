"use client";
import type { Arrow } from "@/lib/checker/diagram";
import type { View } from "@/lib/lesson/schema";
import type { Settings } from "@/lib/sims";
import { ForcesView, VectorsView } from "@/components/sims/arrows-view";
import { ExperimentView } from "@/components/sims/experiment-view";
import { GraphView } from "@/components/sims/graph-view";
import { DataView } from "@/components/sims/data-view";
import { SimView, type Sketch } from "@/components/sims/sim-view";
import { PictureView } from "./picture";
import { startSettings, templateOf } from "@/lib/lesson/views";

export type ViewState = { settings?: Settings; sketch?: Sketch; graph?: number[]; arrows?: Arrow[] };

/** Shows any view a lesson can hold. State lives with the question, so the checker can read it. */
export function ViewPanel({ view, state = {}, onState, reveal, controls, hideReadouts, autoPlay }: { view: View; state?: ViewState; onState?: (s: ViewState) => void; reveal: boolean; controls?: string[]; hideReadouts?: string[]; autoPlay?: boolean }) {
  const set = (s: Partial<ViewState>) => onState?.({ ...state, ...s });
  switch (view.kind) {
    case "sim":
      return <SimView key={view.id} template={view.template} settings={state.settings ?? view.settings} onSettings={onState && ((settings) => set({ settings }))} controls={controls ?? view.controls} show={view.show} readouts={view.readouts.filter((r) => !hideReadouts?.includes(r))} reveal={reveal} secret={hideReadouts} sketch={state.sketch} onSketch={onState && !reveal ? (sketch) => set({ sketch }) : undefined} autoPlay={autoPlay} />;
    case "still":
      return <SimView key={view.id} template={view.template} settings={view.settings} show={view.show} reveal={reveal} still />;
    case "experiment":
      return <ExperimentView key={view.id} view={view} />;
    case "graph":
      return <GraphView key={view.id} view={view} reveal={reveal} sketch={state.graph} onSketch={onState && !reveal ? (graph) => set({ graph }) : undefined} />;
    case "forces":
      return <ForcesView key={view.id} view={view} reveal={reveal} drawn={state.arrows} onDraw={onState && !reveal ? (arrows) => set({ arrows }) : undefined} />;
    case "vectors":
      return <VectorsView key={view.id} view={view} />;
    case "scene": {
      const t = templateOf(view);
      return <SimView key={view.id} template={t} settings={state.settings ?? startSettings(view)} onSettings={onState && ((settings) => set({ settings }))} controls={controls ?? Object.keys(t.params)} show={Object.keys(t.shows).filter((k) => k !== "forces" || t.readouts[k])} readouts={Object.keys(t.readouts).filter((r) => !hideReadouts?.includes(r))} reveal={reveal} secret={hideReadouts} autoPlay={autoPlay} />;
    }
    case "data":
      return <DataView key={view.id} view={view} />;
    case "picture":
      return <PictureView key={view.id} view={view} />;
  }
}
