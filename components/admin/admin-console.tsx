"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Check, CircleAlert, ImageOff, LoaderCircle, LogOut, Play, Power, RefreshCw, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { NewsMode, Track, VisualAsset } from "@/lib/domain/types";
import type { AdminEditorialItem, NewsFeedSummary } from "@/lib/news/types";
import type { StationSettings } from "@/lib/station/default-settings";

type Section = "overview" | "music" | "schedule" | "visuals" | "editorial" | "sources" | "voice" | "operations";
type Dashboard = {
  mode: string;
  counts: Record<string, number>;
  flags: Record<string, boolean>;
  settings: StationSettings;
  jobs: Array<{ id: string; jobName: string; status: string; startedAt: string; error?: string | null }>;
  audit: Array<{ id: string; action: string; entityType: string; occurredAt: string }>;
};
type ScheduleRow = { id: string; startsAt: string; endsAt: string; revision: number; track: Track };

class AdminAuthenticationRequired extends Error {}

const sections: Array<{ value: Section; label: string }> = [
  { value: "overview", label: "Overview" },
  { value: "music", label: "Music" },
  { value: "schedule", label: "Schedule" },
  { value: "visuals", label: "Visuals" },
  { value: "editorial", label: "Editorial" },
  { value: "sources", label: "News sources" },
  { value: "voice", label: "Voice & style" },
  { value: "operations", label: "Operations" },
];

const editorialModels = ["gpt-4.1-mini-2025-04-14", "gpt-5.6-luna", "gpt-5.6-terra", "gpt-5.6-sol"];
const primaryVoices = ["alloy", "ash", "ballad", "coral", "echo", "sage", "shimmer", "verse", "marin", "cedar"];
const fallbackVoices = [...primaryVoices, "nova", "onyx", "fable"];
const dateTimeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });

function csrfToken() {
  return decodeURIComponent(document.cookie.split("; ").find((row) => row.startsWith("signal_admin_csrf="))?.split("=").slice(1).join("=") ?? "");
}

async function adminRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const mutation = init?.method && init.method !== "GET";
  const response = await fetch(url, {
    cache: "no-store",
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(mutation ? { "x-csrf-token": csrfToken() } : {}),
      ...init?.headers,
    },
  });
  const body = (await response.json()) as T & { error?: { message: string } };
  if (response.status === 401) throw new AdminAuthenticationRequired("Admin sign-in required.");
  if (!response.ok) throw new Error(body.error?.message ?? `Request failed (${response.status}).`);
  return body;
}

