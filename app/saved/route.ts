// Saving and loading. It isn't under /api, where everything costs AI credit.
import { fail, readBody } from "@/lib/route";
import { exchange, ExchangeS } from "@/lib/saved";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const b = await readBody(req, ExchangeS, 20_000_000);
  if (b instanceof Response) return b;
  try { return Response.json(exchange(b), { headers: { "Cache-Control": "no-store" } }); }
  catch (e) { console.error("Saving failed:", (e as Error).message); return fail(500, "Couldn't save."); }
}
