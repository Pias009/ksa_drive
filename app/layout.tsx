import type { Metadata, Viewport } from "next";
import { Outfit } from "next/font/google";
import { FeedbackHost } from "@/components/feedback/feedback";
import "./globals.css";

const outfit = Outfit({ variable: "--font-outfit", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "goti.site · Ride sharing in Saudi Arabia", template: "%s · goti.site" },
  description: "Share rides across Riyadh, Jeddah, Makkah, Madinah and the whole Kingdom. Set your fare, pick your driver.",
  icons: { icon: "/brand/mark.svg" },
};

export const viewport: Viewport = {
  themeColor: "#0B6466",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${outfit.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-cream text-ink">
        {children}
        <FeedbackHost />
      </body>
    </html>
  );
}
