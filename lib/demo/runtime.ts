export type DemoFeatureFlags = { news: boolean; culture: boolean; analytics: boolean };

declare global {
  var __signalDemoFlags: DemoFeatureFlags | undefined;
}

export const demoFeatureFlags = globalThis.__signalDemoFlags ?? { news: true, culture: true, analytics: false };
if (process.env.NODE_ENV !== "production") globalThis.__signalDemoFlags = demoFeatureFlags;
