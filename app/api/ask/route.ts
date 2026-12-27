import { ask, AskRequestS, openScreen } from "@/lib/ask";
import { withOwn } from "@/lib/own";
import { allow, clientId } from "@/lib/limits";
import { fail, readBody, streamed } from "@/lib/route";

export const runtime = "nodejs";
export const maxDuration = 220;

export const POST = (req: Request) => withOwn(req, () => answer(req));
async function answer(req: Request) {
  const b = await readBody(req, AskRequestS, 200_000);
  if (b instanceof Response) return b;
  // The engine has to be able to solve what is on the screen, and some screens are for the learner alone.
  try { openScreen(b); } catch { return fail(400, "You can't ask about this screen yet."); }
  const who = clientId(req);
  if (!allow("ask-hour", who, 60, 36e5) || !allow("ask-day", who, 200, 864e5)) return fail(429, "That's a lot of questions for now. Try again a little later.");
  return streamed("ask", (tell) => ask(b, tell, req.signal));
}
