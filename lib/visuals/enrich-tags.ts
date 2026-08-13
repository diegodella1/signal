import type { ImportedVisual } from "@/lib/providers/types";

export function enrichVisualTags(asset: ImportedVisual) {
  const haystack = [asset.title, asset.medium, asset.department, asset.description, ...asset.tags].filter(Boolean).join(" ").toLowerCase();
  const additions: string[] = [];
  if (asset.provider === "AIC" || asset.provider === "MET") additions.push("art", "cultural archive");
  if (/photograph|photography|gelatin silver|albumen|chromogenic|cyanotype|daguerreotype|platinum print|salted paper|photogravure/.test(haystack)) additions.push("photography");
  if (/painting|oil on|watercolor|gouache|tempera/.test(haystack)) additions.push("painting");
  if (/landscape|seascape|countryside|mountain|garden/.test(haystack)) additions.push("landscape", "serene");
  if (/architecture|building|interior|city|urban|street/.test(haystack)) additions.push("architecture", "urban");
  if (/abstract|geometric|geometry|pattern|design/.test(haystack)) additions.push("abstract", "geometric", "design");
  if (/portrait|self-portrait|figure/.test(haystack)) additions.push("portrait", "intimate");
  if (asset.provider === "NASA") additions.push("space", "science");
  return [...new Set([...asset.tags, ...additions].map((tag) => tag.trim()).filter(Boolean))].slice(0, 30);
}
