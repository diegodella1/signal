import { SignalPlayer } from "@/components/player/signal-player";
import { getLiveHudData } from "@/lib/live/hud-data";
import { getStationState } from "@/lib/station/service";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [initialState, initialLiveData] = await Promise.all([getStationState(), getLiveHudData()]);
  return <SignalPlayer initialState={initialState} initialLiveData={initialLiveData} />;
}
