const SAMPLE_RATE = 8_000;

function hashString(value: string): number {
  let hash = 2166136261;
  for (const char of value) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

export function createDemoWav(key: string, durationSec = 18): Uint8Array {
  const sampleCount = SAMPLE_RATE * durationSec;
  const dataSize = sampleCount * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeText = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) view.setUint8(offset + index, text.charCodeAt(index));
  };
  writeText(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeText(8, "WAVE");
  writeText(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, dataSize, true);

  const seed = hashString(key);
  const base = 92 + (seed % 75);
  for (let index = 0; index < sampleCount; index += 1) {
    const time = index / SAMPLE_RATE;
    const fade = Math.min(1, time / 1.5, (durationSec - time) / 1.5);
    const pulse = 0.62 + 0.38 * Math.sin(2 * Math.PI * 0.07 * time);
    const sample =
      Math.sin(2 * Math.PI * base * time) * 0.12 +
      Math.sin(2 * Math.PI * base * 1.5 * time) * 0.045 +
      Math.sin(2 * Math.PI * base * 2 * time) * 0.02;
    view.setInt16(44 + index * 2, Math.round(sample * pulse * fade * 32767), true);
  }
  return new Uint8Array(buffer);
}
