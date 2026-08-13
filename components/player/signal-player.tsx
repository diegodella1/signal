"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, Volume1, Volume2 } from "lucide-react";
import type {
  BoundaryDecision,
  EditorialCandidate,
  LiveHudData,
  StationState,
  Track,
  VisualAsset,
} from "@/lib/domain/types";
import { trackEvent } from "@/lib/analytics/client";
import { LiveDataHud } from "@/components/player/live-data-hud";

type Phase = "idle" | "loading" | "music" | "editorial" | "paused" | "recovering";

type ApiEnvelope<T> = T & { requestId: string; error?: { code: string; message: string; retryable: boolean } };

const visualCrossfadeMs = 1_300;

async function jsonRequest<T>(url: string, init?: RequestInit): Promise<ApiEnvelope<T>> {
  const response = await fetch(url, init);
  const body = (await response.json()) as ApiEnvelope<T>;
  if (!response.ok) throw new Error(body.error?.code ?? `HTTP_${response.status}`);
  return body;
}

export function SignalPlayer({ initialState, initialLiveData }: { initialState: StationState; initialLiveData: LiveHudData }) {
  const playerRef = useRef<HTMLElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const visualTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visualLoadRevision = useRef(0);
  const visualRef = useRef<VisualAsset | undefined>(initialState.visuals[0]);
  const upcomingVisualPreload = useRef<HTMLImageElement | null>(null);
  const retryCount = useRef(0);
  const sessionIdRef = useRef<string | undefined>(undefined);
  const currentObjectId = useRef(initialState.currentTrack.id);
  const queueRevision = useRef(initialState.scheduleRevision);
  const [station, setStation] = useState(initialState);
  const [track, setTrack] = useState(initialState.currentTrack);
  const [visual, setVisual] = useState<VisualAsset | undefined>(initialState.visuals[0]);
  const [outgoingVisual, setOutgoingVisual] = useState<VisualAsset>();
  const [editorial, setEditorial] = useState<EditorialCandidate | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.72);
  const [sessionId, setSessionId] = useState<string>();
  const [captions, setCaptions] = useState(false);
  const [notice, setNotice] = useState<string>();
  useEffect(() => {
    trackEvent("landing_view");
  }, []);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  const transitionVisual = useCallback((next?: VisualAsset | null) => {
    if (!next || next.id === visualRef.current?.id) return;
    const revision = ++visualLoadRevision.current;
    let committed = false;
    const commit = () => {
      if (committed || revision !== visualLoadRevision.current) return;
      committed = true;
      const previous = visualRef.current;
      visualRef.current = next;
      if (visualTimer.current) clearTimeout(visualTimer.current);
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (previous && !reduceMotion) {
        setOutgoingVisual(previous);
        visualTimer.current = setTimeout(() => {
          setOutgoingVisual((current) => (current?.id === previous.id ? undefined : current));
          visualTimer.current = null;
        }, visualCrossfadeMs);
      } else {
        setOutgoingVisual(undefined);
      }
      setVisual(next);
    };

    const preload = new window.Image();
    preload.decoding = "async";
    preload.onload = commit;
    preload.onerror = commit;
    preload.src = next.imageUrl;
    if (preload.complete) commit();
  }, []);

  useEffect(() => () => {
    visualLoadRevision.current += 1;
    if (visualTimer.current) clearTimeout(visualTimer.current);
    upcomingVisualPreload.current = null;
  }, []);

  useEffect(() => {
    if (!visual || station.visuals.length < 2) return;
    const index = station.visuals.findIndex((item) => item.id === visual.id);
    const next = station.visuals[(index + 1) % station.visuals.length];
    if (!next || next.id === visual.id) return;
    const preload = new window.Image();
    preload.decoding = "async";
    preload.fetchPriority = "low";
    preload.src = next.imageUrl;
    upcomingVisualPreload.current = preload;
    void preload.decode().catch(() => undefined);
    return () => {
      if (upcomingVisualPreload.current === preload) upcomingVisualPreload.current = null;
    };
  }, [station.visuals, visual]);

  useEffect(() => {
    if (!visual || editorial) return;
    const timer = setInterval(() => {
      const audio = audioRef.current;
      if (audio && Number.isFinite(audio.duration) && audio.duration - audio.currentTime < 12) return;
      const visuals = station.visuals;
      if (visuals.length > 1) {
        const index = visuals.findIndex((item) => item.id === visual.id);
        transitionVisual(visuals[(index + 1) % visuals.length]);
      }
    }, 35_000);
    return () => clearInterval(timer);
  }, [editorial, station.visuals, transitionVisual, visual]);

  useEffect(() => {
    playerRef.current?.setAttribute("data-hydrated", "true");
  }, []);

  const playSource = useCallback(
    async (source: { track?: Track; editorial?: EditorialCandidate }, offsetSec = 0) => {
      const audio = audioRef.current;
      if (!audio) return;
      retryCount.current = 0;
      if (source.track) {
        setTrack(source.track);
        setEditorial(null);
        currentObjectId.current = source.track.id;
        audio.src = source.track.streamUrl;
        setPhase("music");
        if (navigator.mediaSession) {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: source.track.title,
            artist: source.track.artistName,
            album: "SIGNAL",
          });
        }
      } else if (source.editorial?.audioUrl) {
        setEditorial(source.editorial);
        transitionVisual(source.editorial.visual);
        currentObjectId.current = source.editorial.id;
        audio.src = source.editorial.audioUrl;
        setPhase("editorial");
      } else return;
      audio.load();
      if (offsetSec > 0) {
        audio.addEventListener(
          "loadedmetadata",
          () => {
            if (Number.isFinite(audio.duration) && offsetSec < audio.duration - 1) audio.currentTime = offsetSec;
          },
          { once: true },
        );
      }
      try {
        await audio.play();
        setPlaying(true);
      } catch (error) {
        // A newer source can supersede a pending play request at a boundary.
        if (error instanceof DOMException && error.name === "AbortError") return;
        throw error;
      }
    },
    [transitionVisual],
  );

  const start = useCallback(async () => {
    setPhase("loading");
    setNotice(undefined);
    try {
      const [freshStation, session] = await Promise.all([
        jsonRequest<StationState>("/api/station/state", { cache: "no-store" }),
        jsonRequest<{ sessionId: string; queueRevision: number }>("/api/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        }),
      ]);
      const nextState: StationState = freshStation;
      setStation(nextState);
      sessionIdRef.current = session.sessionId;
      setSessionId(session.sessionId);
      sessionStorage.setItem("signal.sessionId", session.sessionId);
      queueRevision.current = session.queueRevision;
      transitionVisual(nextState.visuals[0]);
      await playSource({ track: nextState.currentTrack }, nextState.offsetSec);
      trackEvent("play_start", { sessionId: session.sessionId });
      trackEvent("track_start", { sessionId: session.sessionId, objectId: nextState.currentTrack.id });
    } catch {
      setStation(initialState);
      setNotice("Network quiet. Playing the bundled SIGNAL transmission.");
      try {
        const session = await jsonRequest<{ sessionId: string; queueRevision: number }>("/api/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
        sessionIdRef.current = session.sessionId;
        setSessionId(session.sessionId);
        queueRevision.current = session.queueRevision;
      } catch {
        // Audio fallback still works without editorial scheduling.
      }
      await playSource({ track: initialState.currentTrack });
    }
  }, [initialState, playSource, transitionVisual]);

  const togglePlayback = useCallback(
    async (force?: boolean) => {
      if (phase === "idle") return start();
      const audio = audioRef.current;
      if (!audio) return;
      const shouldPlay = force ?? audio.paused;
      if (shouldPlay) {
        try {
          await audio.play();
          setPlaying(true);
          setPhase(editorial ? "editorial" : "music");
        } catch {
          setPlaying(false);
          setPhase("paused");
          setNotice("Playback paused. Tap play to try again.");
        }
      } else {
        audio.pause();
        setPlaying(false);
        setPhase("paused");
      }
    },
    [editorial, phase, start],
  );

  useEffect(() => {
    if (!navigator.mediaSession) return;
    navigator.mediaSession.setActionHandler("play", () => void togglePlayback(true));
    navigator.mediaSession.setActionHandler("pause", () => void togglePlayback(false));
    return () => {
      navigator.mediaSession.setActionHandler("play", null);
      navigator.mediaSession.setActionHandler("pause", null);
    };
  }, [togglePlayback]);

  const applyDecision = useCallback(
    async (decision: BoundaryDecision) => {
      queueRevision.current = decision.queueRevision;
      if (decision.type === "music") {
        if (decision.visuals?.[0]) {
          transitionVisual(decision.visuals[0]);
          setStation((value) => ({ ...value, visuals: decision.visuals ?? value.visuals }));
        }
        await playSource({ track: decision.track });
        trackEvent("track_start", { sessionId, objectId: decision.track.id });
      } else {
        await playSource({ editorial: decision.item });
      }
    },
    [playSource, sessionId, transitionVisual],
  );

  const requestBoundary = useCallback(async () => {
    const activeSessionId = sessionIdRef.current;
    if (!activeSessionId) {
      await playSource({ track: station.nextTrack });
      return;
    }
    setPhase("loading");
    const finishedEditorial = Boolean(editorial);
    const event = {
      boundaryEventId: crypto.randomUUID(),
      kind: finishedEditorial ? "editorial_ended" : "track_ended",
      finishedObjectId: currentObjectId.current,
      finishedAt: new Date().toISOString(),
      queueRevision: queueRevision.current,
      finishedDurationSec: Math.round(audioRef.current?.duration || (finishedEditorial ? editorial?.durationSec ?? 30 : track.durationSec)),
    };
    try {
      const decision = await jsonRequest<BoundaryDecision>(`/api/sessions/${activeSessionId}/boundary`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(event),
      });
      if (finishedEditorial) trackEvent("editorial_heard", { sessionId: activeSessionId, objectId: editorial?.id });
      await applyDecision(decision);
    } catch (error) {
      setNotice("Schedule recovered. Music continues.");
      trackEvent("recovery", { sessionId: activeSessionId, metadata: { error: String(error) } });
      const state = await jsonRequest<StationState>("/api/station/state", { cache: "no-store" }).catch(() => station as ApiEnvelope<StationState>);
      setStation(state);
      await playSource({ track: state.nextTrack });
    }
  }, [applyDecision, editorial, playSource, station, track.durationSec]);

  const handleAudioError = useCallback(() => {
    if (phase === "loading" || phase === "idle" || phase === "paused") return;
    trackEvent("track_error", { sessionId, objectId: currentObjectId.current });
    if (retryCount.current < 1) {
      retryCount.current += 1;
      const audio = audioRef.current;
      setTimeout(() => {
        audio?.load();
        void audio?.play().catch(() => requestBoundary());
      }, 300 + Math.floor(Math.random() * 400));
      return;
    }
    setPhase("recovering");
    void requestBoundary();
  }, [phase, requestBoundary, sessionId]);

  const image = visual;
  const label = editorial?.franchise?.replaceAll("_", " ") ?? editorial?.kind;
  const playbackLabel = phase === "idle" ? "Standby" : phase === "loading" ? "Tuning" : phase === "recovering" ? "Recovering" : playing ? "On air" : "Paused";
  const tickerHeadlines = station.newsHeadlines.length > 0
    ? station.newsHeadlines
    : [{ id: "signal-newsroom", publisher: "SIGNAL NEWSROOM", title: "Verified world headlines temporarily unavailable", publishedAt: null }];

  return (
    <main ref={playerRef} className="signal-player">
      <div className="visual-stage" data-visual-count={station.visuals.length} aria-hidden="true">
        {outgoingVisual && outgoingVisual.id !== image?.id ? (
          <div key={`outgoing-${outgoingVisual.id}`} className="visual-layer" data-visual-stack="outgoing">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="visual-backdrop" src={outgoingVisual.imageUrl} alt="" width="1920" height="1080" onError={(event) => { event.currentTarget.src = "/fallback/field-01.svg"; }} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="visual-frame" data-visual-layer="outgoing" src={outgoingVisual.imageUrl} alt="" width="1920" height="1080" onError={(event) => { event.currentTarget.src = "/fallback/field-01.svg"; }} />
          </div>
        ) : null}
        {image ? (
          <div key={image.id} className="visual-layer" data-visual-stack={outgoingVisual ? "incoming" : "current"}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="visual-backdrop" src={image.imageUrl} alt="" width="1920" height="1080" fetchPriority="high" onError={(event) => { event.currentTarget.src = "/fallback/field-01.svg"; }} />
            {/* Provider metadata remains visible in the permanent HUD. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="visual-frame" data-visual-layer={outgoingVisual ? "incoming" : "current"} src={image.imageUrl} alt="" width="1920" height="1080" fetchPriority="high" onError={(event) => { event.currentTarget.src = "/fallback/field-01.svg"; }} />
          </div>
        ) : null}
      </div>
      <div className="visual-scrim" aria-hidden="true" />
      <div className="visual-grain" aria-hidden="true" />
      <audio
        ref={audioRef}
        preload="auto"
        onEnded={() => void requestBoundary()}
        onError={handleAudioError}
      />

      <h1 className="sr-only">SIGNAL</h1>

      <div className="station-chrome">
        <header className="station-brand" aria-label="SIGNAL">
          <span className="station-beacon" aria-hidden="true"><i /></span>
          <span className="wordmark">SIGNAL</span>
          <span className="station-rule" aria-hidden="true"><i /></span>
        </header>

        <div className="station-live" aria-label={`Station status: ${station.stationStatus}`}>
          <i aria-hidden="true" />
          <span>{station.stationStatus === "LIVE" ? "Live · Global feed" : station.stationStatus}</span>
        </div>

        <LiveDataHud initialData={initialLiveData} />

        {editorial ? (
          <section className="editorial-card" aria-live="polite">
            <div className="editorial-meta"><span className="eyebrow">{label}</span></div>
            <h2>{editorial.title}</h2>
            {captions ? <p className="caption-line">{editorial.radioScript}</p> : null}
            <button className="caption-toggle" onClick={() => setCaptions((value) => !value)}>
              Captions {captions ? "off" : "on"}
            </button>
          </section>
        ) : null}

        <div className="station-metadata">
          <section className="archive-label" aria-live="polite">
            <div className="archive-index">Now playing · SIG {String((track.providerId.match(/\d+/)?.[0] ?? "01")).padStart(3, "0")}</div>
            <div className="track-title">{track.title}</div>
            <div className="track-artist">Performed by · {track.artistName}</div>
            <div className="track-credit">{track.creditLine}</div>
          </section>
          {image ? (
            <section className="visual-caption" aria-label="Current image" aria-live="polite">
              <div className="visual-caption-label">On screen · {image.provider} · {image.rightsStatus.replaceAll("_", " ")}</div>
              <div className="visual-title">{image.title}</div>
              <div className="visual-creator">{image.creator ? `Created by · ${image.creator}` : "Creator unknown"}</div>
              <div className="visual-credit">{[image.dateLabel, image.medium, image.creditLine].filter(Boolean).join(" · ")}</div>
            </section>
          ) : null}
        </div>
      </div>

      <div className="broadcast-strip">
        <section className="transport" aria-label="Playback controls">
          <button
            className="icon-button"
            onClick={() => void togglePlayback()}
            aria-label={phase === "idle" ? "Play SIGNAL" : playing ? "Pause" : "Play"}
            disabled={phase === "loading" || phase === "recovering"}
          >
            {playing ? <Pause size={19} fill="currentColor" aria-hidden="true" /> : <Play size={19} fill="currentColor" aria-hidden="true" />}
          </button>
          <div className="transport-details">
            <div className="transport-state">
              <span>Broadcast</span>
              <strong>{playbackLabel}</strong>
            </div>
            {volume > 0.45 ? <Volume2 size={16} aria-hidden="true" /> : <Volume1 size={16} aria-hidden="true" />}
            <input
              className="volume"
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={volume}
              aria-label="Volume"
              onChange={(event) => {
                const nextVolume = Number(event.currentTarget.value);
                setVolume(nextVolume);
                if (audioRef.current) audioRef.current.volume = nextVolume;
              }}
            />
          </div>
        </section>

        <section className="signal-ticker" aria-label="Latest news">
          <span className="signal-ticker-label" aria-hidden="true">News</span>
          <div className="signal-ticker-window" aria-hidden="true">
            <div className="signal-ticker-track">
              {[0, 1].map((copy) => (
                <div key={copy} className="signal-ticker-set">
                  {tickerHeadlines.map((headline) => (
                    <span key={`${copy}-${headline.id}`} className="signal-ticker-item">
                      <b>{headline.publisher}</b>
                      <span>{headline.title}</span>
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
          <ul className="sr-only">
            {station.newsHeadlines.map((headline) => <li key={headline.id}>{headline.publisher}: {headline.title}</li>)}
          </ul>
        </section>

      </div>

      {notice ? <div className="status-toast" role="status">{notice}</div> : null}
    </main>
  );
}
