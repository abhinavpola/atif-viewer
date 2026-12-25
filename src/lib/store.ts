import { hydrateCatalogItem, parseAtifText } from "./atif";
import type { DatasetIndex, ParsedAtifDocument, RootCatalog } from "./types";

const BASE_DATA_URL =
  (import.meta.env.VITE_R2_PUBLIC_URL as string | undefined)?.replace(/\/+$/, "") || "/data";

function dataUrl(path: string): string {
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(path)) {
    const u = new URL(path);
    if (u.protocol !== "https:" && u.protocol !== "http:") {
      throw new Error(`Unsupported URL protocol: ${u.protocol}`);
    }
    return u.toString();
  }
  const clean = path.replace(/^\/+/, "");
  return `${BASE_DATA_URL}/${clean}`;
}

const traceCache = new Map<string, ParsedAtifDocument>();
const inflight = new Map<string, Promise<ParsedAtifDocument>>();
const datasetCache = new Map<string, DatasetIndex>();
const MAX_TRACES = 160;

export async function fetchCatalog(): Promise<RootCatalog> {
  const res = await fetch(dataUrl("index.json"));
  if (!res.ok) {
    throw new Error(`Failed to load ATIF catalog (${res.status})`);
  }
  return (await res.json()) as RootCatalog;
}

export async function fetchDatasetIndex(indexPath: string): Promise<DatasetIndex> {
  const hit = datasetCache.get(indexPath);
  if (hit) return hit;

  const res = await fetch(dataUrl(indexPath));
  if (!res.ok) {
    throw new Error(`Failed to load dataset index (${res.status})`);
  }
  const idx = (await res.json()) as DatasetIndex;
  for (const item of idx.traces) {
    hydrateCatalogItem(item);
  }
  datasetCache.set(indexPath, idx);
  return idx;
}

export async function fetchTrace(path: string): Promise<ParsedAtifDocument> {
  const cached = traceCache.get(path);
  if (cached) {
    traceCache.delete(path);
    traceCache.set(path, cached);
    return cached;
  }

  const existing = inflight.get(path);
  if (existing) return existing;

  const p = fetch(dataUrl(path))
    .then(async (res) => {
      if (!res.ok) throw new Error(`Failed to fetch ATIF trace (${res.status})`);
      const txt = await res.text();
      const parsed = parseAtifText(txt, path.split("/").pop());
      if (traceCache.size >= MAX_TRACES) {
        const oldest = traceCache.keys().next().value;
        if (oldest !== undefined) traceCache.delete(oldest);
      }
      traceCache.set(path, parsed);
      return parsed;
    })
    .finally(() => {
      inflight.delete(path);
    });

  inflight.set(path, p);
  return p;
}

export function prefetchTrace(path: string): void {
  if (path.startsWith("local://") || traceCache.has(path) || inflight.has(path)) return;
  void fetchTrace(path).catch(() => {});
}

export function formatTokens(n?: number): string {
  if (!n) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export function formatCost(c?: number): string {
  if (c === undefined || c === null || c <= 0) return "";
  if (c < 0.01) return `$${c.toFixed(4)}`;
  return `$${c.toFixed(2)}`;
}
