import type { Metadata, Viewport } from "next";
import { Outfit } from "next/font/google";
import { FeedbackHost } from "@/components/feedback/feedback";
import { RouteLoader } from "@/components/RouteLoader";
import { MARK_APP_SCRIPT } from "@/lib/in-app";
import "./globals.css";

const outfit = Outfit({ variable: "--font-outfit", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "goti · Ride sharing in Saudi Arabia", template: "%s · goti" },
  description: "Share rides across Riyadh, Jeddah, Makkah, Madinah and the whole Kingdom. Set your fare, pick your chauffeur.",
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
    <html lang="en" suppressHydrationWarning className={`${outfit.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-cream text-ink">
        <script dangerouslySetInnerHTML={{ __html: MARK_APP_SCRIPT }} />
        {children}
        <RouteLoader />
        <FeedbackHost />
      </body>
    </html>
  );
}