function VisualReviewCard({ visual, onPatch }: { visual: VisualAsset; onPatch: (visual: VisualAsset, patch: Partial<VisualAsset>) => void }) {
  const [imageStatus, setImageStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const bundledSource = visual.provider === "SIGNAL" && (visual.thumbnailUrl ?? visual.imageUrl).startsWith("/fallback/")
    ? (visual.thumbnailUrl ?? visual.imageUrl)
    : null;
  const canApprove = imageStatus === "ready" || visual.safeForDisplay;
  const statusLabel = imageStatus === "ready" ? "Image verified" : imageStatus === "unavailable" ? "Source unavailable" : "Checking source";

  return (
    <article data-visual-status={imageStatus}>
      <div className="visual-review-media">
        {/* Provider images are streamed through the authenticated, allowlisted admin proxy. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageStatus === "unavailable" ? "/fallback/admin-visual-unavailable.svg" : bundledSource ?? `/api/admin/visuals/${visual.id}/image`}
          alt={`${visual.title}${visual.creator ? ` by ${visual.creator}` : ""}`}
          loading="lazy"
          decoding="async"
          onLoad={() => imageStatus !== "unavailable" && setImageStatus("ready")}
          onError={() => setImageStatus("unavailable")}
        />
        <span className="visual-source-status" aria-live="polite" data-status={imageStatus}>
          {imageStatus === "loading" ? <LoaderCircle size={13} className="spin" aria-hidden="true" /> : null}
          {imageStatus === "unavailable" ? <ImageOff size={13} aria-hidden="true" /> : null}
          {statusLabel}
        </span>
      </div>
      <div className="visual-review-details">
        <span className="eyebrow">{visual.provider} · {visual.rightsStatus.replaceAll("_", " ")}</span>
        <h3>{visual.title}</h3>
        <p>{visual.creator ?? "Unknown creator"}</p>
        <label title={canApprove ? undefined : "Approval unlocks after the image source is verified."}>
          <input
            type="checkbox"
            checked={visual.safeForDisplay}
            disabled={!canApprove}
            onChange={(event) => onPatch(visual, { safeForDisplay: event.target.checked })}
          /> Cleared for display
        </label>
        <a href={visual.sourceUrl} target="_blank" rel="noreferrer">Inspect source</a>
      </div>
    </article>
  );
}

function NewsFeedRow({ feed, busy, onSave }: { feed: NewsFeedSummary; busy: boolean; onSave: (feed: NewsFeedSummary, patch: Partial<Pick<NewsFeedSummary, "publisher" | "url" | "quality" | "active">>) => void }) {
  const [draft, setDraft] = useState({ publisher: feed.publisher, url: feed.url, quality: String(feed.quality) });
  const health = feed.lastError ? "Error" : feed.lastSuccessAt ? "Healthy" : "Pending";

  return (
    <tr>
      <td><input aria-label={`Publisher for ${feed.publisher}`} value={draft.publisher} onChange={(event) => setDraft((value) => ({ ...value, publisher: event.target.value }))} /></td>
      <td><input aria-label={`Feed URL for ${feed.publisher}`} type="url" value={draft.url} onChange={(event) => setDraft((value) => ({ ...value, url: event.target.value }))} /></td>
      <td><input aria-label={`Quality for ${feed.publisher}`} type="number" min="0" max="1" step="0.01" value={draft.quality} onChange={(event) => setDraft((value) => ({ ...value, quality: event.target.value }))} /></td>
      <td><span className="feed-health" data-health={health.toLowerCase()} title={feed.lastError ?? undefined}>{health}</span><small>{feed.lastAttemptAt ? dateTimeFormat.format(new Date(feed.lastAttemptAt)) : "Not queried"} · {feed.lastImportedCount} entries</small></td>
      <td><small>{feed.lastSuccessAt ? dateTimeFormat.format(new Date(feed.lastSuccessAt)) : "Never"}</small></td>
      <td><label className="toggle-only"><input type="checkbox" checked={feed.active} disabled={busy} onChange={(event) => onSave(feed, { active: event.target.checked })} /><span className="sr-only">Active {feed.publisher}</span></label></td>
      <td><button type="button" disabled={busy} onClick={() => onSave(feed, { publisher: draft.publisher, url: draft.url, quality: Number(draft.quality) })}>Save</button></td>
    </tr>
  );
}

export function AdminConsole() {
  const router = useRouter();
  const [section, setSection] = useState<Section>("overview");
  const [dashboard, setDashboard] = useState<Dashboard>();
  const [tracks, setTracks] = useState<Track[]>([]);
  const [schedule, setSchedule] = useState<ScheduleRow[]>([]);
  const [visuals, setVisuals] = useState<VisualAsset[]>([]);
  const [editorial, setEditorial] = useState<AdminEditorialItem[]>([]);
  const [newsFeeds, setNewsFeeds] = useState<NewsFeedSummary[]>([]);
  const [settingsDraft, setSettingsDraft] = useState<StationSettings>();
  const [search, setSearch] = useState("");
  const [jamendoIds, setJamendoIds] = useState("");
  const [newFeed, setNewFeed] = useState({ publisher: "", url: "", quality: "0.80" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<string>();

  function selectSection(value: Section) {
    setSection(value);
    const url = new URL(window.location.href);
    url.searchParams.set("section", value);
    window.history.replaceState(null, "", url);
  }

  const load = useCallback(async () => {
    setBusy(true);
    setError(undefined);
    try {
      const [dash, trackData, scheduleData, visualData, editorialData, feedData] = await Promise.all([
        adminRequest<{ dashboard: Dashboard }>("/api/admin/dashboard"),
        adminRequest<{ tracks: Track[] }>("/api/admin/tracks"),
        adminRequest<{ schedule: ScheduleRow[] }>("/api/admin/schedule"),
        adminRequest<{ visuals: VisualAsset[] }>("/api/admin/visuals"),
        adminRequest<{ editorial: AdminEditorialItem[] }>("/api/admin/editorial"),
        adminRequest<{ feeds: NewsFeedSummary[] }>("/api/admin/news-feeds"),
      ]);
      setDashboard(dash.dashboard);
      setSettingsDraft(dash.dashboard.settings);
      setTracks(trackData.tracks);
      setSchedule(scheduleData.schedule);
      setVisuals(visualData.visuals);
      setEditorial(editorialData.editorial);
      setNewsFeeds(feedData.feeds);
    } catch (reason) {
      if (reason instanceof AdminAuthenticationRequired) {
        router.replace("/admin/login");
        return;
      }
      setError(reason instanceof Error ? reason.message : "Could not load the console.");
    } finally {
      setBusy(false);
    }
  }, [router]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const requested = new URLSearchParams(window.location.search).get("section") as Section | null;
      if (requested && sections.some((item) => item.value === requested)) setSection(requested);
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const filteredTracks = useMemo(() => {
    const term = search.trim().toLowerCase();
    return term ? tracks.filter((track) => `${track.title} ${track.artistName}`.toLowerCase().includes(term)) : tracks;
  }, [search, tracks]);

  async function mutate<T>(action: () => Promise<T>, success: string) {
    setBusy(true);
    setError(undefined);
    try {
      const result = await action();
      setNotice(success);
      setTimeout(() => setNotice(undefined), 3_000);
      return result;
    } catch (reason) {
      if (reason instanceof AdminAuthenticationRequired) {
        router.replace("/admin/login");
        return;
      }
      setError(reason instanceof Error ? reason.message : "Change failed.");
    } finally {
      setBusy(false);
    }
  }

  async function patchTrack(track: Track, patch: Partial<Track>) {
    const result = await mutate(
      () => adminRequest<{ track: Track }>(`/api/admin/tracks/${track.id}`, { method: "PATCH", body: JSON.stringify(patch) }),
      "Track updated.",
    );
    if (result) setTracks((rows) => rows.map((row) => (row.id === track.id ? result.track : row)));
  }

  async function importJamendo() {
    const providerIds = jamendoIds.split(/[\s,]+/).map((value) => value.trim()).filter(Boolean);
    if (!providerIds.length) {
      setError("Paste at least one numeric Jamendo track ID.");
      return;
    }
    const result = await mutate(
      () => adminRequest<{ result: { imported: number } }>("/api/admin/tracks", { method: "POST", body: JSON.stringify({ providerIds, activate: false }) }),
      "Jamendo metadata imported for rights review.",
    );
    if (result) {
      setJamendoIds("");
      await load();
    }
  }

  async function discoverJamendo() {
    const result = await mutate(
      () => adminRequest<{ result: { imported: number; discovered: number } }>("/api/admin/tracks/discover", {
        method: "POST",
        body: JSON.stringify({ limit: 48 }),
      }),
      "Jamendo featured mix imported for rights review.",
    );
    if (result) await load();
  }

  async function runOperation(name: string) {
    const result = await mutate(
      () => adminRequest<{ job: { status: string } }>(`/api/admin/jobs/${name}/run`, { method: "POST" }),
      `${name} finished.`,
    );
    if (result) await load();
  }

  async function patchVisual(visual: VisualAsset, patch: Partial<VisualAsset>) {
    const result = await mutate(
      () => adminRequest<{ visual: VisualAsset }>(`/api/admin/visuals/${visual.id}`, { method: "PATCH", body: JSON.stringify(patch) }),
      "Visual review saved.",
    );
    if (result) setVisuals((rows) => rows.map((row) => (row.id === visual.id ? result.visual : row)));
  }

  async function editorialAction(item: AdminEditorialItem, action: string) {
    if (action === "reject" && !window.confirm(`Reject “${item.title}”?`)) return;
    const result = await mutate(
      () => adminRequest<{ editorial: AdminEditorialItem }>(`/api/admin/editorial/${item.id}/action`, { method: "POST", body: JSON.stringify({ action }) }),
      `Editorial ${action} complete.`,
    );
    if (result) await load();
  }

  async function createNewsFeed(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await mutate(
      () => adminRequest<{ feed: NewsFeedSummary }>("/api/admin/news-feeds", {
        method: "POST",
        body: JSON.stringify({ publisher: newFeed.publisher, url: newFeed.url, quality: Number(newFeed.quality), active: true }),
      }),
      "News source added.",
    );
    if (result) {
      setNewFeed({ publisher: "", url: "", quality: "0.80" });
      setNewsFeeds((rows) => [...rows, result.feed].toSorted((left, right) => left.publisher.localeCompare(right.publisher)));
    }
  }

  async function saveNewsFeed(feed: NewsFeedSummary, patch: Partial<Pick<NewsFeedSummary, "publisher" | "url" | "quality" | "active">>) {
    const result = await mutate(
      () => adminRequest<{ feed: NewsFeedSummary }>(`/api/admin/news-feeds/${feed.id}`, { method: "PATCH", body: JSON.stringify(patch) }),
      "News source updated.",
    );
    if (result) setNewsFeeds((rows) => rows.map((row) => row.id === feed.id ? result.feed : row));
  }

  function moveSchedule(index: number, direction: -1 | 1) {
    const next = [...schedule];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    setSchedule(next);
  }

  async function saveSchedule() {
    const result = await mutate(
      () => adminRequest<{ schedule: ScheduleRow[] | { count: number } }>("/api/admin/schedule", { method: "PUT", body: JSON.stringify({ trackIds: schedule.map((row) => row.track.id) }) }),
      "Schedule published with a new revision.",
    );
    if (result) await load();
  }

  async function setFlag(key: "news" | "culture" | "analytics", enabled: boolean) {
    const result = await mutate(
      () => adminRequest<{ flag: { key: string; enabled: boolean } }>("/api/admin/feature-flags", { method: "PATCH", body: JSON.stringify({ key, enabled }) }),
      `${key} ${enabled ? "enabled" : "disabled"}.`,
    );
    if (result) setDashboard((value) => value ? { ...value, flags: { ...value.flags, [key]: enabled } } : value);
  }

  async function setNewsMode(newsMode: NewsMode) {
    const result = await mutate(
      () => adminRequest<{ settings: StationSettings }>("/api/admin/station-settings", {
        method: "PATCH",
        body: JSON.stringify({ newsMode }),
      }),
      `News cadence set to ${newsMode.toLowerCase()}.`,
    );
    if (result) {
      setDashboard((value) => value ? { ...value, settings: result.settings } : value);
      setSettingsDraft(result.settings);
    }
  }

  async function setNewsAutomationEnabled(newsAutomationEnabled: boolean) {
    const result = await mutate(
      () => adminRequest<{ settings: StationSettings }>("/api/admin/station-settings", {
        method: "PATCH",
        body: JSON.stringify({ newsAutomationEnabled }),
      }),
      `Automatic news ${newsAutomationEnabled ? "enabled" : "paused"}.`,
    );
    if (result) {
      setDashboard((value) => value ? { ...value, settings: result.settings } : value);
      setSettingsDraft(result.settings);
    }
  }

  async function setOperationsPaused(operationsPaused: boolean) {
    if (operationsPaused && !window.confirm("Engage Full stop? New jobs, provider imports, OpenAI writing and speech generation will stop. A job already in progress may finish.")) return;
    const result = await mutate(
      () => adminRequest<{ settings: StationSettings }>("/api/admin/station-settings", {
        method: "PATCH",
        body: JSON.stringify({ operationsPaused }),
      }),
      operationsPaused ? "Full stop engaged. New operations are blocked." : "Operations resumed.",
    );
    if (result) {
      setDashboard((value) => value ? { ...value, settings: result.settings } : value);
      setSettingsDraft(result.settings);
    }
  }

  async function saveVoiceSettings() {
    if (!settingsDraft) return;
    const result = await mutate(
      () => adminRequest<{ settings: StationSettings }>("/api/admin/station-settings", {
        method: "PATCH",
        body: JSON.stringify({
          editorialProfile: settingsDraft.editorialProfile,
          editorialModel: settingsDraft.editorialModel,
          newsWriterPrompt: settingsDraft.newsWriterPrompt,
          newsVerifierPrompt: settingsDraft.newsVerifierPrompt,
          ttsModel: settingsDraft.ttsModel,
          ttsVoice: settingsDraft.ttsVoice,
          ttsFallbackModel: settingsDraft.ttsFallbackModel,
          ttsFallbackVoice: settingsDraft.ttsFallbackVoice,
          ttsInstructions: settingsDraft.ttsInstructions,
        }),
      }),
      "Voice and editorial style saved.",
    );
    if (result) {
      setSettingsDraft(result.settings);
      setDashboard((value) => value ? { ...value, settings: result.settings } : value);
    }
  }

  async function signOut() {
    await adminRequest("/api/admin/auth/logout", { method: "POST" });
    router.replace("/admin/login");
    router.refresh();
  }

  return (
    <main className="admin-shell">
      <aside className="admin-sidebar">
        <Link className="admin-wordmark" href="/">SIGNAL</Link>
        <span className="admin-kicker">Owner console</span>
        <nav aria-label="Admin sections">
          {sections.map((item) => (
            <button key={item.value} data-active={section === item.value} onClick={() => selectSection(item.value)}>{item.label}</button>
          ))}
        </nav>
        <button className="admin-signout" onClick={() => void signOut()}><LogOut size={15} aria-hidden="true" /> Sign out</button>
      </aside>

      <section className="admin-workspace" aria-busy={busy}>
        <header className="admin-topbar">
          <div><span className="eyebrow">SIGNAL / {section}</span><h1>{sections.find((item) => item.value === section)?.label}</h1></div>
          <button className="icon-button" onClick={() => void load()} aria-label="Refresh console" disabled={busy}><RefreshCw size={18} className={busy ? "spin" : ""} aria-hidden="true" /></button>
        </header>
        {notice ? <div className="admin-notice" role="status" aria-live="polite"><Check size={16} aria-hidden="true" /> {notice}</div> : null}
        {error ? <div className="admin-error" role="alert"><CircleAlert size={16} aria-hidden="true" /> {error}<button onClick={() => setError(undefined)} aria-label="Dismiss"><X size={15} aria-hidden="true" /></button></div> : null}
        {dashboard ? (
          <section className="admin-full-stop" data-paused={String(dashboard.settings.operationsPaused)} aria-labelledby="full-stop-title">
            <div>
              <span className="eyebrow">Master operations</span>
              <div className="admin-full-stop-state"><i aria-hidden="true" /><h2 id="full-stop-title">{dashboard.settings.operationsPaused ? "Full stop engaged" : "Automation running"}</h2></div>
              <p id="full-stop-description">{dashboard.settings.operationsPaused
                ? "No new scheduled job, provider import, OpenAI script or speech generation can start. The site stays reachable; already planned audio winds down normally."
                : "Scheduled jobs and manual provider actions are allowed. Full stop preserves every setting while blocking new external work."}</p>
            </div>
            <button
              type="button"
              aria-pressed={dashboard.settings.operationsPaused}
              aria-describedby="full-stop-description"
              aria-label={dashboard.settings.operationsPaused ? "Resume operations" : "Engage Full stop"}
              disabled={busy}
              onClick={() => void setOperationsPaused(!dashboard.settings.operationsPaused)}
            >
              <Power size={22} aria-hidden="true" />
              <span><strong>{dashboard.settings.operationsPaused ? "RESUME" : "FULL STOP"}</strong><small>{dashboard.settings.operationsPaused ? "Allow new work" : "Block new work"}</small></span>
            </button>
          </section>
        ) : null}

        {section === "overview" ? (
          <div className="admin-section-stack">
            <div className="admin-stat-grid">
              {Object.entries(dashboard?.counts ?? {}).map(([key, value]) => <article key={key}><span>{key.replace(/([A-Z])/g, " $1")}</span><strong>{value}</strong></article>)}
            </div>
            <section className="admin-panel"><div className="panel-heading"><div><span className="eyebrow">Transmission controls</span><h2>Feature flags</h2></div><span className="status-pill">{dashboard?.mode ?? "…"}</span></div>
              <div className="flag-list">
                {(["news", "culture", "analytics"] as const).map((key) => <label key={key}><span><strong>{key}</strong><small>Changes apply at the next safe boundary.</small></span><input type="checkbox" checked={dashboard?.flags[key] ?? false} onChange={(event) => void setFlag(key, event.target.checked)} /></label>)}
                <label><span><strong>Automatic news</strong><small>Safe new items go from verified script to speech and publication without review.</small></span><input type="checkbox" checked={dashboard?.settings.newsAutomationEnabled ?? false} disabled={busy} onChange={(event) => void setNewsAutomationEnabled(event.target.checked)} /></label>
              </div>
              <div className="admin-news-mode">
                <span><strong>News cadence</strong><small>One global setting. It applies when the shared future schedule is rebuilt; the item on air is never interrupted.</small></span>
                <div role="group" aria-label="Default news frequency">
                  {(["LESS", "BALANCED", "MORE"] as const).map((mode) => (
                    <button
                      key={mode}
                      aria-pressed={dashboard?.settings.newsMode === mode}
                      onClick={() => void setNewsMode(mode)}
                      disabled={busy}
                    >
                      {mode.charAt(0) + mode.slice(1).toLowerCase()}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </div>
        ) : null}

        {section === "music" ? (
          <section className="admin-panel">
            <div className="panel-heading"><div><span className="eyebrow">Licensed catalog</span><h2>{tracks.length} tracks</h2></div><label className="admin-search"><Search size={15} aria-hidden="true" /><span className="sr-only">Search music</span><input name="catalog-search" autoComplete="off" spellCheck={false} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Artist or title…" /></label></div>
            <div className="catalog-import"><label htmlFor="jamendo-ids"><span className="eyebrow">Import from Jamendo</span><input id="jamendo-ids" name="jamendo-ids" autoComplete="off" spellCheck={false} inputMode="numeric" value={jamendoIds} onChange={(event) => setJamendoIds(event.target.value)} placeholder="Example: 12345, 67890…" /></label><div className="catalog-import-actions"><button className="admin-primary" onClick={() => void discoverJamendo()} disabled={busy || dashboard?.settings.operationsPaused}>{busy ? "Working…" : "Find featured mix"}</button><button onClick={() => void importJamendo()} disabled={busy || dashboard?.settings.operationsPaused}>Import IDs</button></div><p>Featured mix uses Jamendo’s curated catalog across eight genres. Every track stays off air until you verify attribution, license, and fit.</p></div>
            <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Track</th><th>License</th><th>Rating</th><th>On air</th></tr></thead><tbody>
              {filteredTracks.map((track) => <tr key={track.id}><td><strong>{track.title}</strong><small>{track.artistName} · {Math.round(track.durationSec / 60)} min</small></td><td><a href={track.licenseUrl} target="_blank" rel="noreferrer">{track.licenseCode ?? "View"}</a></td><td><select aria-label={`Rating for ${track.title}`} value={track.curatorRating} onChange={(event) => void patchTrack(track, { curatorRating: Number(event.target.value) })}>{[1, .9, .8, .7, .6, .5, .4].map((rating) => <option key={rating} value={rating}>{rating.toFixed(1)}</option>)}</select></td><td><label className="toggle-only"><input type="checkbox" checked={track.active} onChange={(event) => void patchTrack(track, { active: event.target.checked })} /><span className="sr-only">Active {track.title}</span></label></td></tr>)}
            </tbody></table></div>
          </section>
        ) : null}

        {section === "schedule" ? (
          <section className="admin-panel"><div className="panel-heading"><div><span className="eyebrow">Next transmission</span><h2>Manual order</h2></div><button className="admin-primary" onClick={() => void saveSchedule()} disabled={busy}>Publish order</button></div><p className="panel-copy">Move tracks without interrupting the item currently on air. Publishing creates one atomic schedule revision.</p>
            <ol className="schedule-list">{schedule.map((row, index) => <li key={row.id}><span className="schedule-index">{String(index + 1).padStart(2, "0")}</span><span><strong>{row.track.title}</strong><small>{row.track.artistName}</small></span><time>{timeFormat.format(new Date(row.startsAt))}</time><div><button onClick={() => moveSchedule(index, -1)} disabled={index === 0} aria-label={`Move ${row.track.title} up`}><ArrowUp size={15} aria-hidden="true" /></button><button onClick={() => moveSchedule(index, 1)} disabled={index === schedule.length - 1} aria-label={`Move ${row.track.title} down`}><ArrowDown size={15} aria-hidden="true" /></button></div></li>)}</ol>
          </section>
        ) : null}

        {section === "visuals" ? (
          <section className="admin-panel"><div className="panel-heading"><div><span className="eyebrow">Rights review</span><h2>{visuals.length} visual assets</h2></div></div><div className="visual-review-grid">{visuals.map((visual) => <VisualReviewCard key={visual.id} visual={visual} onPatch={(item, patch) => void patchVisual(item, patch)} />)}</div></section>
        ) : null}

        {section === "editorial" ? (
          <section className="admin-panel">
            <div className="panel-heading"><div><span className="eyebrow">Review queue</span><h2>{editorial.length} items</h2></div></div>
            <div className="editorial-review-list">{editorial.map((item) => (
              <article key={item.id}>
                <header><span className="eyebrow">{item.franchise?.replaceAll("_", " ") ?? item.kind}</span><span className="status-pill">{item.status}</span></header>
                <h3>{item.title}</h3>
                <p>{item.radioScript}</p>
                {item.automationDecision.profileReason ? <p className="editorial-decision" data-fit={String(item.automationDecision.profileFit)}><strong>Profile decision:</strong> {item.automationDecision.profileReason}</p> : null}
                <details className="editorial-sources">
                  <summary>{item.sources.length} linked {item.sources.length === 1 ? "source" : "sources"}</summary>
                  {item.sources.length > 0 ? <ul>{item.sources.map((source) => <li key={source.id}><span><strong>{source.publisher}</strong><small>{source.title}</small></span><time>{source.publishedAt ? dateTimeFormat.format(new Date(source.publishedAt)) : "Date unavailable"}</time><a href={source.url} target="_blank" rel="noreferrer">Open source</a></li>)}</ul> : <p>No source documents linked.</p>}
                </details>
                <footer><span>Confidence {Math.round(item.confidence * 100)}%</span><div><button onClick={() => void editorialAction(item, "reject")} disabled={item.status === "REJECTED" || item.status === "EXPIRED"}>Reject</button><button onClick={() => void editorialAction(item, "approve")} disabled={!(["REVIEW", "TTS_FAILED"] as string[]).includes(item.status)}>Approve</button><button onClick={() => void editorialAction(item, "generate_tts")} disabled={item.status !== "APPROVED" || Boolean(item.audioUrl) || dashboard?.settings.operationsPaused}>Generate speech</button><button className="admin-primary" onClick={() => void editorialAction(item, "publish")} disabled={item.status !== "APPROVED" || !item.audioUrl}><Play size={13} aria-hidden="true" /> Publish</button></div></footer>
              </article>
            ))}</div>
          </section>
        ) : null}

        {section === "sources" ? (
          <section className="admin-panel news-sources-panel">
            <div className="panel-heading"><div><span className="eyebrow">RSS / Atom registry</span><h2>{newsFeeds.filter((feed) => feed.active).length} active sources</h2></div><span className="status-pill">{newsFeeds.length} total</span></div>
            <p className="panel-copy">Database registry controls ingestion. The scheduler checks feeds every 10 minutes, builds scripts every 15 minutes, and generates speech or publishes every 10 minutes. Health shows the latest feed result; disabling a source preserves its documents and audit history.</p>
            <form className="news-feed-create" onSubmit={(event) => void createNewsFeed(event)}>
              <label>Publisher<input required minLength={2} maxLength={120} value={newFeed.publisher} onChange={(event) => setNewFeed((value) => ({ ...value, publisher: event.target.value }))} placeholder="Publisher name" /></label>
              <label>HTTPS RSS / Atom URL<input required type="url" value={newFeed.url} onChange={(event) => setNewFeed((value) => ({ ...value, url: event.target.value }))} placeholder="https://publisher.example/feed.xml" /></label>
              <label>Quality<input required type="number" min="0" max="1" step="0.01" value={newFeed.quality} onChange={(event) => setNewFeed((value) => ({ ...value, quality: event.target.value }))} /></label>
              <button className="admin-primary" type="submit" disabled={busy}>Add source</button>
            </form>
            <div className="admin-table-wrap"><table className="admin-table news-feed-table"><thead><tr><th>Publisher</th><th>Feed URL</th><th>Quality</th><th>Health</th><th>Last success</th><th>Active</th><th>Action</th></tr></thead><tbody>
              {newsFeeds.map((feed) => <NewsFeedRow key={`${feed.id}:${feed.updatedAt}`} feed={feed} busy={busy} onSave={(item, patch) => void saveNewsFeed(item, patch)} />)}
            </tbody></table></div>
          </section>
        ) : null}

        {section === "voice" && settingsDraft ? (
          <section className="admin-panel voice-settings-panel">
            <div className="panel-heading">
              <div><span className="eyebrow">OpenAI editorial desk</span><h2>Voice, prompt & style</h2></div>
              <button className="admin-primary" onClick={() => void saveVoiceSettings()} disabled={busy}>Save settings</button>
            </div>
            <p className="panel-copy">Controls apply to newly written and newly generated audio. Existing reviewed scripts and cached speech remain unchanged.</p>
            <div className="voice-settings-grid">
              <fieldset className="editorial-profile-settings">
                <legend>Editorial profile</legend>
                <label>Audience, priorities and exclusions<textarea rows={8} value={settingsDraft.editorialProfile} onChange={(event) => setSettingsDraft((value) => value ? { ...value, editorialProfile: event.target.value } : value)} /></label>
                <small>Primary editorial contract for new candidates. Factual, sourcing, confidence and sensitivity gates remain fixed in code.</small>
              </fieldset>
              <fieldset>
                <legend>Advanced prompts</legend>
                <label>Editorial model<select value={settingsDraft.editorialModel} onChange={(event) => setSettingsDraft((value) => value ? { ...value, editorialModel: event.target.value } : value)}>{editorialModels.map((model) => <option key={model} value={model}>{model}</option>)}</select></label>
                <label>News writer prompt<textarea rows={8} value={settingsDraft.newsWriterPrompt} onChange={(event) => setSettingsDraft((value) => value ? { ...value, newsWriterPrompt: event.target.value } : value)} /></label>
                <label>Verification prompt<textarea rows={8} value={settingsDraft.newsVerifierPrompt} onChange={(event) => setSettingsDraft((value) => value ? { ...value, newsVerifierPrompt: event.target.value } : value)} /></label>
                <small>Prompt revision {settingsDraft.editorialPromptVersion}. SIGNAL still enforces structured output, claim sources and confidence gates in code.</small>
              </fieldset>
              <fieldset>
                <legend>Spoken delivery</legend>
                <div className="voice-settings-pair">
                  <label>Primary model<select value={settingsDraft.ttsModel} onChange={(event) => setSettingsDraft((value) => value ? { ...value, ttsModel: event.target.value } : value)}><option value="gpt-audio-1.5">gpt-audio-1.5</option></select></label>
                  <label>Primary voice<select value={settingsDraft.ttsVoice} onChange={(event) => setSettingsDraft((value) => value ? { ...value, ttsVoice: event.target.value } : value)}>{primaryVoices.map((voice) => <option key={voice} value={voice}>{voice}</option>)}</select></label>
                </div>
                <div className="voice-settings-pair">
                  <label>Fallback model<select value={settingsDraft.ttsFallbackModel} onChange={(event) => setSettingsDraft((value) => value ? { ...value, ttsFallbackModel: event.target.value } : value)}><option value="tts-1-hd">tts-1-hd</option><option value="tts-1">tts-1</option></select></label>
                  <label>Fallback voice<select value={settingsDraft.ttsFallbackVoice} onChange={(event) => setSettingsDraft((value) => value ? { ...value, ttsFallbackVoice: event.target.value } : value)}>{fallbackVoices.map((voice) => <option key={voice} value={voice}>{voice}</option>)}</select></label>
                </div>
                <label>Delivery instructions<textarea rows={10} value={settingsDraft.ttsInstructions} onChange={(event) => setSettingsDraft((value) => value ? { ...value, ttsInstructions: event.target.value } : value)} /></label>
                <small>Voice revision {settingsDraft.ttsInstructionsVersion}. Verbatim reading is enforced separately and cannot be disabled from Admin.</small>
              </fieldset>
            </div>
          </section>
        ) : null}

        {section === "operations" ? (
          <div className="admin-section-stack"><section className="admin-panel"><div className="panel-heading"><div><span className="eyebrow">Background work</span><h2>Jobs</h2></div></div><div className="operation-actions">{["refresh-schedule", "ingest-news", "build-news", "generate-tts", "ingest-visuals", "cleanup"].map((name) => <button key={name} onClick={() => void runOperation(name)} disabled={busy || dashboard?.settings.operationsPaused}>{name}</button>)}</div>{dashboard?.jobs.length ? <div className="job-list">{dashboard.jobs.map((job) => <div key={job.id}><span className="status-dot" data-status={job.status} /><strong>{job.jobName}</strong><span>{job.status}</span><time>{dateTimeFormat.format(new Date(job.startedAt))}</time></div>)}</div> : <p className="empty-copy">No durable job runs yet. Demo mode keeps all external providers offline.</p>}</section><section className="admin-panel"><div className="panel-heading"><div><span className="eyebrow">Accountability</span><h2>Audit trail</h2></div></div><div className="job-list">{dashboard?.audit.map((entry) => <div key={entry.id}><span className="status-dot" data-status="SUCCEEDED" /><strong>{entry.action}</strong><span>{entry.entityType}</span><time>{dateTimeFormat.format(new Date(entry.occurredAt))}</time></div>)}</div></section></div>
        ) : null}
      </section>
    </main>
  );
}
