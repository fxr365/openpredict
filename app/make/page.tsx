import type { Metadata } from "next";
import { Suspense } from "react";
import { Maker } from "@/components/maker";
import { Shell } from "@/components/shell";
export const metadata: Metadata = { title: "Making a lesson" };
export default function Page() { return <Shell><Suspense><Maker /></Suspense></Shell>; }
