"use client";

import { useState } from "react";
import { trackEvent } from "@/lib/analytics/client";

export function ShareControls({ slug, signalId }: { slug: string; signalId: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = `${window.location.origin}/signals/${slug}`;
    if (navigator.share) {
      await navigator.share({ title: document.title, url });
      trackEvent("signal_share", { objectId: signalId });
      return;
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    trackEvent("signal_copy", { objectId: signalId });
  };
  return <button className="quiet-button" aria-live="polite" onClick={() => void share()}>{copied ? "Link copied" : "Share signal"}</button>;
}
