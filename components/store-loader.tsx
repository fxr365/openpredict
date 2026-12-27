"use client";
import { useTheme } from "next-themes";
import { useEffect } from "react";
import { get, loadStore, put, useStoreReady } from "@/lib/store";

export function StoreLoader() {
  const ready = useStoreReady(), { theme, setTheme } = useTheme(), chosen = ready ? get<string>("theme") : undefined;
  useEffect(() => { void loadStore(); }, []);
  // The theme follows the learner to other computers too. One chosen before it was saved is picked up from this browser.
  useEffect(() => {
    if (!ready || !theme) return;
    if (chosen) { if (chosen !== theme) setTheme(chosen); } else if (theme !== "dark") put("theme", theme);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, chosen]);
  return null;
}
