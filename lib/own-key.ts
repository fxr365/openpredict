"use client";
// The learner's own AI key. It's kept apart from everything in store.ts, so it's never in an export and never saved on the server.
import { OWN_HEADER, OwnS, type Own } from "./providers";

const NAME = "openpredict-ai";
export function ownKey(): Own | undefined {
  try { return OwnS.parse(JSON.parse(localStorage.getItem(NAME)!)); } catch { return undefined; }
}
export function setOwnKey(o: Own | undefined) {
  if (o) localStorage.setItem(NAME, JSON.stringify(o)); else localStorage.removeItem(NAME);
}
export const ownHeaders = (o = ownKey()): Record<string, string> => (o ? { [OWN_HEADER]: JSON.stringify(o) } : {});
