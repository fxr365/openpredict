// A stand-in for OpenCode. Replays tests/recorded/<case>/<task>-<turn>.json, and answers a few made-up situations.
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";

const dir = "tests/recorded/coulomb-text";
const say = (name: string, args: object) => ({ message: { content: null, tool_calls: [{ id: "c1", type: "function", function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: "tool_calls" });

createServer((req, res) => {
  let raw = "";
  req.on("data", (d) => (raw += d)).on("end", async () => {
    if (req.url === "/models") { res.setHeader("Content-Type", "application/json"); return res.end(JSON.stringify({ data: [{ id: "good-model" }, { id: "no-tools" }] })); }
    if (req.method !== "POST") return res.end("ok");
    const { messages, model } = JSON.parse(raw), task = String(messages[0].content).match(/^TASK (\w+)/)?.[1] ?? "other";
    const turn = messages.filter((m: { role: string }) => m.role === "assistant").length;
    const user = JSON.stringify(messages.find((m: { role: string }) => m.role === "user").content);
    const send = (choice: object) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ choices: [choice], usage: { cost: 0 } })); };
    if (user.includes("Call the ready tool")) return send(model === "no-tools" ? { message: { content: "I am ready." }, finish_reason: "stop" } : say("ready", { ready: true }));
    if (user.includes("sourdough")) return send(say("submit_plan", { status: "not_physics", message: "This is about baking bread, not physics." }));
    if (user.includes("string theory")) return send(say("submit_plan", { status: "unsupported", message: "String theory isn't something this site can calculate yet." }));
    if (user.includes("all of electricity")) return send(say("submit_plan", { status: "too_wide", topics: ["Coulomb's law", "Electric fields"] }));
    if (user.includes("server trouble")) { res.statusCode = 500; return res.end("{}"); }
    if (task === "ask") {
      const last = String(messages.findLast((m: { role: string }) => m.role === "user").content), place = JSON.parse(last.match(/^Where they are now:\n(.*)\n/)?.[1] ?? "{}");
      if (last.includes("break now")) { res.statusCode = 500; return res.end("{}"); }
      // Repeats where the learner is, so the test can see what the AI was told.
      return send(say("say", { text: `You are in ${place.lesson}, at ${place.now?.step}, on ${place.now?.screen}. A unit of charge is written $C$.` }));
    }
    if (task === "coach") {
      const last = String(messages.findLast((m: { role: string }) => m.role === "user").content);
      if (last.includes("break now")) { res.statusCode = 500; return res.end("{}"); }
      if (last.includes("quiz me") && messages.at(-1).role === "user") return send(say("ask_question", { type: "change", prompt: "Suppose the distance triples. What happens to the force?", concepts: ["Coulomb's law"], why: "The distance is squared, so three times as far gives a ninth.", quantity: "the force", before: [{ id: "F", fn: "electricity.force", args: { q1: "2 uC", q2: "3 uC", r: "0.1 m" } }], after: [{ id: "F", fn: "electricity.force", args: { q1: "2 uC", q2: "3 uC", r: "0.3 m" } }] }));
      return send(say("say", { verdict: last.match(/"verdict":"(\w+)"/)![1], text: last.includes("quiz me") ? "Try this one first." : "Look at how the distance appears in the law. What happens to it before you divide?" }));
    }
    if (task === "read") return send(say("submit_reading", user.length > 8000 ? { text: "Coulomb's law: $F = kq_1q_2/r^2$ for two point charges.", equations: ["F = \\frac{kq_1q_2}{r^2}"], readable: true } : { text: "", equations: [], readable: false }));
    if (task === "topics") {
      // The last numbered or plain heading that names Coulomb's law, past the contents pages.
      const at = Number([...user.matchAll(/p(\d+): (?:\d\.\d )?Coulomb.s Law/gi)].map((m) => Number(m[1])).find((n) => n > 150) ?? 1);
      return send(say("submit_topics", { topics: [{ title: "Coulomb's law", from: at, to: at + 3 }, { title: "Electric fields", from: at + 4, to: at + 6 }] }));
    }
    const file = `${dir}/${task}-${turn}.json`;
    if (!existsSync(file)) { res.statusCode = 500; return res.end(`{"error":"no recording for ${task}-${turn}"}`); }
    send(JSON.parse(readFileSync(file, "utf8")));
  });
}).listen(Number(process.env.MOCK_PORT ?? 3218), () => console.log("mock ready"));
