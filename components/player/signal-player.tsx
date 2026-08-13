"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, Volume1, Volume2 } from "lucide-react";
import type {
  BroadcastSegmentState,
  LiveHudData,
  StationState,
  VisualAsset,
} from "@/lib/domain/types";
import { trackEvent } from "@/lib/analytics/client";
import { projectLiveOffset } from "@/lib/broadcast/timeline";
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

async function requestLiveState() {
  const startedAt = performance.now();
  const state = await jsonRequest<StationState>("/api/station/state", { cache: "no-store" });
  return { state: state as StationState, rttMs: performance.now() - startedAt };
}

const segmentAudioSource = (segment: BroadcastSegmentState) => segment.type === "music" ? segment.track.streamUrl : segment.item.audioUrl;
const segmentObjectId = (segment: BroadcastSegmentState) => segment.type === "music" ? segment.track.id : segment.item.id;

export function SignalPlayer({ initialState, initialLiveData }: { initialState: StationState; initialLiveData: LiveHudData }) {
  const playerRef = useRef<HTMLElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const visualTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visualLoadRevision = useRef(0);
  const visualRef = useRef<VisualAsset | undefined>(initialState.current.visuals[0]);
  const upcomingVisualPreload = useRef<HTMLImageElement | null>(null);
  const retryCount = useRef(0);
  const sessionIdRef = useRef<string | undefined>(undefined);
  const stationRef = useRef(initialState);
  const playingRef = useRef(false);
  const liveAnchorRef = useRef({ segmentId: initialState.current.segmentId, offsetSec: initialState.current.offsetSec, receivedAtMs: 0 });
  const [station, setStation] = useState(initialState);
  const [visual, setVisual] = useState<VisualAsset | undefined>(initialState.current.visuals[0]);
  const [outgoingVisual, setOutgoingVisual] = useState<VisualAsset>();
  const [phase, setPhase] = useState<Phase>("idle");
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.72);
  const [captions, setCaptions] = useState(false);
  const [notice, setNotice] = useState<string>();
  const currentSegment = station.current;
  const editorial = currentSegment.type === "editorial" ? currentSegment.item : null;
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
    if (!visual || currentSegment.visuals.length < 2) return;
    const index = currentSegment.visuals.findIndex((item) => item.id === visual.id);
    const next = currentSegment.visuals[(index + 1) % currentSegment.visuals.length];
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
  }, [currentSegment.visuals, visual]);

  useEffect(() => {
    if (currentSegment.type !== "music" || currentSegment.visuals.length < 2) return;
    let timer: ReturnType<typeof setTimeout>;
    const alignVisual = () => {
      const anchor = liveAnchorRef.current;
      const liveOffset = anchor.segmentId === currentSegment.segmentId && anchor.receivedAtMs > 0
        ? anchor.offsetSec + (performance.now() - anchor.receivedAtMs) / 1_000
        : projectLiveOffset({ offsetSec: currentSegment.offsetSec, serverUtc: station.serverUtc, endsAt: currentSegment.endsAt });
      const index = Math.floor(liveOffset / 35) % currentSegment.visuals.length;
      transitionVisual(currentSegment.visuals[index]);
      const untilNextBoundaryMs = Math.max(250, (35 - (liveOffset % 35)) * 1_000 + 25);
      timer = setTimeout(alignVisual, untilNextBoundaryMs);
    };
    alignVisual();
    return () => clearTimeout(timer);
  }, [currentSegment, station.serverUtc, transitionVisual]);

  useEffect(() => {
    playerRef.current?.setAttribute("data-hydrated", "true");
  }, []);

  const tuneToState = useCallback(async (nextState: StationState, shouldPlay: boolean, rttMs = 0) => {
    const audio = audioRef.current;
    if (!audio) return;
    const previousSegmentId = stationRef.current.current.segmentId;
    const segment = nextState.current;
    const source = segmentAudioSource(segment);
    if (!source) throw new Error("BROADCAST_AUDIO_MISSING");
    if (previousSegmentId !== segment.segmentId) retryCount.current = 0;
    const receivedAtMs = performance.now();
    const durationSec = Math.max(0.05, (new Date(segment.endsAt).getTime() - new Date(segment.startsAt).getTime()) / 1_000);
    const liveOffset = Math.min(durationSec - 0.05, segment.offsetSec + rttMs / 2_000);
    liveAnchorRef.current = { segmentId: segment.segmentId, offsetSec: liveOffset, receivedAtMs };
    stationRef.current = nextState;
    setStation(nextState);
    const visualIndex = segment.type === "music" && segment.visuals.length > 1
      ? Math.floor(liveOffset / 35) % segment.visuals.length
      : 0;
    transitionVisual(segment.visuals[visualIndex]);
    setPhase(segment.type === "music" ? "music" : "editorial");
    if (navigator.mediaSession) {
      navigator.mediaSession.metadata = segment.type === "music"
        ? new MediaMetadata({ title: segment.track.title, artist: segment.track.artistName, album: "SIGNAL" })
        : new MediaMetadata({ title: segment.item.title, artist: "SIGNAL Editorial", album: "SIGNAL" });
    }
    audio.src = source;
    audio.load();
    const seek = () => {
      if (!Number.isFinite(audio.duration)) return;
      audio.currentTime = Math.min(liveOffset + (performance.now() - receivedAtMs) / 1_000, Math.max(0, audio.duration - 0.05));
    };
    if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) seek();
    else audio.addEventListener("loadedmetadata", seek, { once: true });
    if (!shouldPlay) return;
    try {
      await audio.play();
      playingRef.current = true;
      setPlaying(true);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      playingRef.current = false;
      setPlaying(false);
      throw error;
    }
  }, [transitionVisual]);

  const syncToLive = useCallback(async (shouldPlay = playingRef.current, forceReload = false) => {
    const { state: freshState, rttMs } = await requestLiveState();
    const audio = audioRef.current;
    const prior = stationRef.current;
    if (!audio || forceReload || freshState.current.segmentId !== prior.current.segmentId) {
      await tuneToState(freshState, shouldPlay, rttMs);
      if (freshState.current.type === "music") {
        trackEvent("track_start", { sessionId: sessionIdRef.current, objectId: freshState.current.track.id });
      }
      return;
    }
    const segment = freshState.current;
    const durationSec = Math.max(0.05, (new Date(segment.endsAt).getTime() - new Date(segment.startsAt).getTime()) / 1_000);
    const liveOffset = Math.min(durationSec - 0.05, segment.offsetSec + rttMs / 2_000);
    liveAnchorRef.current = { segmentId: segment.segmentId, offsetSec: liveOffset, receivedAtMs: performance.now() };
    stationRef.current = freshState;
    setStation(freshState);
    if (Number.isFinite(audio.duration) && Math.abs(audio.currentTime - liveOffset) > 1.25) audio.currentTime = Math.min(liveOffset, Math.max(0, audio.duration - 0.05));
    if (shouldPlay && audio.paused) await audio.play();
    playingRef.current = shouldPlay;
    setPlaying(shouldPlay);
    setPhase(shouldPlay ? (segment.type === "music" ? "music" : "editorial") : "paused");
  }, [tuneToState]);

  useEffect(() => {
    if (!playing) return;
    const anchor = liveAnchorRef.current;
    const durationSec = Math.max(0.05, (new Date(currentSegment.endsAt).getTime() - new Date(currentSegment.startsAt).getTime()) / 1_000);
    const liveOffset = anchor.segmentId === currentSegment.segmentId && anchor.receivedAtMs > 0
      ? anchor.offsetSec + (performance.now() - anchor.receivedAtMs) / 1_000
      : projectLiveOffset({ offsetSec: currentSegment.offsetSec, serverUtc: station.serverUtc, endsAt: currentSegment.endsAt });
    const delayMs = Math.max(100, (durationSec - liveOffset) * 1_000 + 100);
    const timer = window.setTimeout(() => {
      setPhase("loading");
      void syncToLive(true).catch(() => {
        setPhase("recovering");
        setNotice("Signal reconnecting. Playback will resume live.");
      });
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [currentSegment.endsAt, currentSegment.offsetSec, currentSegment.segmentId, currentSegment.startsAt, playing, station.serverUtc, syncToLive]);

  const start = useCallback(async () => {
    setPhase("loading");
    setNotice(undefined);
    const sessionPromise = jsonRequest<{ sessionId: string }>("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }).catch(() => null);
    try {
      const [{ state: freshState, rttMs }, session] = await Promise.all([requestLiveState(), sessionPromise]);
      if (session) {
        sessionIdRef.current = session.sessionId;
        sessionStorage.setItem("signal.sessionId", session.sessionId);
      }
      await tuneToState(freshState, true, rttMs);
      trackEvent("play_start", { sessionId: session?.sessionId });
      if (freshState.current.type === "music") trackEvent("track_start", { sessionId: session?.sessionId, objectId: freshState.current.track.id });
    } catch {
      setNotice("Network quiet. Rejoining the bundled global transmission.");
      await tuneToState(initialState, true);
    }
  }, [initialState, tuneToState]);

  const togglePlayback = useCallback(async (force?: boolean) => {
    if (phase === "idle") return start();
    const audio = audioRef.current;
    if (!audio) return;
    const shouldPlay = force ?? audio.paused;
    if (!shouldPlay) {
      audio.pause();
      playingRef.current = false;
      setPlaying(false);
      setPhase("paused");
      return;
    }
    setPhase("loading");
    try {
      await syncToLive(true);
      setNotice(undefined);
    } catch {
      playingRef.current = false;
      setPlaying(false);
      setPhase("paused");
      setNotice("Playback paused. Tap play to rejoin live.");
    }
  }, [phase, start, syncToLive]);

  useEffect(() => {
    if (!navigator.mediaSession) return;
    navigator.mediaSession.setActionHandler("play", () => void togglePlayback(true));
    navigator.mediaSession.setActionHandler("pause", () => void togglePlayback(false));
    return () => {
      navigator.mediaSession.setActionHandler("play", null);
      navigator.mediaSession.setActionHandler("pause", null);
    };
  }, [togglePlayback]);

  useEffect(() => {
    if (!playing) return;
    const resync = () => {
      if (document.visibilityState === "visible") void syncToLive(true).catch(() => undefined);
    };
    const timer = window.setInterval(resync, 15_000);
    window.addEventListener("focus", resync);
    document.addEventListener("visibilitychange", resync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", resync);
      document.removeEventListener("visibilitychange", resync);
    };
  }, [playing, syncToLive]);

  const handleEnded = useCallback(() => {
    const finished = stationRef.current.current;
    if (finished.type === "editorial") trackEvent("editorial_heard", { sessionId: sessionIdRef.current, objectId: finished.item.id });
    setPhase("loading");
  }, []);

  const handleAudioError = useCallback(() => {
    if (phase === "loading" || phase === "idle" || phase === "paused") return;
    const current = stationRef.current.current;
    trackEvent("track_error", { sessionId: sessionIdRef.current, objectId: segmentObjectId(current) });
    const forceReload = retryCount.current < 1;
    retryCount.current += 1;
    setPhase(forceReload ? "loading" : "recovering");
    window.setTimeout(() => void syncToLive(true, forceReload).catch((error) => {
      setNotice("Signal reconnecting. Playback will resume live.");
      trackEvent("recovery", { sessionId: sessionIdRef.current, metadata: { error: String(error) } });
    }), forceReload ? 350 : 900);
  }, [phase, syncToLive]);

  const image = visual;
  const label = editorial?.franchise?.replaceAll("_", " ") ?? editorial?.kind;
  const playbackLabel = phase === "idle" ? "Standby" : phase === "loading" ? "Tuning" : phase === "recovering" ? "Recovering" : playing ? "On air" : "Paused";
  const tickerHeadlines = station.newsHeadlines.length > 0
    ? station.newsHeadlines
    : [{ id: "signal-newsroom", publisher: "SIGNAL NEWSROOM", title: "Verified world headlines temporarily unavailable", publishedAt: null }];

  return (
    <main ref={playerRef} className="signal-player">
      <div className="visual-stage" data-visual-count={currentSegment.visuals.length} aria-hidden="true">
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
        onEnded={handleEnded}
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
          {currentSegment.type === "music" ? (
            <section className="archive-label" aria-live="polite">
              <div className="archive-index">Now playing · SIG {String((currentSegment.track.providerId.match(/\d+/)?.[0] ?? "01")).padStart(3, "0")}</div>
              <div className="track-title">{currentSegment.track.title}</div>
              <div className="track-artist">Performed by · {currentSegment.track.artistName}</div>
              <div className="track-credit">{currentSegment.track.creditLine}</div>
            </section>
          ) : null}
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
