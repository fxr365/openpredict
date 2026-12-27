"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ownHeaders, ownKey, setOwnKey } from "@/lib/own-key";
import { OwnS, PROVIDERS, type Own } from "@/lib/providers";

const field = "min-h-11 w-full rounded-lg border bg-card px-3 outline-none focus-visible:border-primary";
async function check<T>(o: Own, what: "models" | "test"): Promise<T> {
  let r: Response;
  try { r = await fetch("/api/key", { method: "POST", headers: { "Content-Type": "application/json", ...ownHeaders(o) }, body: JSON.stringify({ what }) }); } catch { throw new Error("Couldn't reach the site. Check your connection and try again."); }
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.error ?? "That couldn't be checked.");
  return d;
}

/** The learner's own key, for any provider. */
export function AiKey() {
  const [saved, setSaved] = useState(ownKey), known = PROVIDERS.find((p) => p.base === saved?.base);
  const [who, setWho] = useState<string>(saved ? (known?.id ?? "other") : "openai"), [address, setAddress] = useState(saved && !known ? saved.base : "");
  const [key, setKey] = useState(saved?.key ?? ""), [model, setModel] = useState(saved?.model ?? ""), [list, setList] = useState<string[]>([]), [busy, setBusy] = useState(false), [note, setNote] = useState("");
  const other = who === "other", now = { base: (PROVIDERS.find((p) => p.id === who)?.base ?? address).trim(), key: key.trim(), model: model.trim() };
  const run = async (doing: string, work: () => Promise<string>) => {
    if (!now.base || (!other && !now.key)) return setNote(other ? "Enter the provider's address first." : "Enter your key first.");
    if (!OwnS.safeParse(now).success) return setNote("The key, model or address has a character that doesn't belong in it. Copy it again.");
    setBusy(true); setNote(doing);
    try { setNote(await work()); } catch (e) { setNote((e as Error).message); }
    setBusy(false);
  };
  const find = () => run("Looking for models…", async () => { const { models } = await check<{ models: string[] }>(now, "models"); setList(models); return models.length ? `Found ${models.length} models. Pick one under Model.` : "This provider didn't list any models. Type the model's name."; });
  const save = () => {
    if (!now.model) return setNote("Choose a model first.");
    void run("Checking…", async () => { await check(now, "test"); setOwnKey(now); setSaved(now); return "It works, and it's saved in this browser."; });
  };
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Your AI key</h2>
      <p className="text-muted-foreground">Making lessons, the coach and Ask AI need an AI provider, which charges you for what you use. Lessons you already have work without one.</p>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label className="block space-y-1"><span>Provider</span>
          <select className={field} value={who} disabled={busy} onChange={(e) => { setWho(e.target.value); setKey(""); setModel(""); setList([]); setNote(""); }}>{PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}<option value="other">Another provider</option></select></label>
        {other && <label className="block space-y-1"><span>Address</span><input className={field} value={address} disabled={busy} onChange={(e) => setAddress(e.target.value)} placeholder="https://api.example.com/v1" inputMode="url" autoComplete="off" spellCheck={false} /><span className="block text-sm text-muted-foreground">Its &quot;OpenAI-compatible&quot; address, without /chat/completions.</span></label>}
        <label className="block space-y-1"><span>Key</span><input className={field} type="password" value={key} disabled={busy} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} /></label>
        <div className="space-y-1"><label htmlFor="ai-model">Model</label>
          <div className="flex gap-2"><input id="ai-model" className={field} list="ai-models" value={model} disabled={busy} onChange={(e) => setModel(e.target.value)} autoComplete="off" spellCheck={false} /><Button type="button" variant="secondary" className="h-11" disabled={busy} onClick={find}>Find models</Button></div>
          <datalist id="ai-models">{list.map((m) => <option key={m} value={m} />)}</datalist>
          <p className="text-sm text-muted-foreground">It must support tool calling. To read photos and scanned pages, it must also accept images.</p></div>
        <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>Save and test</Button>{saved && <Button type="button" variant="ghost" disabled={busy} onClick={() => { setOwnKey(undefined); setSaved(undefined); setKey(""); setModel(""); setNote("Your key was removed from this browser."); }}>Remove key</Button>}</div>
      </form>
      <p role="status">{note}</p>
      <p className="text-sm text-muted-foreground">The key is kept in this browser and is never in an export. This site&apos;s server passes it to your provider with each request and doesn&apos;t keep it, so only enter it on a copy of the site you trust. The test sends one tiny request.</p>
    </section>
  );
}
