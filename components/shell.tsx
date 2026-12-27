"use client";
import { BookOpen, House, Settings, Waypoints } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "cn";

const ITEMS = [["/", "Home", House], ["/graph", "Concept graph", Waypoints], ["/lessons", "My lessons", BookOpen], ["/settings", "Settings", Settings]] as const;

/** The four-item sidebar, which becomes a bottom bar on phones. */
export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return (
    <div className="min-h-dvh pb-20 sm:pb-0 sm:pl-18">
      <a href="#main" className="sr-only z-50 rounded-lg bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to the page</a>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t bg-card sm:inset-y-0 sm:right-auto sm:w-18 sm:border-t-0 sm:border-r sm:bg-background">
        <ul className="flex justify-around sm:flex-col sm:items-center sm:gap-2 sm:pt-6">
          {ITEMS.map(([href, name, Icon]) => {
            const on = path === href;
            return (
              <li key={href} className="flex-1 sm:flex-none">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Link href={href} aria-current={on ? "page" : undefined} className={cn("flex min-h-16 flex-col items-center justify-center gap-1 text-xs transition-colors sm:size-12 sm:min-h-0 sm:rounded-full", on ? "text-foreground sm:bg-secondary" : "text-muted-foreground hover:text-foreground")}>
                      <Icon className="size-5.5" strokeWidth={on ? 2.2 : 1.8} aria-hidden /><span className="sm:sr-only">{name}</span>
                    </Link>
                  </TooltipTrigger>
                  <TooltipContent side="right" className="hidden sm:block">{name}</TooltipContent>
                </Tooltip>
              </li>
            );
          })}
        </ul>
      </nav>
      <main id="main" className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-8 sm:py-14">{children}</main>
    </div>
  );
}
