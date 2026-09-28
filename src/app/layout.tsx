import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Mukta } from "next/font/google";
import { Toaster } from "sonner";

import { MotionProvider } from "@/components/motion-provider";
import { RevealObserver } from "@/components/reveal-observer";

import "./globals.css";

/* Barlow Condensed is the departure board: tight uppercase gate numerals
   and section strips. Mukta is the reading face and carries Devanagari —
   display words fall through to it, so Nepali headlines stay in-family. */
const cond = Barlow_Condensed({
  variable: "--font-cond",
  subsets: ["latin"],
  weight: ["600", "700"],
  display: "swap",
});

const mukta = Mukta({
  variable: "--font-mukta",
  subsets: ["devanagari", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Poster — the noticeboard",
    template: "%s · Poster",
  },
  description:
    "Notices for Nepal: water cuts, road diversions, lost and found, rooms to rent, local events. One public board, pasted up by the people actually there.",
  applicationName: "Poster",
  manifest: "/manifest.json",
  keywords: ["Nepal", "noticeboard", "local", "community", "पोस्टर"],
  openGraph: {
    type: "website",
    siteName: "Poster",
    title: "Poster — the noticeboard",
    description:
      "Everything happening on your street, posted and stamped.",
    locale: "en_US",
    alternateLocale: ["ne_NP"],
    url: siteUrl,
  },
  twitter: {
    card: "summary_large_image",
    title: "Poster — the noticeboard",
    description: "Everything happening on your street, posted and stamped.",
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e9eaec" },
    { media: "(prefers-color-scheme: dark)", color: "#15171b" },
  ],
  width: "device-width",
  initialScale: 1,
};

/**
 * Applies the stored theme before first paint so the page does not flash the
 * wrong background, and marks `html.js` so scroll-reveal start states only
 * exist when a script can reveal them again. Kept inline and tiny — head.
 */
const themeInit = `(function(){var s=document.documentElement;s.classList.add("js");try{var t=localStorage.getItem("poster-theme");var d=t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches);if(d)s.classList.add("dark");}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${cond.variable} ${mukta.variable} h-full`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body className="flex min-h-full flex-col antialiased">
        <MotionProvider>{children}</MotionProvider>
        <RevealObserver />
        <Toaster
          position="top-center"
          closeButton
          richColors
          toastOptions={{ classNames: { toast: "!font-sans" } }}
        />
      </body>
    </html>
  );
}
