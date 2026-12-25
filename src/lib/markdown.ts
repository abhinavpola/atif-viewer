import { marked } from "marked";
import DOMPurify from "dompurify";

marked.setOptions({
  gfm: true,
  breaks: true,
});

const renderCache = new Map<string, string>();
const MAX_CACHE = 400;

export function renderMarkdownSafe(md: string): string {
  if (!md) return "";
  const hit = renderCache.get(md);
  if (hit !== undefined) return hit;

  const rawHtml = marked.parse(md, { async: false }) as string;
  const clean = DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true },
  });

  if (renderCache.size >= MAX_CACHE) {
    const firstKey = renderCache.keys().next().value;
    if (firstKey !== undefined) renderCache.delete(firstKey);
  }
  renderCache.set(md, clean);
  return clean;
}
