// The one lesson format, shared by the lesson maker, the player and the tests.
import { z } from "zod";

/** 2: lessons teach the basics before they ask anything. Version 1 is changed into it when it's opened (upgrade.ts). */
export const LESSON_VERSION = 2;

const str = (min = 1, max = 600) => z.string().trim().min(min).max(max);
const id = z.string().regex(/^[a-z]\w{0,20}$/i);

export const CallS = z.object({
  id: z.string().optional().describe("Name this step if a later step uses its result as \"$name\""),
  fn: z.string().describe("An engine function from the list, such as electricity.force"),
  args: z.record(z.string(), z.coerce.string()).describe('Each input as a number with a unit, such as "2.0 uC", or "$name" for an earlier result'),
  note: str(4, 240).optional().describe("One sentence on what this step finds in this problem, shown in the working. Leave it out to show the function's own idea"),
});
const Steps = z.array(CallS).min(1).max(10);

// ---------- Questions, as the lesson maker writes them ----------
const base = {
  prompt: str(8, 900).describe("What the learner reads. Give every value needed, with units"),
  concepts: z.array(str(2, 60)).min(1).max(3).describe("The ideas this question uses, in the same words as the concept graph"),
  why: str(8, 500).describe("One or two sentences shown after answering, saying why the answer is right"),
  view: id.optional().describe("Id of the interactive, graph, diagram or experiment it goes with"),
  misconception: z.boolean().optional().describe("True if the tempting wrong answer comes from the target misconception"),
  hint: str(4, 300).optional().describe("A nudge toward the principle, without giving the answer"),
};
const tempting = str(1, 60).optional().describe("Which wrong option the misconception leads to: its key, or for `change` the wrong factor, or for `value` the wrong quantity");

export const QuestionSpecS = z.discriminatedUnion("type", [
  z.object({ type: z.literal("calculate"), ...base, steps: Steps, answer_unit: z.string().max(20).optional().describe("Unit to show the answer in"),
    direction: z.object({ steps: Steps.describe("A signed function whose sign gives the direction"), positive: str(2, 60), negative: str(2, 60) }).optional(),
    extra_info: str(4, 300).optional().describe("The irrelevant fact in the problem, if there is one") }),
  z.object({ type: z.literal("compare"), ...base, a: Steps, b: Steps, options: z.object({ a_bigger: str(2, 160), same: str(2, 160), b_bigger: str(2, 160) }), tempting }),
  z.object({ type: z.literal("change"), ...base, before: Steps, after: Steps, quantity: str(2, 60).describe('What changes, such as "the force"'), tempting }),
  z.object({ type: z.literal("which_way"), ...base, steps: Steps.describe("A signed function"), options: z.object({ positive: str(2, 160), negative: str(2, 160), zero: str(2, 160).optional() }), tempting }),
  z.object({ type: z.literal("value"), ...base, steps: Steps, wrong: z.array(str(1, 40)).min(2).max(3).describe("Wrong values with units, each at least 20% away from the answer"), answer_unit: z.string().max(20).optional(), tempting }),
  z.object({ type: z.literal("rank"), ...base, items: z.array(z.object({ label: str(2, 120), steps: Steps })).min(3).max(4) }),
  z.object({ type: z.literal("set"), ...base, controls: z.array(z.string()).min(1).max(2).describe("Settings the learner may move"), readout: z.string(), goal: z.string().describe('Target value with its unit, such as "0 N/C"') }),
  z.object({ type: z.literal("measure"), ...base }),
  z.object({ type: z.literal("pattern"), ...base, change: z.string(), measure: z.string() }),
  z.object({ type: z.literal("fix"), ...base, person: str(2, 30), steps: Steps, slip: z.coerce.number().int().min(0).max(30).optional().describe("Which common slip to plant, by its number in the function's list") }),
  z.object({ type: z.literal("draw_forces"), ...base }),
  z.object({ type: z.literal("sketch"), ...base }),
  z.object({ type: z.literal("explain"), ...base, model_answer: str(10, 600), look_for: z.array(str(3, 160)).min(1).max(4) }),
]);
export type QuestionSpec = z.infer<typeof QuestionSpecS>;
export type CallSpec = z.infer<typeof CallS>;

