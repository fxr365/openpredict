// One route for every step of making a lesson.
import { z } from "zod";
import { fail, readBody, seal, streamed, unseal } from "@/lib/route";
import { own, withOwn } from "@/lib/own";
import { allow, clientId, lessonsPerDay } from "@/lib/limits";
import { checkLesson } from "@/lib/lesson-maker/check";
import { checkPlan, clock, Pause, findTopics, makePart, makePlan, readImages, reviewLesson } from "@/lib/lesson-maker/pipeline";
import { IdeaS, LessonS, OpenS, PlanS, QuestionS, ReadyS } from "@/lib/lesson/schema";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_BYTES = 4_200_000;
const text = z.string().trim().min(2).max(20_000);
/** One model call may take 220 seconds, so none starts after this many. */
const PAUSE_AFTER = Number(process.env.PAUSE_AFTER_MS ?? 70_000);
const Body = z.intersection(z.object({ resume: z.string().max(3_500_000).optional() }), z.discriminatedUnion("step", [
  z.object({ step: z.literal("read"), images: z.array(z.string().max(1_400_000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/)).min(1).max(4) }),
  z.object({ step: z.literal("topics"), headings: z.array(z.object({ page: z.number().int().min(1).max(3000), text: z.string().max(160) })).min(1).max(900), pages: z.number().int().min(1).max(3000) }),
  z.object({ step: z.literal("plan"), text, isTopic: z.boolean(), earlier: z.array(z.string().max(80)).max(60) }),
  z.object({ step: z.literal("part"), part: z.enum(["open", "model", "practice", "checks"]), plan: PlanS, text, open: z.object({ open: OpenS, ready: ReadyS.optional(), questions: z.record(z.string(), QuestionS) }).optional(), existing: z.array(IdeaS).max(120), problems: z.array(z.string().max(600)).max(12).optional() }),
  z.object({ step: z.literal("review"), lesson: LessonS, text }),
]));

const DAY = 864e5, HOUR = 36e5;
/** Null if the request may go ahead, or the reason it can't. */
function limited(who: string, b: z.infer<typeof Body>): string | null {
  // Going on with a step that was already counted.
  if (b.resume) return allow("resume", who, 200, HOUR) ? null : "That's a lot of requests in one hour. Try again a little later.";
  if (b.step === "part" && b.part === "open" && !b.problems && !own() && !allow("lesson", who, lessonsPerDay(), DAY)) return `That's the limit of ${lessonsPerDay()} new lessons for today. Lessons you already have still work.`;
  if (!allow("step", who, 60, HOUR)) return "That's a lot of requests in one hour. Try again a little later.";
  return null;
}

export const POST = (req: Request) => withOwn(req, () => answer(req));
async function answer(req: Request) {
  const b = await readBody(req, Body, MAX_BYTES);
  if (b instanceof Response) return b;
  if (b.step === "part") { const bad = checkPlan(b.plan); if (bad) return fail(400, bad); }
  if (b.step === "review" && checkLesson(b.lesson).length) return fail(400, "This lesson didn't pass its checks.");
  const what = b.step === "part" ? `part ${b.part}` : b.step, state = b.resume === undefined ? undefined : unseal(what, b.resume);
  if (state === null) return fail(400, "This step can't be continued. Start it again.");
  const stop = limited(clientId(req), b);
  if (stop) return fail(429, stop);
  const work = (tell: (label: string) => void): Promise<unknown> =>
    b.step === "read" ? readImages(b.images)
      : b.step === "topics" ? findTopics(b.headings, b.pages)
      : b.step === "plan" ? makePlan(b.text, b.isTopic, b.earlier)
      : b.step === "part" ? makePart(b.part, b.plan, b.text, { open: b.open, existing: b.existing, problems: b.problems }, tell)
      : reviewLesson(b.lesson, b.text);
  return streamed(b.step, (tell) => clock.run({ state: state as never, until: b.step === "read" ? Infinity : Date.now() + PAUSE_AFTER }, () => work(tell)).catch((e) => { if (e instanceof Pause) return { resume: seal(what, e.state) }; throw e; }));
}
