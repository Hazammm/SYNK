import { ImageResponse } from "next/og";

// The preview card shown when a Synk link is shared in chat apps and social posts.
// It mirrors the home page: dark, the jade glow, and the "Ask once" headline.
export const alt = "Synk: Ask once. Synk AI checks your chat, tickets and docs.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const JADE = "#3cc79e";
const INK = "#f4f6f5";
const BG = "#0f1110";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px 72px", background: BG, backgroundImage: "radial-gradient(70% 60% at 50% 0%, rgba(47,184,145,0.32), rgba(15,17,16,0) 70%)", color: INK }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <svg width="56" height="56" viewBox="216 213 600 600">
            <path fill={JADE} d="M330 220h52a110 110 0 0 1 110 110v162H330a110 110 0 0 1-110-110v-52a110 110 0 0 1 110-110Z" />
            <circle fill={INK} cx="668" cy="356" r="142" />
            <path fill="none" stroke={BG} strokeWidth="40" strokeLinecap="round" strokeLinejoin="round" d="m606 360 44 44 84-90" />
            <path fill={INK} d="M256 532h144l92 92v144a36 36 0 0 1-36 36H256a36 36 0 0 1-36-36V568a36 36 0 0 1 36-36Z" />
            <path fill="#2f8c70" d="m400 532 92 92h-80a12 12 0 0 1-12-12Z" />
            <path fill={INK} d="M532 532h280a280 280 0 0 1-280 280Z" />
          </svg>
          <span style={{ fontSize: 52, fontWeight: 700, letterSpacing: "-0.03em" }}>Synk</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <div style={{ display: "flex", alignSelf: "flex-start", padding: "10px 22px", borderRadius: 999, border: "2px solid rgba(60,199,158,0.45)", background: "rgba(60,199,158,0.12)", color: JADE, fontSize: 26, fontWeight: 600 }}>
            Synk AI · Free during beta
          </div>
          <div style={{ display: "flex", flexDirection: "column", fontSize: 76, fontWeight: 700, lineHeight: 1.05, letterSpacing: "-0.04em" }}>
            <span>Ask once.</span>
            <span style={{ color: JADE }}>Synk AI checks your chat,</span>
            <span style={{ color: JADE }}>tickets and docs.</span>
          </div>
        </div>

        <div style={{ display: "flex", gap: 14, fontSize: 26, color: "#9ea6a2" }}>
          {["Chat", "Tickets", "Docs", "Time"].map(item => (
            <span key={item} style={{ display: "flex", padding: "8px 18px", borderRadius: 12, border: "2px solid rgba(244,246,245,0.12)" }}>{item}</span>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
