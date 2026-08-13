type EventName =
  | "landing_view"
  | "play_start"
  | "track_start"
  | "track_error"
  | "survival_30m"
  | "mode_change"
  | "editorial_heard"
  | "signal_share"
  | "signal_copy"
  | "recovery";

export function trackEvent(
  name: EventName,
  input: { sessionId?: string; objectId?: string; metadata?: Record<string, string | number | boolean | null> } = {},
) {
  if (process.env.NEXT_PUBLIC_ANALYTICS_ENABLED !== "true") return;
  const body = JSON.stringify({
    sessionId: input.sessionId,
    name,
    objectId: input.objectId,
    metadata: input.metadata ?? {},
    occurredAt: new Date().toISOString(),
  });
  if (navigator.sendBeacon) {
    navigator.sendBeacon("/api/events", new Blob([body], { type: "application/json" }));
    return;
  }
  void fetch("/api/events", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true });
}
