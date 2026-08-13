export type TimedBroadcastSegment = {
  id: string;
  startsAt: Date;
  endsAt: Date;
};

export function resolveBroadcastPosition<T extends TimedBroadcastSegment>(segments: T[], now: Date) {
  const currentIndex = segments.findIndex(
    (segment) => segment.startsAt.getTime() <= now.getTime() && segment.endsAt.getTime() > now.getTime(),
  );
  if (currentIndex < 0) return null;
  const current = segments[currentIndex]!;
  return {
    current,
    next: segments[currentIndex + 1] ?? null,
    offsetSec: Math.max(0, (now.getTime() - current.startsAt.getTime()) / 1_000),
  };
}

export function projectLiveOffset(
  state: { offsetSec: number; serverUtc: string; endsAt: string },
  clientNow = new Date(),
) {
  const transitSec = Math.max(0, (clientNow.getTime() - new Date(state.serverUtc).getTime()) / 1_000);
  const remainingAtResponseSec = Math.max(0, (new Date(state.endsAt).getTime() - new Date(state.serverUtc).getTime()) / 1_000);
  return Math.min(state.offsetSec + transitSec, state.offsetSec + Math.max(0, remainingAtResponseSec - 0.05));
}
