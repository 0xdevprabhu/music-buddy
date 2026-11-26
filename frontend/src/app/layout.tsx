import type { Metadata } from "next";
import {
  Space_Grotesk,
  Playfair_Display,
  Fraunces,
  Plus_Jakarta_Sans,
  Outfit,
} from "next/font/google";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "700"],
  variable: "--font-neon",
});

const playfairDisplay = Playfair_Display({
  subsets: ["latin"],
  weight: ["600", "700"],
  style: ["normal", "italic"],
  variable: "--font-melody",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-retro",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "700"],
  variable: "--font-ocean",
});

const outfit = Outfit({
  subsets: ["latin"],
  weight: ["600", "800"],
  variable: "--font-fire",
});

export const metadata: Metadata = {
  title: "MusicBuddy | Synchronized Lyrics & Reel Studio",
  description:
    "Upload songs once, generate synchronized Tamil/Tanglish, Hindi/Hinglish, and English lyrics saved per movie JSON, and record Reels in custom themes.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`dark h-full ${spaceGrotesk.variable} ${playfairDisplay.variable} ${fraunces.variable} ${plusJakarta.variable} ${outfit.variable}`}
    >
      <body className="min-h-full flex flex-col bg-[#07080d] text-white selection:bg-purple-500/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
