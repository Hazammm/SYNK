import { Bricolage_Grotesque } from "next/font/google";

// Display face for the public pages (home, 404 and error pages). The app itself keeps Geist.
export const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-display", display: "swap", axes: ["opsz"] });
