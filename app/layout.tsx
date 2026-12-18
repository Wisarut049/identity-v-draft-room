import type { Metadata } from "next";
import "@fontsource/noto-sans-thai/400.css";
import "@fontsource/noto-sans-thai/600.css";
import "@fontsource/cormorant-garamond/500.css";
import "@fontsource/cormorant-garamond/600.css";
import "./globals.css";
export const metadata: Metadata = { title: "The Manor — Identity V Pick / Ban", description: "A live drafting room for Identity V. Four survivors. One hunter. Every choice matters.", robots: { index: false, follow: false }, referrer: "no-referrer" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="th"><body>{children}</body></html>; }
