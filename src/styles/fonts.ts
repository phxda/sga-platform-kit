import { IBM_Plex_Mono, Source_Serif_4, Work_Sans } from "next/font/google";

/** Page titles, section heads and summary figures (600). JHU brand serif. */
export const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  weight: ["600"],
  variable: "--font-source-serif",
  display: "swap",
});

/** All interface text (variable, 400-700). JHU brand sans. */
export const workSans = Work_Sans({
  subsets: ["latin"],
  variable: "--font-work-sans",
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
  sourceSerif.variable,
  workSans.variable,
  plexMono.variable,
].join(" ");
