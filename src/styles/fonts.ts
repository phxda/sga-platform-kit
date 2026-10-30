import { IBM_Plex_Mono, Libre_Franklin, Public_Sans } from "next/font/google";

/** Page titles and section heads (600, 800). */
export const libreFranklin = Libre_Franklin({
  subsets: ["latin"],
  weight: ["600", "800"],
  variable: "--font-libre-franklin",
  display: "swap",
});

/** All interface text (variable, 400–700). */
export const publicSans = Public_Sans({
  subsets: ["latin"],
  variable: "--font-public-sans",
  display: "swap",
});

/** Record IDs only (INI-0042, COM-0108 ...). */
export const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["500"],
  variable: "--font-plex-mono",
  display: "swap",
});

export const fontVariables = [
  libreFranklin.variable,
  publicSans.variable,
  plexMono.variable,
].join(" ");
