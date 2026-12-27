import type { Metadata } from "next";
import { LessonGrid } from "@/components/lesson-grid";
import { Shell } from "@/components/shell";
export const metadata: Metadata = { title: "My lessons" };
export default function Page() { return <Shell><LessonGrid /></Shell>; }
