// Synk AI's own mark: Synk's chat bubble (the same shape as in the logo) with a face, so the assistant reads as
// a teammate you talk to. Colours come from the logo tokens, so it follows the theme like the main mark.
export default function SynkAiMark({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path fill="var(--logo-chat)" d="M7 2.5h10A4.5 4.5 0 0 1 21.5 7v7a4.5 4.5 0 0 1-4.5 4.5h-5.6l-4.3 3.3c-.6.5-1.6 0-1.6-.8v-2.6A4.5 4.5 0 0 1 2.5 14V7A4.5 4.5 0 0 1 7 2.5Z" />
      <rect fill="var(--on-accent)" x="7.9" y="7.6" width="2.2" height="3.6" rx="1.1" />
      <rect fill="var(--on-accent)" x="13.9" y="7.6" width="2.2" height="3.6" rx="1.1" />
      <path fill="none" stroke="var(--on-accent)" strokeWidth="1.7" strokeLinecap="round" d="M8.8 14c1.8 1.4 4.6 1.4 6.4 0" />
    </svg>
  );
}