// ---------- Questions after the engine has worked them out ----------
export const StepS = z.object({ idea: z.string(), symbolic: z.string(), filled: z.string(), result: z.string(), latex: z.string(), filledLatex: z.string(), resultLatex: z.string() });
export const SolvedS = z.object({
  /** Choices, with the right one decided by the engine. */
  options: z.array(z.object({ key: z.string(), text: z.string() })).optional(),
  correct: z.string().optional(),
  temptingKey: z.string().optional(),
  /** The calculated answer, as shown to the learner. */
  answer: z.string().optional(),
  direction: z.string().optional(),
  work: z.array(StepS).optional(),
  order: z.array(z.number()).optional(),
  goal: z.object({ readout: z.string(), value: z.number(), tolerance: z.number(), example: z.record(z.string(), z.number()) }).optional(),
  hidden: z.object({ param: z.string(), value: z.number(), unit: z.string() }).optional(),
  lines: z.array(z.object({ latex: z.string(), text: z.string() })).optional(),
  wrongLine: z.number().optional(),
  slipNote: z.string().optional(),
});
export const QuestionS = z.object({ id, spec: QuestionSpecS, solved: SolvedS });
export type Question = z.infer<typeof QuestionS>;
export type Solved = z.infer<typeof SolvedS>;

// ---------- Things to look at and play with ----------
const Settings = z.record(z.string(), z.number());
export const ForceS = z.object({ name: str(2, 50), angle: z.number().describe("Degrees, anticlockwise from right"), size: z.number().positive(), label: z.string().max(40).optional() });

export const SCENE_PARTS = ["object", "charge", "surface", "spring", "plates", "region", "probe", "meter", "timer", "trace", "graph"] as const;
export const SCENE_LAWS = ["gravity", "electric", "springs", "regions", "floor", "constant velocity"] as const;
const PartS = z.object({
  id: z.string().max(20), type: z.enum(SCENE_PARTS),
  label: z.string().max(40).optional(),
  x: z.number().optional(), y: z.number().optional(), w: z.number().optional(), h: z.number().optional(), angle: z.number().optional(),
  mass: z.number().optional(), charge: z.number().optional(), vx: z.number().optional(), vy: z.number().optional(), radius: z.number().optional(),
  moves: z.boolean().optional(), to: z.string().optional(), k: z.number().optional(), length: z.number().optional(),
  field: z.enum(["gravity", "electric", "magnetic"]).optional(), strength: z.number().optional(), of: z.string().optional(), quantity: z.string().optional(),
});
export type ScenePart = z.infer<typeof PartS>;
export const SceneS = z.object({
  width: z.number(), height: z.number(), seconds: z.number(), laws: z.array(z.enum(SCENE_LAWS)).max(5),
  parts: z.array(PartS).min(1).max(14),
  sliders: z.array(z.object({ part: z.string(), property: z.string(), label: z.string().max(40), unit: z.string().max(12), min: z.number(), max: z.number(), step: z.number() })).max(4),
});
export type Scene = z.infer<typeof SceneS>;

