// Lets a request use the learner's own AI key instead of the server's. Server only. The key is used for that request and never kept or logged.
import { AsyncLocalStorage } from "node:async_hooks";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { OWN_HEADER, OwnS, type Own } from "./providers";

const current = new AsyncLocalStorage<Own>();
export const own = () => current.getStore();

// An IPv4 address written as IPv6 is checked against the IPv4 list too.
const inside = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4]] as const) inside.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 127], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) inside.addSubnet(net, bits, "ipv6");
export const isInside = (ip: string) => inside.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4");

/** Why an address can't be used, or null. The server makes the call, so a visitor must not be able to point it at the server's own network.
 *  Asking for https also stops a name that changes its address after this check: the machine it moved to couldn't prove it has that name. */
export async function addressProblem(base: string): Promise<string | null> {
  const u = URL.parse(base);
  if (!u || !/^https?:$/.test(u.protocol) || u.username || u.password || u.search || u.hash) return "That isn't a web address the site can use.";
  if (process.env.ALLOW_LOCAL_AI === "1") return null;
  const local = "To use a model on this computer or network, whoever runs this site has to set ALLOW_LOCAL_AI=1.";
  if (u.protocol !== "https:") return `The address must start with https. ${local}`;
  const host = u.hostname.replace(/^\[|\]$/g, "");
  try {
    const at = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
    return at.some(isInside) ? local : null;
  } catch { return "That address can't be found. Check it for typing mistakes."; }
}

/** Runs the work with the key that came with the request, if there is one. */
export async function withOwn(req: Request, work: () => Promise<Response>): Promise<Response> {
  const sent = req.headers.get(OWN_HEADER);
  if (sent === null) return work();
  const refuse = (error: string) => Response.json({ error }, { status: 400 });
  let o: Own;
  try { o = OwnS.parse(JSON.parse(sent)); } catch { return refuse("Your AI settings couldn't be read. Enter them again in Settings."); }
  const bad = await addressProblem(o.base);
  return bad ? refuse(bad) : current.run({ ...o, base: o.base.replace(/\/+$/, "") }, work);
}
