import { Inline } from "@/components/rich-text";
import { getPicture } from "@/data/pictures";
import type { View } from "@/lib/lesson/schema";
import { cn } from "cn";

/** A photo or drawing from the collection, with a caption and the credit its licence asks for. */
export function PictureView({ view }: { view: Extract<View, { kind: "picture" }> }) {
  const p = getPicture(view.picture);
  if (!p) return <p className="text-muted-foreground">This picture isn&apos;t available.</p>;
  const link = "underline underline-offset-4 hover:text-foreground";
  return (
    <figure>
      <img src={`/pictures/${p.id}.webp`} alt={p.alt} width={p.width} height={p.height} className={cn("mx-auto h-auto max-h-[45dvh] w-auto max-w-full rounded-2xl lg:max-h-[60dvh]", p.paper && "bg-white p-3")} />
      <figcaption className="mt-4 space-y-2">
        <p><Inline>{view.ask}</Inline></p>
        <p className="text-sm text-muted-foreground"><a className={link} href={p.source} target="_blank" rel="noreferrer">{p.title}</a>, {p.by}, {p.licenceUrl ? <a className={link} href={p.licenceUrl} target="_blank" rel="noreferrer">{p.licence}</a> : p.licence.toLowerCase()}. Resized.</p>
      </figcaption>
    </figure>
  );
}