const viewBase = { id, ask: str(4, 300) };
export const ViewS = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("sim"), ...viewBase, template: z.string(), settings: Settings, controls: z.array(z.string()).max(6), show: z.array(z.string()), readouts: z.array(z.string()) }),
  z.object({ kind: z.literal("experiment"), ...viewBase, template: z.string(), settings: Settings, change: z.array(z.string()).min(1).max(3), measure: z.string(), hidden: z.string().optional(), spread: z.number() }),
  z.object({ kind: z.literal("graph"), ...viewBase, fn: z.string(), x: z.string(), from: z.number(), to: z.number(), args: z.record(z.string(), z.string()), sliders: z.array(z.string()).max(2) }),
  z.object({ kind: z.literal("forces"), ...viewBase, object: str(2, 60), forces: z.array(ForceS).min(1).max(6), shape: z.enum(["dot", "block", "drop"]), distractors: z.array(z.string().max(50)).max(3) }),
  z.object({ kind: z.literal("vectors"), ...viewBase, vectors: z.array(ForceS).min(2).max(4), unit: z.string().max(12) }),
  z.object({ kind: z.literal("still"), ...viewBase, template: z.string(), settings: Settings, show: z.array(z.string()) }),
  z.object({ kind: z.literal("scene"), ...viewBase, scene: SceneS }),
  z.object({ kind: z.literal("data"), ...viewBase, dataset: z.string(), x: z.string(), y: z.string() }),
  /** A photo or drawing from the checked collection in data/pictures.ts. `ask` is its caption. */
  z.object({ kind: z.literal("picture"), ...viewBase, picture: z.string() }),
]);
export type View = z.infer<typeof ViewS>;

// ---------- Teaching text ----------
export const DepthsS = z.object({
  plain: str(20, 900).describe("Everyday words and ratios, no algebra. Must never say anything the deeper version takes back"),
  course: str(20, 1100).describe("The level of the learner's own material, with units and signs"),
  deeper: str(20, 1300).describe("Derivation, limiting cases and where the model breaks down"),
});
export type Depths = z.infer<typeof DepthsS>;
export const DEPTHS = ["plain", "course", "deeper"] as const;
export type Depth = (typeof DEPTHS)[number];

export const AREA_KEYS = ["gravity", "electricity", "motion", "energy", "waves", "circuits", "magnetism", "modern"] as const;
export const REFRESHERS = ["scientific notation", "ratios", "vector components", "rearranging equations"] as const;

export const IdeaS = z.object({
  name: str(2, 60).describe("Short noun phrase, such as \"electric field\""),
  aka: z.array(str(1, 60)).max(5).describe("Other names for the same idea"),
  sentence: str(8, 240).describe("One plain sentence"),
  area: z.enum(AREA_KEYS),
  formula: z.string().max(80).optional(),
});
export type Idea = z.infer<typeof IdeaS>;
export const LINK_TYPES = ["needs", "comes from", "is like", "is a case of"] as const;
export const LinkS = z.object({ from: str(2, 60), to: str(2, 60), type: z.enum(LINK_TYPES), sentence: str(8, 240) });
export type Link = z.infer<typeof LinkS>;

export const PlanS = z.object({
  title: str(3, 80),
  area: z.enum(AREA_KEYS),
  mainIdea: str(10, 400),
  needs: z.array(str(2, 80)).min(1).max(4),
  /** What the learner ticked as known, and the ideas from lessons they finished. The lesson may use these without teaching them. */
  known: z.array(str(2, 80)).max(60).optional(),
  /** Bubble names, fixed before any question is written, so every question can be tied to the graph. Absent in the first lessons. */
  ideas: z.array(str(2, 32)).max(8).optional(),
  equations: z.array(z.object({ equation: str(3, 120), units: z.record(z.string(), z.string()) })).max(4),
  misconception: z.object({ wrong: str(8, 240), right: str(8, 300) }),
  situation: str(10, 600),
  functions: z.array(z.string()).min(1).max(10),
  templates: z.array(z.string()).max(4),
  notCovered: z.array(str(3, 160)).max(4),
  level: str(2, 80),
});
export type Plan = z.infer<typeof PlanS>;

