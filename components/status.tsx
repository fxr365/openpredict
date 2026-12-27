"use client";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Lesson } from "@/lib/lesson/schema";

const STATUS = {
  calculated: ["Calculated", "Every numerical answer passed the engine checks. The explanations were written by AI and nobody has reviewed them."],
  partly: ["Partly checked", "The engine doesn't cover some of this physics, so that part has no graded numerical answers. The explanations were written by AI and nobody has reviewed them."],
} as const;
export const statusName = (s: Lesson["status"]) => STATUS[s][0];

/** The lesson's status, which explains itself when selected. */
export function Status({ lesson }: { lesson: Pick<Lesson, "status"> & { plan: Pick<Lesson["plan"], "notCovered"> } }) {
  const [name, text] = STATUS[lesson.status];
  return (
    <Popover>
      <PopoverTrigger className="min-h-9 rounded-full border px-3.5 text-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">{name}</PopoverTrigger>
      <PopoverContent align="end" className="space-y-2 text-base">
        <p>{text}</p>
        {lesson.plan.notCovered.length > 0 && <p className="text-muted-foreground">Not covered: {lesson.plan.notCovered.join("; ")}.</p>}
      </PopoverContent>
    </Popover>
  );
}
