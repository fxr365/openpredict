import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { StoreLoader } from "@/components/store-loader";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree" });

export const metadata: Metadata = {
  title: { default: "OpenPredict", template: "%s · OpenPredict" },
  description: "Turn any physics material into an interactive lesson. Predict first, then see what happens.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: dark)", color: "#0B1020" }, { media: "(prefers-color-scheme: light)", color: "#F6F7FB" }] };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={figtree.variable} suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="class" defaultTheme="dark" disableTransitionOnChange>
          <TooltipProvider delayDuration={200}><StoreLoader />{children}</TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
