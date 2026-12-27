import { Home } from "@/components/home";
import { Shell } from "@/components/shell";

export default async function Page({ searchParams }: { searchParams: Promise<{ topic?: string }> }) {
  const { topic } = await searchParams;
  return <Shell><Home topic={typeof topic === "string" ? topic.slice(0, 120) : ""} /></Shell>;
}
