import type { Metadata } from "next";
import { GraphPage } from "@/components/graph/page";
import { Shell } from "@/components/shell";
export const metadata: Metadata = { title: "Concept graph" };
export default function Page() { return <Shell><GraphPage /></Shell>; }
