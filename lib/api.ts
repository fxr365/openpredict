"use client";
import { ownHeaders } from "./own-key";

/** Calls a streaming route on this site: progress labels as they come, then the result. A long step comes back in stages. */
export async function call<T>(url: string, body: object, onLabel: (l: string) => void = () => {}, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try { res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...ownHeaders() }, body: JSON.stringify(body), signal }); }
  catch (e) { throw (e as Error).name === "AbortError" ? e : new Error("Couldn't reach the site. Check your connection and try again."); }
  if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error ?? "Something went wrong. Try again.");
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    buffer += value ?? "";
    const lines = buffer.split("\n");
    buffer = lines.pop()!;
    for (const l of lines) {
      if (!l.trim()) continue;
      const m = JSON.parse(l);
      if (m.label) onLabel(m.label);
      if (m.error) throw new Error(m.error);
      if (m.result?.resume) return call(url, { ...body, resume: m.result.resume }, onLabel, signal);
      if ("result" in m) return m.result as T;
    }
    if (done) throw new Error("The connection closed before this was finished. Try again.");
  }
}
