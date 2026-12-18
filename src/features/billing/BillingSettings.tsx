"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/Primitives";
import { request } from "@/lib/client-http";
import { Section, useSaving } from "@/features/account/PersonalSettings";
import styles from "@/features/account/Settings.module.css";

type Billing = {
  enabled: boolean; testMode: boolean; plan: "FREE" | "PRO"; status: string | null;
  currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean; hasCustomer: boolean;
  aiMessagesToday: number; aiMessageLimit: number | null;
};
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

// The workspace's plan. Paying, changing the card and cancelling all happen on Stripe's own pages.
export default function BillingSettings({ workspaceId }: { workspaceId: string }) {
  const [billing, setBilling] = useState<Billing | null>(null);
  const saving = useSaving();

  useEffect(() => {
    // Back from Stripe Checkout, the plan changes once Stripe's webhook arrives, usually within seconds.
    const returned = new URLSearchParams(window.location.search).get("billing") === "done";
    let timer: ReturnType<typeof setTimeout> | undefined, tries = 0;
    const load = () => request<{ billing: Billing }>(`/api/workspaces/${workspaceId}/billing`).then(({ billing: next }) => {
      setBilling(next);
      if (returned && next.plan === "FREE" && ++tries < 10) timer = setTimeout(load, 2000);
    }).catch(() => undefined);
    void load();
    return () => clearTimeout(timer);
  }, [workspaceId]);

  const open = (path: string) => void saving.run(async () => {
    window.location.assign((await request<{ url: string }>(`/api/workspaces/${workspaceId}/${path}`, { method: "POST" })).url);
    return "Opening Stripe…";
  });

  // Without Stripe set up there are no plans: every workspace has every feature.
  if (!billing?.enabled) return null;
  const pro = billing.plan === "PRO";
  return <Section title="Plan" description={pro ? "Pro: unlimited Synk AI messages." : `Free: ${billing.aiMessageLimit} Synk AI messages a day. Pro removes the limit. Stripe shows the price before you pay.`}>
    <p>
      <strong>{pro ? "Pro" : "Free"}</strong>{" "}
      {pro && billing.currentPeriodEnd && (billing.cancelAtPeriodEnd ? `ends on ${day(billing.currentPeriodEnd)}, then the workspace goes back to Free.` : `renews on ${day(billing.currentPeriodEnd)}.`)}
      {!pro && `${billing.aiMessagesToday} of ${billing.aiMessageLimit} Synk AI messages used in the last 24 hours.`}
    </p>
    {billing.status === "past_due" && <p role="alert" className={styles.error}>The last payment failed. Stripe will try again. Update the card to keep Pro.</p>}
    <div className={styles.actions}>
      {!pro && <Button variant="primary" disabled={saving.busy} onClick={() => open("billing")}>Upgrade to Pro</Button>}
      {billing.hasCustomer && <Button disabled={saving.busy} onClick={() => open("billing/portal")}>{pro ? "Manage billing" : "Billing history"}</Button>}
    </div>
    {billing.testMode && <p className={styles.hint}>Stripe test mode: no real money is charged. Pay with card 4242 4242 4242 4242, any future date and any CVC.</p>}
    {saving.feedback}
  </Section>;
}
