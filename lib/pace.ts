// How far along a lesson is, and about how long is left. A stage only counts as finished when it really has.
// The time left is an estimate. It starts from the first lessons made with this site, then learns from this browser's own.
export type Leg = "find" | "read" | "plan" | "open" | "model" | "practice" | "checks" | "review";
export type Pace = Partial<Record<Leg, number>>;
export type Runs = Partial<Record<Leg, { since: number; done?: boolean }>>;

/** Usual seconds for each stage. */
const USUAL: Record<Leg, number> = { find: 60, read: 60, plan: 40, open: 120, model: 320, practice: 190, checks: 350, review: 220 };
/** These three are written at the same time, so together they take as long as the slowest. */
const TOGETHER: Leg[] = ["model", "practice", "checks"];

export const usual = (p: Pace, l: Leg) => p[l] ?? USUAL[l];
/** Meets the latest time halfway, so one slow day doesn't throw the estimate off. A stage that was skipped teaches nothing. */
export const learn = (p: Pace, l: Leg, secs: number): Pace => (secs < 5 ? p : { ...p, [l]: Math.round((usual(p, l) + Math.min(secs, 3 * usual(p, l))) / 2) });

const spent = (runs: Runs, l: Leg, now: number) => (runs[l] ? Math.max(0, now - runs[l].since) / 1000 : 0);
const left = (p: Pace, runs: Runs, l: Leg, now: number) => (runs[l]?.done ? 0 : Math.max(usual(p, l) - spent(runs, l, now), usual(p, l) * 0.15));

/** Seconds left for these stages. */
export const timeLeft = (p: Pace, runs: Runs, legs: Leg[], now: number) =>
  legs.filter((l) => !TOGETHER.includes(l)).reduce((n, l) => n + left(p, runs, l, now), Math.max(0, ...legs.filter((l) => TOGETHER.includes(l)).map((l) => left(p, runs, l, now))));

/** How much of a stage's bar to fill, from 0 to 1. A running stage slows down and never fills up by itself. */
export function filled(p: Pace, runs: Runs, l: Leg, now: number): number {
  if (runs[l]?.done) return 1;
  const x = spent(runs, l, now) / usual(p, l);
  return x < 1 ? 0.8 * x : 0.95 - 0.15 / x;
}
/** Is a stage that's running now well past its usual time? */
export const slow = (p: Pace, runs: Runs, legs: Leg[], now: number) => legs.some((l) => runs[l] && !runs[l].done && spent(runs, l, now) > 1.5 * usual(p, l));

export const about = (secs: number) => (secs < 45 ? "Less than a minute" : secs < 90 ? "About a minute" : `About ${Math.round(secs / 60)} minutes`);
