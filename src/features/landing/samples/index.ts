import type { ComponentType } from "react";
import Sample1 from "./Sample1";
import Sample2 from "./Sample2";
import Sample3 from "./Sample3";
import Sample4 from "./Sample4";
import Sample5 from "./Sample5";
import { AiAnswerPanel, ChangelogPanel, FounderNotePanel, PromisesPanel, TipsPanel } from "./panels";

// The five landing samples, each paired with a sign-in panel strategy.
export const SAMPLES: { id: string; name: string; idea: string; panel: string; Landing: ComponentType<{ signInHref?: string }>; Panel: ComponentType }[] = [
  { id: "1", name: "One workspace", idea: "Editorial and calm, close to today's brand. Leads with “one workspace instead of four”.", panel: "What's new: real releases, for returning users", Landing: Sample1, Panel: ChangelogPanel },
  { id: "2", name: "AI first", idea: "Always dark and product-led. Leads with one AI that checks chat, tickets and docs.", panel: "Proof: one question answered from chat, tickets and docs", Landing: Sample2, Panel: AiAnswerPanel },
  { id: "3", name: "Follow one ticket", idea: "Warm and story-led. One ticket travels through all four tools as you scroll.", panel: "Welcome back: five tips that make you faster", Landing: Sample3, Panel: TipsPanel },
  { id: "4", name: "Spec sheet", idea: "Precise and technical. Leads with control: one permission check and an AI that asks first.", panel: "Trust: the three rules Synk AI follows", Landing: Sample4, Panel: PromisesPanel },
  { id: "5", name: "Manifesto", idea: "Minimal, with very large type. One idea per screen.", panel: "A short note from the founder", Landing: Sample5, Panel: FounderNotePanel },
];
