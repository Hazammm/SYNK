import { ImageResponse } from "next/og";

// The preview card shown when a Synk link is shared in chat apps and social posts.
// It mirrors the home page's Studio Blocks style: cream paper, ink outlines, hard shadows and the same headline.
export const alt = "Slack, Jira, Notion, Toggl. Or just Synk.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const PAPER = "#f6f1e7";
const INK = "#1b1f1c";
const JADE = "#17785f";
const MINT = "#cdebdd";
const BUTTER = "#f3dc9a";
const HEADLINE = ["Slack, Jira, Notion, Toggl.", "Or just Synk."];
const BADGE = "Free while we're in beta";
const CHIPS = [["Chat", MINT], ["Tickets", BUTTER], ["Docs", "#ffffff"], ["Time", MINT]];

// Bricolage Grotesque ExtraBold, trimmed to the letters on this card. If Google Fonts can't be reached while
// the card is built, it falls back to the default font instead of failing the build.
async function displayFont() {
  const text = encodeURIComponent(["Synk", "Synk AI", ...HEADLINE, BADGE, ...CHIPS.map(([label]) => label)].join(""));
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@800&text=${text}`)).text();
  const file = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
  if (!file) throw new Error("Google Fonts sent no font file");
  return (await fetch(file)).arrayBuffer();
}

export default async function OpengraphImage() {
  const font = await displayFont().catch(() => null);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "56px 68px 64px", background: PAPER, color: INK, fontFamily: "Bricolage Grotesque", fontWeight: 800 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <svg width="56" height="56" viewBox="216 213 600 600">
              <path fill={JADE} d="M330 220h52a110 110 0 0 1 110 110v162H330a110 110 0 0 1-110-110v-52a110 110 0 0 1 110-110Z" />
              <circle fill={INK} cx="668" cy="356" r="142" />
              <path fill="none" stroke={MINT} strokeWidth="40" strokeLinecap="round" strokeLinejoin="round" d="m606 360 44 44 84-90" />
              <path fill={INK} d="M256 532h144l92 92v144a36 36 0 0 1-36 36H256a36 36 0 0 1-36-36V568a36 36 0 0 1 36-36Z" />
              <path fill="#a9dcc7" d="m400 532 92 92h-80a12 12 0 0 1-12-12Z" />
              <path fill={INK} d="M532 532h280a280 280 0 0 1-280 280Z" />
            </svg>
            <span style={{ fontSize: 50, letterSpacing: "-1.5px" }}>Synk</span>
          </div>
          <div style={{ display: "flex", padding: "10px 24px", border: `3px solid ${INK}`, borderRadius: 999, background: BUTTER, fontSize: 26, transform: "rotate(-3deg)" }}>{BADGE}</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", fontSize: 86, lineHeight: 1, letterSpacing: "-4px" }}>{HEADLINE.map(line => <span key={line}>{line}</span>)}</div>

        <div style={{ display: "flex", gap: 18 }}>
          {CHIPS.map(([label, fill]) => (
            <span key={label} style={{ display: "flex", padding: "10px 22px", border: `3px solid ${INK}`, borderRadius: 16, background: fill, fontSize: 30, boxShadow: `5px 5px 0 ${INK}` }}>{label}</span>
          ))}
          <span style={{ display: "flex", padding: "10px 22px", border: `3px solid ${INK}`, borderRadius: 16, background: JADE, color: "#ffffff", fontSize: 30, boxShadow: `5px 5px 0 ${INK}` }}>Synk AI</span>
        </div>
      </div>
    ),
    { ...size, fonts: font ? [{ name: "Bricolage Grotesque", data: font, weight: 800, style: "normal" }] : undefined },
  );
}
