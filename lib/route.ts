// What both AI routes share: who may call them, how much they may send, and the stream they answer with.
// Each reply is a stream of lines: {"label"} while working, then {"result"} or {"error"}.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { z } from "zod";
import { AiError } from "./opencode";
import { own } from "./own";

export const fail = (status: number, message: string) => Response.json({ error: message }, { status });

/** Reads and checks the request. Returns a refusal instead if anything is wrong with it. */
export async function readBody<T>(req: Request, schema: z.ZodType<T>, maxBytes: number): Promise<T | Response> {
  // Only this site's own pages may spend the AI budget.
  const origin = req.headers.get("origin");
  if (origin && URL.parse(origin)?.host !== req.headers.get("host")) return fail(403, "Requests must come from this site.");
  const big = "That's too much to read at once. Try fewer pages.";
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) return fail(413, big);
  let raw: string;
  try { raw = await req.text(); } catch { return fail(400, "The request was cut off."); }
  if (raw.length > maxBytes) return fail(413, big);
  try { return schema.parse(JSON.parse(raw)); } catch { return fail(400, "Something in that request couldn't be read."); }
}

/** Signs a paused step, so the browser can carry it but can't change it: it holds the instructions the AI is given. */
const sign = (what: string, body: string) => createHmac("sha256", `resume ${own()?.key ?? process.env.OPENCODE_API_KEY}`).update(`${what}\n${body}`).digest("base64url");
export const seal = (what: string, state: unknown) => { const body = JSON.stringify(state); return `${sign(what, body)}.${body}`; };
/** The state, or null if it was changed or belongs to another step. */
export function unseal(what: string, sealed: string): unknown {
  const at = sealed.indexOf("."), body = sealed.slice(at + 1), given = Buffer.from(sealed.slice(0, Math.max(0, at))), want = Buffer.from(sign(what, body));
  return given.length === want.length && timingSafeEqual(given, want) ? JSON.parse(body) : null;
}

export function streamed(what: string, work: (tell: (label: string) => void) => Promise<unknown>): Response {
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(c) {
      let open = true;
      const send = (o: object) => { if (open) try { c.enqueue(enc.encode(JSON.stringify(o) + "\n")); } catch { open = false; } };
      // Keeps the connection alive while the model thinks.
      const beat = setInterval(() => send({}), 10_000);
      try {
        send({ result: await work((label) => send({ label })) });
      } catch (e) {
        // Never log what the learner sent.
        if (!(e instanceof AiError)) console.error("AI step failed:", what, (e as Error).name);
        send({ error: e instanceof AiError ? e.message : "Something went wrong while making this part.", kind: e instanceof AiError ? e.kind : "server" });
      } finally {
        clearInterval(beat);
        if (open) c.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
