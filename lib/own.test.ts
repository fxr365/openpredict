import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chat, models } from "./opencode";
import { addressProblem, isInside, withOwn } from "./own";
import { OWN_HEADER } from "./providers";
import { seal, unseal } from "./route";
import { exportLessons, importLessons, lessons, progress, put } from "./store";

const real = globalThis.fetch, base = "https://93.184.216.34/v1";
let sent: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[] = [];
const provider = (reply: (body: Record<string, unknown>) => Response) => { sent = []; globalThis.fetch = vi.fn(async (url: unknown, i: { headers: Record<string, string>; body?: string }) => { const body = i.body ? JSON.parse(i.body) : {}; sent.push({ url: String(url), headers: i.headers, body }); return reply(body); }) as never; };
const good = () => Response.json({ choices: [{ message: { content: "hi" }, finish_reason: "stop" }] });
const as = async <T,>(o: object, work: () => Promise<T>): Promise<T> => { let out!: T; const r = await withOwn(new Request("http://x/", { headers: { [OWN_HEADER]: JSON.stringify(o) } }), async () => { out = await work(); return new Response("ok"); }); if (r.status !== 200) throw new Error((await r.json()).error); return out; };
const hello = () => chat({ model: "coach", messages: [{ role: "user", content: "hello" }], effort: "low", maxTokens: 50 });
beforeEach(() => { vi.stubEnv("OPENCODE_API_KEY", "server-key"); vi.stubEnv("ALLOW_LOCAL_AI", ""); vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { globalThis.fetch = real; vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("a learner's own key", () => {
  it("is used instead of the server's, with their provider and model, and only for their request", async () => {
    provider(good);
    await as({ base: `${base}/`, key: "mine", model: "their-model" }, hello);
    expect(sent[0]).toMatchObject({ url: `${base}/chat/completions`, headers: { Authorization: "Bearer mine" }, body: { model: "their-model" } });
    await hello();
    expect(sent[1].headers.Authorization).toBe("Bearer server-key");
    expect(sent[1].url).not.toContain(base);
  });
  it("still works when the server's budget is used up or it has no key", async () => {
    provider(good);
    vi.stubEnv("OPENCODE_TOTAL_USD_LIMIT", "0.0000001"); vi.stubEnv("OPENCODE_API_KEY", "");
    await expect(as({ base, key: "mine", model: "m" }, hello)).resolves.toBeDefined();
    await expect(hello()).rejects.toThrow(/Add yours in Settings/);
  });
  it("leaves out settings a provider refuses, and remembers", async () => {
    provider((b) => ("reasoning_effort" in b ? Response.json({ error: { message: "Unknown argument" } }, { status: 400 }) : "max_tokens" in b ? Response.json({ error: { message: "Use 'max_completion_tokens' instead of max_tokens" } }, { status: 400 }) : good()));
    const o = { base, key: "mine", model: "picky" };
    await as(o, hello);
    expect(sent).toHaveLength(3);
    await as(o, hello);
    expect(sent).toHaveLength(4);
  });
  it("shows what the provider said, and never logs it or the key", async () => {
    provider(() => Response.json({ error: { message: "Bad key" } }, { status: 401 }));
    await expect(as({ base, key: "secret-mine", model: "m" }, hello)).rejects.toThrow(/didn't accept the key.*Bad key/);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/secret-mine|Bad key/);
  });
  it("lists models", async () => {
    provider(() => Response.json({ data: [{ id: "models/b" }, { id: "a" }] }));
    expect(await as({ base, key: "k", model: "" }, models)).toEqual(["a", "b"]);
    provider(() => Response.json({ data: [{ id: "c" }] }));
    await as({ base: "https://api.anthropic.com/v1", key: "k", model: "" }, models);
    expect(sent[0].headers["x-api-key"]).toBe("k");
  });
  it("can't continue a step that was signed for someone else", async () => {
    const theirs = await as({ base, key: "one", model: "m" }, async () => seal("plan", { a: 1 }));
    expect(unseal("plan", theirs)).toBeNull();
    expect(await as({ base, key: "two", model: "m" }, async () => unseal("plan", theirs))).toBeNull();
    expect(await as({ base, key: "one", model: "m" }, async () => unseal("plan", theirs))).toEqual({ a: 1 });
  });
});

describe("the address", () => {
  it("can't be on the server's own network", async () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "100.100.100.100", "169.254.169.254", "192.168.0.9", "172.20.0.1", "0.0.0.0", "::1", "::", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) expect(isInside(ip), ip).toBe(true);
    for (const ip of ["93.184.216.34", "1.1.1.1", "2606:4700::1111"]) expect(isInside(ip), ip).toBe(false);
    for (const u of ["https://127.0.0.1/v1", "https://[::1]/v1", "https://2130706433/v1", "https://0x7f.1/", "https://localhost/v1", "http://93.184.216.34/v1", "file:///etc/passwd", "https://a:b@93.184.216.34/", "nonsense", ""]) expect(await addressProblem(u), u).not.toBeNull();
    expect(await addressProblem(base)).toBeNull();
  });
  it("can be local when the person running the site allows it", async () => {
    vi.stubEnv("ALLOW_LOCAL_AI", "1");
    expect(await addressProblem("http://localhost:11434/v1")).toBeNull();
    expect(await addressProblem("file:///etc/passwd")).not.toBeNull();
  });
});

describe("shared lessons", () => {
  const l = JSON.parse(readFileSync("tests/lessons/coulomb-text.json", "utf8")), key = `lesson:${l.id}`;
  const file = (saved: object) => JSON.stringify({ app: "openpredict", version: 1, saved });
  it("come in without the giver's progress, and leave the learner's own alone", () => {
    const theirs = { screen: 9, route: "full", depth: "course", started: 1, answers: {}, notes: {}, reports: [], warmup: [] };
    expect(importLessons(file({ [key]: l, [`progress:${l.id}`]: theirs, mistakes: [], "lesson:bad": {} }))).toEqual({ added: 1, updated: 0, same: 0, skipped: 1 });
    expect(progress(l.id)).toBeUndefined();
    put(`progress:${l.id}`, { ...theirs, screen: 2 });
    expect(importLessons(file({ [key]: l })).same).toBe(1);
    expect(importLessons(file({ [key]: { ...l, createdAt: l.createdAt + 1 } })).updated).toBe(1);
    expect(progress(l.id)!.screen).toBe(2);
    expect(Object.keys(JSON.parse(exportLessons()).saved)).toEqual([key]);
  });
  it("aren't changed on the way", () => {
    if (!process.env.LESSONS_FILE) return;
    const saved = JSON.parse(readFileSync(process.env.LESSONS_FILE, "utf8")).saved;
    expect(importLessons(file(saved)).added).toBe(Object.keys(saved).length);
    const out = JSON.parse(exportLessons()).saved;
    for (const k of Object.keys(saved)) expect(out[k]).toEqual(saved[k]);
    expect(lessons().length).toBe(Object.keys(saved).length + 1);
  });
  it("refuses a file that isn't one", () => { expect(() => importLessons("{}")).toThrow(); expect(() => importLessons("hello")).toThrow(); });
});
