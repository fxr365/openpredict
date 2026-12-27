"use client";
// Reads PDFs and photos in the browser. The file itself never leaves this device: only the chosen pages' text and pictures are sent.
import type { PDFDocumentProxy } from "pdfjs-dist";

export const LIMITS = { pdfMb: 80, photoMb: 20, pages: 1000, photos: 4, topicPages: 14 };
/** Files waiting to be read, kept in memory only until the lesson is made. */
export const waiting = new Map<string, File[]>();

export function fileProblem(files: File[]): string | null {
  const pdfs = files.filter((f) => f.type === "application/pdf"), photos = files.filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type));
  if (pdfs.length + photos.length < files.length) return "Add a PDF, or photos as JPEG, PNG or WebP.";
  if (pdfs.length > 1 || (pdfs.length && photos.length)) return "Add one PDF, or up to four photos.";
  if (photos.length > LIMITS.photos) return `Add up to ${LIMITS.photos} photos at a time.`;
  if (pdfs.some((f) => f.size > LIMITS.pdfMb * 1e6)) return `That PDF is larger than ${LIMITS.pdfMb} MB.`;
  if (photos.some((f) => f.size > LIMITS.photoMb * 1e6)) return `One of those photos is larger than ${LIMITS.photoMb} MB.`;
  return null;
}

export async function openPdf(file: File): Promise<PDFDocumentProxy> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerPort ??= new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
  let doc: PDFDocumentProxy;
  try { doc = await pdfjs.getDocument({ data: await file.arrayBuffer(), wasmUrl: "/pdfjs/" /* picture decoders, put there by npm install */ }).promise; }
  catch (e) { throw new Error((e as Error).name === "PasswordException" ? "That PDF is locked with a password." : "That PDF couldn't be opened. It may be damaged."); }
  if (doc.numPages > LIMITS.pages) throw new Error(`That PDF has ${doc.numPages} pages. The limit is ${LIMITS.pages}.`);
  return doc;
}

type Line = { text: string; size: number };
async function lines(doc: PDFDocumentProxy, n: number): Promise<Line[]> {
  const page = await doc.getPage(n), out: (Line & { y: number })[] = [];
  for (const i of (await page.getTextContent()).items) {
    if (!("str" in i) || !i.str) continue;
    const size = Math.hypot(i.transform[2], i.transform[3]), y = i.transform[5], last = out.at(-1);
    if (last && Math.abs(last.y - y) < size * 0.4) { last.text += i.str; last.size = Math.max(last.size, size); } else out.push({ text: i.str, size, y });
  }
  page.cleanup();
  return out.map((l) => ({ text: l.text.replace(/\s+/g, " ").trim(), size: l.size })).filter((l) => l.text);
}

/** Lines that look like headings, from the outline if there is one, otherwise from text size and numbering. */
export async function headings(doc: PDFDocumentProxy, tell: (s: string) => void): Promise<{ page: number; text: string }[]> {
  const out: { page: number; text: string }[] = [];
  const outline = await doc.getOutline().catch(() => null);
  const walk = async (items: NonNullable<typeof outline>, depth: number) => {
    for (const o of items) {
      try {
        const dest = typeof o.dest === "string" ? await doc.getDestination(o.dest) : o.dest;
        if (dest?.[0]) out.push({ page: (await doc.getPageIndex(dest[0])) + 1, text: o.title.slice(0, 150) });
      } catch { /* a broken bookmark */ }
      if (o.items?.length && depth < 3) await walk(o.items, depth + 1);
    }
  };
  if (outline?.length) await walk(outline, 0);
  if (out.length >= 12) return out.slice(0, 900);
  out.length = 0;
  const pages: Line[][] = [];
  for (let n = 1; n <= doc.numPages; n++) { pages.push(await lines(doc, n)); if (n % 40 === 0) tell(`Reading page ${n} of ${doc.numPages}`); }
  const sizes = pages.flat().flatMap((l) => Array(Math.ceil(l.text.length / 20)).fill(l.size)).sort((a, b) => a - b), body = sizes[Math.floor(sizes.length / 2)] ?? 10;
  const seen = new Map<string, number>();
  pages.forEach((ls, i) => ls.forEach((l) => {
    const numbered = /^\d{1,2}[.\-]\d{1,2}\s+\p{L}/u.test(l.text), big = l.size > body * 1.35 && /\p{L}{3}/u.test(l.text);
    // Worked numbers and bullet points are often set large too.
    if (l.text.length > 90 || !(numbered || big) || /^(?:[^\p{L}\d]|\d[\d.,]*\s?(?:[a-zA-Z]{1,3}|x 10)\b)/u.test(l.text)) return;
    const n = (seen.get(l.text) ?? 0) + 1;
    seen.set(l.text, n);
    if (n <= 2) out.push({ page: i + 1, text: l.text.slice(0, 150) }); // running headers repeat
  }));
  // Keep the biggest book within what one request can carry, evenly through the document.
  const step = Math.ceil(out.length / 900);
  return out.filter((_, i) => i % step === 0);
}

export async function pageTexts(doc: PDFDocumentProxy, from: number, to: number): Promise<{ page: number; text: string }[]> {
  const out = [];
  for (let n = from; n <= Math.min(to, doc.numPages, from + LIMITS.topicPages - 1); n++) out.push({ page: n, text: (await lines(doc, n)).map((l) => l.text).join("\n") });
  return out;
}
/** Pages worth reading as pictures: all of a scan, otherwise those with the most equations. */
export function pagesToSee(ps: { page: number; text: string }[]): number[] {
  const maths = (t: string) => (t.match(/[=∆Δ√∝×÷±≈]|\b\d+(?:\.\d+)?\s?(?:N|C|V|J|m\/s|kg)\b/g) ?? []).length;
  const scan = ps.filter((p) => p.text.length > 200).length < ps.length / 2;
  return (scan ? ps : ps.filter((p) => maths(p.text) > 3).sort((a, b) => maths(b.text) - maths(a.text))).slice(0, LIMITS.photos).map((p) => p.page).sort((a, b) => a - b);
}

const MAX_SIDE = 1500;
const jpeg = (c: HTMLCanvasElement) => { for (const q of [0.82, 0.65, 0.5]) { const u = c.toDataURL("image/jpeg", q); if (u.length < 980_000) return u; } return c.toDataURL("image/jpeg", 0.35); };
export async function renderPage(doc: PDFDocumentProxy, n: number): Promise<string> {
  const page = await doc.getPage(n), base = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: MAX_SIDE / Math.max(base.width, base.height) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport, background: "#fff" }).promise;
  page.cleanup();
  return jpeg(canvas);
}
/** Shrinks a photo. Drawing it again also drops location and camera details. */
export async function shrinkPhoto(f: File): Promise<string> {
  let img: ImageBitmap;
  try { img = await createImageBitmap(f); } catch { throw new Error(`"${f.name}" couldn't be opened as a photo.`); }
  const k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height)), canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * k);
  canvas.height = Math.round(img.height * k);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  return jpeg(canvas);
}
