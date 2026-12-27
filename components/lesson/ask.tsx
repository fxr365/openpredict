"use client";
import { call } from "@/lib/api";
import type { AskRequest } from "@/lib/ask";
import type { CoachTurn } from "@/lib/store";
import { Chat } from "./chat";

/** Ask anything about the screen. `place` says exactly where the learner is, and is read again for every question. */
export function Ask({ place, turns, onTurns }: { place: Omit<AskRequest, "chat">; turns: CoachTurn[]; onTurns: (t: CoachTurn[]) => void }) {
  const at = place.screen;
  return (
    <div className="flex min-h-full flex-col gap-5">
      <p className="text-sm text-muted-foreground">{at.step}, step {at.number} of {at.of}{at.title !== at.step && <><br />{at.title}</>}</p>
      <div className="flex-1">
        <Chat who="the AI" intro="Ask anything about this screen: a word, a symbol, a step, or why something happens. The AI can see where you are in the lesson." busyLabel="Reading your screen" note="Answers come from an AI and can be wrong. Your question and this screen go to an AI provider, so leave out names and personal details." turns={turns} onTurns={onTurns}
          failed={(_, e) => (e.name === "TimeoutError" ? "The AI took too long to answer. Try again." : e.message)}
          reply={(chat, onLabel, signal) => call<{ text: string }>("/api/ask", { ...place, chat: chat.filter((t) => !t.written).slice(-6).map(({ who, text }) => ({ who, text: text.slice(0, 1500) })) }, onLabel, signal)} />
      </div>
    </div>
  );
}
