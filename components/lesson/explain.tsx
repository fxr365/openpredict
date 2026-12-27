"use client";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Rich } from "@/components/rich-text";
import { DEPTHS, type Depth, type Depths } from "@/lib/lesson/schema";

const NAMES: Record<Depth, [string, string]> = {
  plain: ["Plain", "Everyday words, no algebra"],
  course: ["Course", "With units, signs and equations"],
  deeper: ["Deeper", "Where it comes from and where it stops working"],
};

/** An explanation at one of three depths, with a quiet way to switch. */
export function Explain({ text, depth, onDepth }: { text: Depths; depth: Depth; onDepth: (d: Depth) => void }) {
  return (
    <div className="space-y-3">
      <Rich className="prose-width">{text[depth]}</Rich>
      <Popover>
        <PopoverTrigger asChild><Button variant="ghost" size="sm" className="-ml-3">{NAMES[depth][0]} version<ChevronDown /></Button></PopoverTrigger>
        <PopoverContent align="start" className="w-72 p-2">
          <fieldset>
            <legend className="sr-only">Choose a version</legend>
            {DEPTHS.map((d) => (
              <label key={d} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 hover:bg-secondary">
                <input type="radio" name="depth" checked={depth === d} onChange={() => onDepth(d)} className="size-4 accent-primary" />
                <span><span className="block font-medium">{NAMES[d][0]}</span><span className="block text-sm text-muted-foreground">{NAMES[d][1]}</span></span>
              </label>
            ))}
          </fieldset>
        </PopoverContent>
      </Popover>
    </div>
  );
}
