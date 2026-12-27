"use client";
import katex from "katex";
import { useLayoutEffect, useRef } from "react";
import { cn } from "cn";

export function Maths({ tex, block, className }: { tex: string; block?: boolean; className?: string }) {
  // KaTeX escapes its input, and `trust: false` blocks links and raw HTML.
  const html = katex.renderToString(tex, { displayMode: block, throwOnError: false, trust: false, strict: false });
  const ref = useRef<HTMLSpanElement>(null);
  // A line of working that is a little too long shrinks to fit its column. A longer one breaks between its terms, as it would on paper.
  useLayoutEffect(() => {
    const el = ref.current, line = el?.querySelector<HTMLElement>(".katex-display"), maths = line?.querySelector<HTMLElement>(".katex");
    if (!block || !el || !line || !maths) return;
    const fit = () => {
      el.style.fontSize = maths.style.whiteSpace = "";
      const room = () => line.clientWidth / line.scrollWidth;
      if (room() < 0.8) maths.style.whiteSpace = "normal";
      if (room() < 1) el.style.fontSize = `${Math.max(0.7, room() * 0.98)}em`;
    };
    fit();
    let width = el.clientWidth;
    const watch = new ResizeObserver(() => { if (el.clientWidth !== width) { width = el.clientWidth; fit(); } });
    watch.observe(el);
    document.fonts.ready.then(fit);
    return () => watch.disconnect();
  }, [block, html]);
  return <span ref={ref} className={cn(block && "block", className)} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** Plain text with maths between dollar signs, blank lines between paragraphs, and "- " before each point of a list. */
export function Rich({ children, className }: { children: string; className?: string }) {
  const paras = children.split(/\n{2,}|\n(?=[-•] )/), point = (s?: string) => !!s && /^[-•] /.test(s);
  return (
    <div className={cn("space-y-3", className)}>
      {paras.map((para, i) => {
        if (!point(para)) return <p key={i}><Inline>{para}</Inline></p>;
        if (point(paras[i - 1])) return null;
        const rest = paras.slice(i), end = rest.findIndex((x) => !point(x));
        return <ul key={i} className="list-disc space-y-1.5 pl-5">{rest.slice(0, end < 0 ? undefined : end).map((x, j) => <li key={j}><Inline>{x.slice(2)}</Inline></li>)}</ul>;
      })}
    </div>
  );
}
export const Inline = ({ children }: { children: string }) => {
  const parts = children.split("$");
  // A bracket before maths, and a unit or full stop after it, stay on the same line as the maths.
  const lead = (s = "") => s.match(/[(“"]$/)?.[0] ?? "", tail = (s = "") => s.match(TAIL)?.[0] ?? "";
  return <>{parts.map((part, j) => (j % 2
    ? <span key={j} className={part.length < 40 ? "whitespace-nowrap" : undefined}>{lead(parts[j - 1])}<Maths tex={part} />{tail(parts[j + 1])}</span>
    : <Subscripts key={j}>{part.slice(j ? tail(part).length : 0, j < parts.length - 1 && lead(part) ? -1 : undefined).replace(NUMBER_UNIT, "$1\u00a0")}</Subscripts>))}</>;
};
const UNIT = "[μµnmkMGcp]?(?:C|m|g|N|J|V|s|eV|Hz|W|h)(?:/(?:C|m|kg|s)[²2]?)?(?![A-Za-z])";
const TAIL = new RegExp(`^(?: ${UNIT})?[.,;:?!)]*`), NUMBER_UNIT = new RegExp(`(\\d) (?=${UNIT})`, "g");
/** V_i written outside dollar signs still shows as V with a small i. */
const Subscripts = ({ children }: { children: string }) => children.split(/\b([A-Za-z]{1,2}_[A-Za-z0-9]{1,4})\b/).map((t, i) => (i % 2 ? <i key={i}>{t.split("_")[0]}<sub>{t.split("_")[1]}</sub></i> : t));
