import type { Metadata } from "next";
import { BrowserBridge } from "@/components/browser-app";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {
    default: "WE 4 U Invoice Management",
    template: "%s · WE 4 U",
  },
  description: "Invoice management system for WE 4 U (Pvt) Ltd.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <BrowserBridge />
        {children}
      </body>
    </html>
  );
}
