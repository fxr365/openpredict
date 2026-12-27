// The only file that talks to the AI provider. Server only. It uses the learner's own key when one came with the request (own.ts), or else the server's.
import { addSpend, costOf, overBudget } from "./limits";
import { own } from "./own";

export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
export type Content = string | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[];
export type Message = { role: "system" | "user"; content: Content } | { role: "assistant"; content: string | null; tool_calls?: ToolCall[]; reasoning_content?: string } | { role: "tool"; tool_call_id: string; content: string };

export class AiError extends Error {
  constructor(public kind: "no-key" | "budget" | "timeout" | "upstream", message: string) { super(message); }
}

type Options = { model: "lesson" | "coach"; messages: Message[]; tools?: object[]; choice?: "auto" | "required" | { type: "function"; function: { name: string } }; maxTokens?: number; effort?: "low" | "high"; timeoutMs?: number; /** Aborted when nobody is waiting any more, which stops the call and any that would follow. */ gone?: AbortSignal };
export type Reply = { message: Extract<Message, { role: "assistant" }>; finish: string; cost: number };

export const hasKey = () => !!process.env.OPENCODE_API_KEY && process.env.OPENCODE_API_KEY !== "your-key-here";

export async function chat(o: Options): Promise<Reply> {
  const mine = own();
  if (!mine && !hasKey()) throw new AiError("no-key", "This needs an AI key. Add yours in Settings.");
  if (mine && !mine.model) throw new AiError("no-key", "Choose an AI model in Settings.");
  // The learner pays for what their own key uses, so it doesn't count toward this server's budget.
  const spend = mine ? () => {} : addSpend;
  if (!mine && overBudget()) throw new AiError("budget", "Today's AI budget is used up. Lessons you already have still work.");
  const model = mine?.model ?? ((o.model === "coach" ? process.env.OPENCODE_COACH_MODEL : process.env.OPENCODE_LESSON_MODEL) || "deepseek-v4.1-flash");
  const base = mine?.base ?? (process.env.OPENCODE_BASE_URL || "https://opencode.ai/inference/openai/v1");
  const body = () => JSON.stringify({
    model, messages: o.messages, [dialect.max]: o.maxTokens ?? 8000,
    ...(o.tools?.length ? { tools: o.tools, tool_choice: o.choice ?? "auto" } : {}),
    ...(o.effort && dialect.effort ? { reasoning_effort: o.effort } : {}),
  });
  // Providers differ in two of the settings. What one refuses is left out from then on.
  const name = `${base} ${model}`, dialect: Dialect = { ...(dialects.get(name) ?? { effort: true, max: base.includes("api.openai.com") ? "max_completion_tokens" : "max_tokens" }) };
  let swapped = false;
  for (let attempt = 0; ; attempt++) {
    o.gone?.throwIfAborted();
    let res: Response;
    try {
      res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${mine ? mine.key || "none" : process.env.OPENCODE_API_KEY}`, "Content-Type": "application/json", "User-Agent": "openpredict" },
        body: body(), redirect: "manual",
        signal: AbortSignal.any([AbortSignal.timeout(o.timeoutMs ?? 220_000), ...(o.gone ? [o.gone] : [])]),
      });
    } catch (e) {
      // Stopping early may still cost something.
      if (o.gone?.aborted) { spend(0.001); throw e; }
      // The provider may still charge for an answer we stopped waiting for.
      if ((e as Error).name === "TimeoutError") { spend(0.005); throw new AiError("timeout", "The AI took too long to answer."); }
      if (attempt < 1) continue;
      throw new AiError("upstream", "Couldn't reach the AI service.");
    }
    if (res.ok) {
      let data;
      try { data = JSON.parse(await textOf(res)); } catch { throw new AiError("timeout", "The AI's answer was cut off."); }
      const c = data.choices?.[0];
      const cost = costOf(data.usage);
      spend(cost);
      if (mine) { if (dialects.size > 500) dialects.clear(); dialects.set(name, dialect); }
      if (!c?.message) throw new AiError("upstream", "The AI sent an empty answer.");
      return { message: { role: "assistant", content: c.message.content ?? null, ...(c.message.tool_calls?.length ? { tool_calls: c.message.tool_calls } : {}), ...(c.message.reasoning_content ? { reasoning_content: c.message.reasoning_content } : {}) }, finish: c.finish_reason, cost };
    }
    // Log the status only: bodies can repeat what the learner wrote.
    console.error(`The AI provider returned ${res.status}${mine ? "" : ` for ${model}`}`);
    const said = mine ? await reason(res) : "";
    if (mine && [400, 422].includes(res.status)) {
      if (dialect.effort && o.effort) { dialect.effort = false; continue; }
      if (/max_(completion_)?tokens/.test(said) && !swapped) { swapped = true; dialect.max = dialect.max === "max_tokens" ? "max_completion_tokens" : "max_tokens"; continue; }
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 2) { await new Promise((r) => setTimeout(r, 1500 * (attempt + 1))); continue; }
    if (mine) throw new AiError("upstream", refusal(res.status, said));
    throw new AiError("upstream", res.status === 401 || res.status === 402 ? "The AI account needs attention: check its key and credit." : "The AI service had a problem.");
  }
}

type Dialect = { effort: boolean; max: "max_tokens" | "max_completion_tokens" };
const dialects = new Map<string, Dialect>();

/** Reads a reply, up to a size no real one reaches: with a learner's own key the address is one they chose. */
async function textOf(res: Response, most = 8e6): Promise<string> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const p of (res.body ?? []) as AsyncIterable<Uint8Array>) { size += p.length; if (size > most) throw new Error("Too long"); parts.push(p); }
  return Buffer.concat(parts).toString("utf8");
}
/** What the provider said was wrong, for the learner whose key it is. It's shown to them and never logged. */
async function reason(res: Response): Promise<string> {
  try { const d = JSON.parse(await textOf(res, 100_000)), e = (Array.isArray(d) ? d[0] : d)?.error; return String(e?.message ?? e ?? d.message ?? "").slice(0, 300); } catch { return ""; }
}
const refusal = (status: number, said: string) => {
  const why = status === 401 || status === 403 ? "Your AI provider didn't accept the key. Check it in Settings." : status === 402 ? "Your AI provider says the account is out of credit."
    : status === 404 ? "Your AI provider doesn't know that model or address. Check them in Settings." : status === 429 ? "Your AI provider says you've reached its limit, or are out of credit. Wait a little, or check your account." : "Your AI provider had a problem with the request.";
  return said ? `${why} It said: "${said}"` : why;
};

/** The models a learner's own key can use. */
export async function models(): Promise<string[]> {
  const mine = own()!;
  let res: Response;
  try {
    // Anthropic lists its models only for its own kind of key header.
    const claude = new URL(mine.base).hostname === "api.anthropic.com";
    res = await fetch(`${mine.base}/models${claude ? "?limit=1000" : ""}`, { headers: claude ? { "x-api-key": mine.key, "anthropic-version": "2023-06-01" } : { Authorization: `Bearer ${mine.key || "none"}` }, redirect: "manual", signal: AbortSignal.timeout(20_000) });
  } catch { throw new AiError("upstream", "Couldn't reach that provider."); }
  if (!res.ok) throw new AiError("upstream", refusal(res.status, await reason(res)));
  try {
    const d = JSON.parse(await textOf(res)), list: unknown[] = Array.isArray(d) ? d : d.data;
    return list.map((m) => String((m as { id: unknown }).id).replace(/^models\//, "")).filter((m) => m.length <= 200).sort().slice(0, 2000);
  } catch { throw new AiError("upstream", "That provider's list of models couldn't be read. Type the model's name."); }
}
