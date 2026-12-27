import { coach, CoachRequestS, openQuestion } from "@/lib/coach";
import { withOwn } from "@/lib/own";
import { allow, clientId } from "@/lib/limits";
import { fail, readBody, streamed } from "@/lib/route";

export const runtime = "nodejs";
export const maxDuration = 220;

export const POST = (req: Request) => withOwn(req, () => answer(req));
async function answer(req: Request) {
  const b = await readBody(req, CoachRequestS, 120_000);
  if (b instanceof Response) return b;
  // The engine has to be able to solve it, and the learner has to have tried it.
  try { openQuestion(b); } catch { return fail(400, "The coach can't help with this one."); }
  const who = clientId(req);
  if (!allow("coach-hour", who, 40, 36e5) || !allow("coach-day", who, 150, 864e5)) return fail(429, "That's a lot of coaching for now.");
  return streamed("coach", (tell) => coach(b, tell));
}
