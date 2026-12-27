// Checks a learner's own AI key: lists the provider's models, or sends one very small request.
import { z } from "zod";
import { allow, clientId } from "@/lib/limits";
import { AiError, chat, models } from "@/lib/opencode";
import { own, withOwn } from "@/lib/own";
import { fail, readBody } from "@/lib/route";

export const runtime = "nodejs";
export const maxDuration = 60;

const TOOL = { type: "function", function: { name: "ready", description: "Say you are ready.", parameters: { type: "object", properties: { ready: { type: "boolean" } }, required: ["ready"] } } };

export const POST = (req: Request) => withOwn(req, async () => {
  const b = await readBody(req, z.object({ what: z.enum(["models", "test"]) }), 1000);
  if (b instanceof Response) return b;
  if (!own()) return fail(400, "Add a key first.");
  if (!allow("key", clientId(req), 60, 36e5)) return fail(429, "That's a lot of checks for now. Try again a little later.");
  try {
    if (b.what === "models") return Response.json({ models: await models() });
    const r = await chat({ model: "lesson", messages: [{ role: "user", content: "Call the ready tool with ready set to true." }], tools: [TOOL], maxTokens: 1000, effort: "low", timeoutMs: 45_000 });
    if (!r.message.tool_calls?.length) return fail(400, "The key works, but this model didn't use the site's tools, so it can't make lessons. Pick another model.");
    return Response.json({ ok: true });
  } catch (e) { return fail(400, e instanceof AiError ? e.message : "That couldn't be checked."); }
});
