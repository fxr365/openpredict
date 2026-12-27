import type { Metadata } from "next";
import { SettingsPage } from "@/components/settings-page";
import { Shell } from "@/components/shell";
export const metadata: Metadata = { title: "Settings" };
export default function Page() { return <Shell><SettingsPage /></Shell>; }
