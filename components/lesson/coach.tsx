"use client";
import { useState } from "react";
import { call } from "@/lib/api";
import type { CoachReply } from "@/lib/coach";
import { hintsFor, type Response } from "@/lib/lesson/questions";
import type { Question, View } from "@/lib/lesson/schema";
import type { CoachTurn } from "@/lib/store";
import { Chat } from "./chat";
import { QuickQuestion } from "./quick-question";
import { ViewPanel, type ViewState } from "./view-panel";

type Props = { q: Question; view?: View; role: string; response: Response; tries: number; hints: number; turns: CoachTurn[]; onTurns: (t: CoachTurn[]) => void };

/** The coach, beside the problem. If it can't answer, the next written hint is shown instead. */
export function Coach({ q, view, role, response, tries, hints, turns, onTurns }: Props) {
  // One thing on show at a time: the newest one.
  const shown = turns.findLast((t) => t.who === "coach");
  const written = (chat: CoachTurn[]) => {
    const all = hintsFor(q), used = chat.filter((t) => t.written).length, h = all[Math.min(used, all.length - 1)];
    return `The coach can't answer right now. ${h ? `Here's a written hint. ${h.text}${h.latex ? `\n\n$$${h.latex}$$` : ""}` : "Try the hint button, or check your work again."}`;
  };
  return (
    <Chat who="the coach" intro="Say what you tried, or where you got stuck. The coach can see your answer and what you've set up." busyLabel="Looking at your work" note="The coach is an AI. Your message goes to an AI provider, so leave out names and personal details." turns={turns} onTurns={onTurns} failed={written}
      reply={(chat, onLabel, signal) => call<CoachReply>("/api/coach", { role, question: q, view, response, tries, hints, chat: chat.slice(-12).map(({ who, text }) => ({ who, text })) }, onLabel, signal)}>
      {shown?.question && <div className="border-t pt-5"><QuickQuestion key={turns.length} q={shown.question} view={shown.view} /></div>}
      {shown?.view && !shown.question && <CoachView key={turns.length} view={shown.view} />}
    </Chat>
  );
}
function CoachView({ view }: { view: View }) {
  const [state, setState] = useState<ViewState>({});
  return <div className="border-t pt-5"><ViewPanel view={view} state={state} onState={setState} reveal /></div>;
}