export const OpenS = z.object({
  question: id, view: id, explanation: DepthsS,
  students: z.array(z.object({ name: str(2, 30), picks: z.string().describe("The option key this student chose"), says: str(15, 400).describe("Their reasoning, in their own voice") })).length(2),
});
export const SymbolS = z.object({ symbol: z.string().min(1).max(12), latex: z.string(), meaning: str(1, 120), unit: z.string().max(24) });
export const EquationS = z.object({ text: str(3, 120), latex: z.string(), symbols: z.array(SymbolS).min(1).max(8) });
export type Equation = z.infer<typeof EquationS>;
export const ModelS = z.object({
  wrongIdea: str(15, 400), contradiction: str(15, 500), contradictionQuestion: id,
  model: DepthsS, equation: EquationS,
  diagram: id, graph: id, activity: id, experiment: id.optional(),
  /** Every equation of the topic with when it applies, and the slip people make most with them. Not every lesson has them. */
  equations: z.array(EquationS.extend({ when: str(8, 300) })).max(8).optional(), slip: str(15, 500).optional(),
});
export const PracticeS = z.object({
  worked: id, whys: z.array(z.object({ step: z.number().int().min(0), ask: str(8, 200), answer: str(8, 300) })).min(1).max(3),
  faded: id, full: id, extra: id.optional(), transfer: id,
  /** A harder worked example, and further test-style problems between the first full one and the transfer. */
  worked2: id.optional(), more: z.array(id).max(6).optional(),
});
/** Something the learner may never have met: an object or a word. */
export const WordS = z.object({ term: str(2, 50), meaning: str(15, 260).describe("One or two plain sentences: what it is, and the unit if it has one") });
/** Taught before anything is asked. It never gives away what the learner is about to predict. */
export const ReadyS = z.object({
  intro: str(20, 500).describe("Two or three sentences: what this is about and where people meet it"),
  words: z.array(WordS).max(6), symbols: z.array(SymbolS).max(5),
  example: str(20, 500).optional().describe("One everyday example"),
  view: id.optional().describe("A picture, or a simple interactive"),
  questions: z.array(id).max(2).describe("Quick questions on what was just taught"),
});
export type Ready = z.infer<typeof ReadyS>;
/** The pre-check is only for a learner who says they've learned this before. */
export const ChecksS = z.object({ precheck: z.array(id).length(3), exit: z.array(id).length(2), later: z.array(id).length(2), refreshers: z.array(z.enum(REFRESHERS)).max(3) });

const saved = {
  version: z.literal(LESSON_VERSION), id: z.string().regex(/^[\w-]{4,60}$/), createdAt: z.number(), source: z.object({ kind: z.enum(["text", "pdf", "photo", "topic"]), name: z.string().max(200).optional() }),
  status: z.enum(["calculated", "partly"]),
  views: z.record(z.string(), ViewS), questions: z.record(z.string(), QuestionS),
  /** Every calculation the lesson maker ran, so each number in the text can be traced. */
  calcs: z.array(z.array(CallS).min(1).max(8)).max(150),
  ideas: z.array(IdeaS).min(1).max(12), links: z.array(LinkS).max(20),
  reviewNotes: z.array(z.string()).optional(),
  handsOn: z.string().optional(),
  /** Questions left out because they asked about something the lesson hadn't taught. */
  dropped: z.array(z.string()).max(40).optional(),
  /** Made in the old format, before the rule that everything is taught before it is asked. */
  upgraded: z.boolean().optional(),
};
export const LessonS = z.object({ ...saved, plan: PlanS, ready: ReadyS, open: OpenS, model: ModelS, practice: PracticeS, checks: ChecksS });
export type Lesson = z.infer<typeof LessonS>;

/** Mixed problems over several lessons, with one short comparison first. It teaches nothing new, so it has none of a lesson's eight steps. */
export const ReviewS = z.object({
  ...saved, plan: PlanS.omit({ misconception: true, situation: true }),
  review: z.object({
    ask: str(8, 300), columns: z.tuple([str(2, 40), str(2, 40)]), rows: z.array(z.object({ name: str(2, 60), cells: z.tuple([str(1, 300), str(1, 300)]) })).min(2).max(6), differs: str(20, 700),
    lessons: z.array(z.object({ title: str(3, 80), /** its id, if the learner may have it */ id: z.string().optional() })).min(2).max(12),
    problems: z.array(z.object({ question: id, /** place in `lessons` */ from: z.number().int().min(0) })).min(3).max(20),
  }),
});
export type Review = z.infer<typeof ReviewS>;
export type AnyLesson = Lesson | Review;
export const isReview = (l: AnyLesson): l is Review => "review" in l;
