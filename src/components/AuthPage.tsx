"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { signIn } from "next-auth/react";
import { Eye, EyeOff, KeyRound, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { Button, Input } from "./Primitives";
import { LogoMark } from "@/components/Logo";
import { display } from "@/lib/fonts";
import { messageOf, request } from "@/features/chat/client";
import styles from "./StudioAuth.module.css";

/** Inline SVG for the Google "G" logo — no extra dependency. */
function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
      <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" />
      <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z" />
    </svg>
  );
}

/** The GitHub mark follows the text colour, as GitHub asks for dark backgrounds; Bitbucket keeps its blue. */
function GitHubIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}

function BitbucketIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path fill="#2684FF" d="M.778 1.213a.768.768 0 0 0-.768.892l3.263 19.81c.084.5.515.868 1.022.873H19.95a.772.772 0 0 0 .77-.646l3.27-20.03a.768.768 0 0 0-.768-.891zM14.52 15.53H9.522L8.17 8.466h7.561z" />
    </svg>
  );
}

const PROVIDER_ICONS: Record<string, () => React.ReactNode> = { github: GitHubIcon, bitbucket: BitbucketIcon };

export default function AuthPage({
  inviteToken,
  authError,
  googleEnabled,
  codeHosts = [],
}: {
  inviteToken: string;
  authError: string;
  googleEnabled?: boolean;
  codeHosts?: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(authError);
  // Accounts with two-factor sign-in are asked for a code after the password is accepted.
  const [needCode, setNeedCode] = useState(false);
  const [code, setCode] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true); setError("");
    try {
      const email = String(data.get("email")).trim().toLowerCase();
      const result = await signIn("credentials", { email, password, ...(needCode && { code }), redirect: false });
      if (result?.error === "TwoFactorRequired") { setNeedCode(true); return; }
      if (result?.error === "InvalidTwoFactor") { setError("That code is not right. Try the newest code from your app, or a recovery code."); return; }
      if (!result?.ok || result.error) { setError("Invalid email or password"); return; }
      if (inviteToken) {
        await request(`/api/invites/${encodeURIComponent(inviteToken)}/accept-existing`, { method: "POST", body: "{}" });
      }
      router.replace("/");
      router.refresh();
    } catch (error) { setError(messageOf(error)); } finally { setBusy(false); }
  }

  async function oauthSignIn(provider: string) {
    if (busy) return;
    setBusy(true);
    try {
      await signIn(provider, { callbackUrl: "/" });
    } catch {
      setBusy(false);
    }
  }

  return <main className={`${styles.authPage} ${display.variable}`} data-theme="light">
    <header className={styles.header}><Link href="/" aria-label="Synk home" className={styles.brand}><LogoMark size={26} /><span>Synk</span></Link></header>
    <section className={styles.authCard}>
      <p className={styles.sticker}>Welcome back</p>
      <h1>Sign in to Synk</h1>
      <p className={styles.tagline}>We suggest using the email address you use at work.</p>
      <form onSubmit={submit} className={styles.form}>
        <label className={styles.field}><span>Email</span><div className={styles.inputWrap}><Mail size={17} /><Input name="email" type="email" autoComplete="email" placeholder="you@company.com" required maxLength={254} /></div></label>
        <label className={styles.field}><span>Password</span><div className={styles.inputWrap}><LockKeyhole size={17} /><Input name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Enter your password" required maxLength={72} value={password} onChange={event => setPassword(event.target.value)} /><button className={styles.eye} onClick={() => setShowPassword(!showPassword)} type="button" aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>
        {needCode && <label className={styles.field}><span>Two-factor code</span><div className={styles.inputWrap}><ShieldCheck size={17} /><Input name="code" inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code or recovery code" required maxLength={20} autoFocus value={code} onChange={event => setCode(event.target.value)} aria-describedby="code-hint" /></div><small id="code-hint">Open your authenticator app, or use one of your recovery codes.</small></label>}
        <div className={styles.formOptions}><span /><Link href="/forgot-password">Forgot password?</Link></div>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <Button variant="primary" type="submit" disabled={busy} className={styles.submit}>{busy ? "Please wait…" : "Sign in"}</Button>
      </form>
      {(googleEnabled || codeHosts.length > 0) && <div className={styles.divider}>or</div>}
      {(googleEnabled || codeHosts.length > 0) && <div className={styles.providers}>
        {googleEnabled && <button className={styles.providerButton} type="button" onClick={() => void oauthSignIn("google")} disabled={busy} aria-label="Continue with Google">
          <GoogleIcon />Google
        </button>}
        {codeHosts.map(provider => {
          const Icon = PROVIDER_ICONS[provider.id];
          return <button key={provider.id} className={styles.providerButton} type="button" onClick={() => void oauthSignIn(provider.id)} disabled={busy} aria-label={`Continue with ${provider.name}`}>
            {Icon ? <Icon /> : <KeyRound size={17} aria-hidden="true" />}{provider.name}
          </button>;
        })}
      </div>}
      <p className={styles.switch}>New to Synk? <Link href="/create-workspace">Create a workspace</Link></p>
      <p className={styles.legal}>By continuing you agree to the <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy policy</Link>.</p>
      {inviteToken && <p className={styles.secure}>Sign in with the invited email to join this workspace.</p>}
    </section>
  </main>;
}
