import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  ExternalLink,
  Globe,
  Moon,
  PanelLeft,
  Sun,
  Upload,
} from "lucide-react";
import type {
  DatasetCatalogEntry,
  GenericFilterState,
  ParsedAtifDocument,
  TraceCatalogItem,
} from "./lib/types";
import {
  fetchCatalog,
  fetchDatasetIndex,
  fetchTrace,
  prefetchTrace,
} from "./lib/store";
import { docToCatalogItem, parseAtifText } from "./lib/atif";
import { StatsStrip } from "./components/StatsStrip";
import { FilterSidebar } from "./components/FilterSidebar";
import { TraceInspector, type InspectorTab } from "./components/TraceInspector";

const DEFAULT_FILTERS: GenericFilterState = {
  search: "",
  model: "all",
  agent: "all",
  status: "all",
  tagFilters: {},
};

function matchesGenericFilters(item: TraceCatalogItem, f: GenericFilterState, q: string): boolean {
  if (f.model !== "all" && item.model !== f.model) return false;
  if (f.agent !== "all" && item.agent !== f.agent) return false;
  if (f.status !== "all" && item.status !== f.status) return false;

  for (const [k, v] of Object.entries(f.tagFilters)) {
    if (!v || v === "all") continue;
    const vals = item._tagMap?.[k];
    if (!vals || !vals.includes(v)) return false;
  }

  if (q && !(item._haystack || "").includes(q)) return false;
  return true;
}

export function App() {
  const [dark, setDark] = useState<boolean>(() => {
    const saved = localStorage.getItem("atif-theme");
    if (saved) return saved === "dark";
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  });

  const [datasets, setDatasets] = useState<DatasetCatalogEntry[]>([]);
  const [activeDatasetId, setActiveDatasetId] = useState<string | null>(null);
  const [traces, setTraces] = useState<TraceCatalogItem[]>([]);
  const [localTraces, setLocalTraces] = useState<TraceCatalogItem[]>([]);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [filters, setFilters] = useState<GenericFilterState>(DEFAULT_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(true);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTrajId, setActiveTrajId] = useState<string>("target");
  const [doc, setDoc] = useState<ParsedAtifDocument | null>(null);
  const [traceLoading, setTraceLoading] = useState(false);
  const [traceError, setTraceError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<InspectorTab>("steps");
  const [expandAllCot, setExpandAllCot] = useState(true);
  const [dragOver, setDragOver] = useState(false);
  const [urlPromptOpen, setUrlPromptOpen] = useState(false);
  const [urlInput, setUrlInput] = useState("");

  const searchInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("atif-theme", dark ? "dark" : "light");
  }, [dark]);

  // Load remote URL if ?url=... is passed, otherwise load R2 catalog
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const externalUrl = params.get("url");
    const requestedDataset = params.get("dataset");
    const requestedTrace = params.get("trace");
    const requestedTraj = params.get("traj");
    if (requestedTraj) setActiveTrajId(requestedTraj);

    if (externalUrl) {
      setTraceLoading(true);
      fetchTrace(externalUrl)
        .then((parsed) => {
          setDoc(parsed);
          setActiveTrajId(requestedTraj || parsed.trajectoryOrder[0] || "target");
          setTraceLoading(false);
        })
        .catch((err: Error) => {
          setTraceError(err.message);
          setTraceLoading(false);
        });
    }

    fetchCatalog()
      .then((cat) => {
        setDatasets(cat.datasets || []);
        const pick =
          (requestedDataset && cat.datasets.find((d) => d.id === requestedDataset)) ||
          cat.datasets[0] ||
          null;
        if (pick) {
          setActiveDatasetId(pick.id);
          return fetchDatasetIndex(pick.index_path).then((ds) => {
            setTraces(ds.traces);
            if (!externalUrl) {
              const found =
                (requestedTrace && ds.traces.find((t) => t.id === requestedTrace)) ||
                ds.traces[0] ||
                null;
              if (found) setSelectedId(found.id);
            }
          });
        }
      })
      .catch((err: Error) => {
        if (!externalUrl) setCatalogError(err.message);
      });
  }, []);

  const allDatasets = useMemo(() => {
    if (localTraces.length === 0) return datasets;
    return [
      {
        id: "__local__",
        title: "Local Files",
        index_path: "",
        count: localTraces.length,
        isLocal: true,
      },
      ...datasets,
    ];
  }, [datasets, localTraces]);

  const activeDataset = useMemo(
    () => allDatasets.find((d) => d.id === activeDatasetId) || null,
    [allDatasets, activeDatasetId]
  );

  const activeTraces = activeDatasetId === "__local__" ? localTraces : traces;

  const handleSelectDataset = useCallback(
    (id: string) => {
      setActiveDatasetId(id);
      setFilters(DEFAULT_FILTERS);
      if (id === "__local__") {
        if (localTraces[0]) setSelectedId(localTraces[0].id);
        return;
      }
      const entry = datasets.find((d) => d.id === id);
      if (!entry) return;
      fetchDatasetIndex(entry.index_path)
        .then((ds) => {
          setTraces(ds.traces);
          setSelectedId(ds.traces[0]?.id || null);
        })
        .catch((err: Error) => setCatalogError(err.message));
    },
    [datasets, localTraces]
  );

  const traceById = useMemo(() => {
    const m = new Map<string, TraceCatalogItem>();
    for (const t of activeTraces) m.set(t.id, t);
    return m;
  }, [activeTraces]);

  const normalizedQuery = filters.search.trim().toLowerCase();

  const filteredTraces = useMemo(
    () => activeTraces.filter((item) => matchesGenericFilters(item, filters, normalizedQuery)),
    [activeTraces, filters, normalizedQuery]
  );

  const selectedItem = selectedId ? traceById.get(selectedId) ?? null : null;

  // Fetch selected trace + sync deep link (?dataset=...&trace=...&traj=...)
  useEffect(() => {
    if (!selectedItem) return;
    let cancelled = false;
    setTraceError(null);

    if (!selectedItem._localDoc && activeDatasetId && activeDatasetId !== "__local__") {
      const url = new URL(window.location.href);
      url.searchParams.delete("url");
      url.searchParams.set("dataset", activeDatasetId);
      url.searchParams.set("trace", selectedItem.id);
      url.searchParams.delete("traj");
      window.history.replaceState(null, "", url.toString());
    }

    if (selectedItem._localDoc) {
      setDoc(selectedItem._localDoc);
      setActiveTrajId(selectedItem._localDoc.trajectoryOrder[0] || "target");
      setTraceLoading(false);
      return;
    }

    setTraceLoading(true);
    fetchTrace(selectedItem.path)
      .then((parsed) => {
        if (!cancelled) {
          setDoc(parsed);
          setActiveTrajId((prev) =>
            parsed.trajectories[prev] ? prev : parsed.trajectoryOrder[0] || "target"
          );
          setTraceLoading(false);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setTraceError(err.message);
          setTraceLoading(false);
        }
      });

    // Prefetch adjacent rows for instant j/k navigation
    const idx = filteredTraces.findIndex((t) => t.id === selectedItem.id);
    if (idx >= 0) {
      if (filteredTraces[idx + 1]) prefetchTrace(filteredTraces[idx + 1].path);
      if (filteredTraces[idx - 1]) prefetchTrace(filteredTraces[idx - 1].path);
    }

    return () => {
      cancelled = true;
    };
  }, [selectedItem, activeDatasetId, filteredTraces]);

  const handleSelectTrajId = useCallback((tid: string) => {
    setActiveTrajId(tid);
    const url = new URL(window.location.href);
    if (url.searchParams.has("trace") || url.searchParams.has("url")) {
      url.searchParams.set("traj", tid);
      window.history.replaceState(null, "", url.toString());
    }
  }, []);

  const handleOpenFiles = useCallback(async (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (!arr.length) return;
    const loaded: TraceCatalogItem[] = [];
    for (const file of arr) {
      try {
        const text = await file.text();
        const parsed = parseAtifText(text, file.name);
        const id = `${file.name}__${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        loaded.push(docToCatalogItem(parsed, id, file.name));
      } catch (err) {
        setTraceError(err instanceof Error ? `${file.name}: ${err.message}` : `Invalid ATIF: ${file.name}`);
      }
    }
    if (loaded.length > 0) {
      setLocalTraces((prev) => [...loaded, ...prev]);
      setActiveDatasetId("__local__");
      setFilters(DEFAULT_FILTERS);
      setSelectedId(loaded[0].id);
      setActiveTab("steps");
      setMobileSidebarOpen(false);
    }
  }, []);

  const handleLoadUrl = useCallback(
    (rawUrl: string) => {
      const clean = rawUrl.trim();
      if (!clean) return;
      setUrlPromptOpen(false);
      setTraceLoading(true);
      setTraceError(null);
      setSelectedId(null);

      const url = new URL(window.location.href);
      url.searchParams.delete("dataset");
      url.searchParams.delete("trace");
      url.searchParams.delete("traj");
      url.searchParams.set("url", clean);
      window.history.replaceState(null, "", url.toString());

      fetchTrace(clean)
        .then((parsed) => {
          setDoc(parsed);
          setActiveTrajId(parsed.trajectoryOrder[0] || "target");
          setActiveTab("steps");
          setTraceLoading(false);
          setMobileSidebarOpen(false);
        })
        .catch((err: Error) => {
          setTraceError(err.message);
          setTraceLoading(false);
        });
    },
    []
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (e.key === "/" && !inInput) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (inInput || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "j" || e.key === "ArrowDown") {
        if (!filteredTraces.length) return;
        e.preventDefault();
        const i = filteredTraces.findIndex((t) => t.id === selectedId);
        const next = filteredTraces[Math.min(filteredTraces.length - 1, i + 1)];
        if (next) setSelectedId(next.id);
      } else if (e.key === "k" || e.key === "ArrowUp") {
        if (!filteredTraces.length) return;
        e.preventDefault();
        const i = filteredTraces.findIndex((t) => t.id === selectedId);
        const prev = filteredTraces[Math.max(0, i - 1)];
        if (prev) setSelectedId(prev.id);
      } else if (e.key === "1") {
        setActiveTab("steps");
      } else if (e.key === "2") {
        setActiveTab("trajectories");
      } else if (e.key === "3") {
        setActiveTab("compare");
      } else if (e.key === "4") {
        setActiveTab("raw");
      } else if (e.key === "c") {
        setExpandAllCot((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [filteredTraces, selectedId]);

  return (
    <div
      className="flex h-screen w-screen flex-col overflow-hidden bg-white text-zinc-900 dark:bg-[#0b0c0e] dark:text-zinc-100"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (e.dataTransfer?.files?.length) {
          void handleOpenFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Top Navbar */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-zinc-200/80 bg-white px-4 dark:border-zinc-800/80 dark:bg-[#0e1013]">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            onClick={() => setMobileSidebarOpen((v) => !v)}
            className="rounded-md p-1 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800 lg:hidden"
            title="Toggle trace list"
          >
            <PanelLeft className="h-4 w-4" />
          </button>
          <span className="font-mono text-sm font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            ATIF Viewer
          </span>
          <span className="hidden rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-500 sm:inline dark:border-zinc-700/80 dark:bg-zinc-800/70 dark:text-zinc-400">
            v2.0 / v1.x
          </span>
        </div>

        <div className="flex items-center gap-2">
          {activeDataset?.link && (
            <a
              href={activeDataset.link}
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 sm:inline-flex dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <span>Dataset write-up</span>
              <ExternalLink className="h-3 w-3 opacity-60" />
            </a>
          )}

          <a
            href="https://docs.harborframework.com/agents/atif"
            target="_blank"
            rel="noreferrer"
            className="hidden items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 md:inline-flex dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <span>ATIF Spec</span>
            <ExternalLink className="h-3 w-3 opacity-60" />
          </a>

          <button
            onClick={() => setUrlPromptOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700/80 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            title="Load any remote ATIF trace by URL"
          >
            <Globe className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">URL</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".jsonl,.json,.atif"
            className="hidden"
            onChange={(e) => {
              const input = e.target as HTMLInputElement;
              if (input.files?.length) void handleOpenFiles(input.files);
              input.value = "";
            }}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700/80 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            title="Open one or more local .atif.jsonl / .atif-e.jsonl / .json files"
          >
            <Upload className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Open files</span>
          </button>

          <button
            onClick={() => setDark((d) => !d)}
            className="rounded-lg border border-zinc-200 p-1.5 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700/80 dark:text-zinc-300 dark:hover:bg-zinc-800"
            title="Toggle dark mode"
          >
            {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>
      </header>

      {/* Optional Remote URL Bar */}
      {urlPromptOpen && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleLoadUrl(urlInput);
          }}
          className="flex items-center gap-2 border-b border-zinc-200/80 bg-zinc-50 px-4 py-2 dark:border-zinc-800 dark:bg-zinc-900"
        >
          <input
            type="url"
            value={urlInput}
            onInput={(e) => setUrlInput((e.target as HTMLInputElement).value)}
            placeholder="https://example.com/path/to/trace.atif.jsonl"
            className="flex-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1 font-mono text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            autoFocus
          />
          <button
            type="submit"
            className="rounded-md bg-zinc-900 px-3 py-1 text-xs font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            Load
          </button>
          <button
            type="button"
            onClick={() => setUrlPromptOpen(false)}
            className="rounded-md px-2 py-1 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Generic ATIF Aggregate Stats Strip */}
      {activeTraces.length > 0 && <StatsStrip items={filteredTraces} total={activeTraces.length} />}

      {/* Main Split Workspace */}
      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        {catalogError && !doc && activeTraces.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center text-sm text-zinc-500">
            <p className="font-medium text-rose-600 dark:text-rose-400">{catalogError}</p>
            <p className="text-xs">
              Drop any local <code>.atif.jsonl</code> / <code>.atif-e.jsonl</code> / <code>.json</code> file here, or click <strong>URL</strong> to load a remote trace.
            </p>
          </div>
        ) : (
          <>
            <div
              className={`${
                mobileSidebarOpen ? "flex" : "hidden"
              } h-full w-full lg:flex lg:w-auto`}
            >
              <FilterSidebar
                datasets={allDatasets}
                activeDatasetId={activeDatasetId}
                onSelectDataset={handleSelectDataset}
                allItems={activeTraces}
                items={filteredTraces}
                selectedId={selectedId}
                filters={filters}
                showFilters={showFilters}
                onToggleFilters={() => setShowFilters((v) => !v)}
                onChangeFilters={(patch) => setFilters((prev) => ({ ...prev, ...patch }))}
                onChangeTagFilter={(key, val) =>
                  setFilters((prev) => ({
                    ...prev,
                    tagFilters: { ...prev.tagFilters, [key]: val },
                  }))
                }
                onResetFilters={() => setFilters(DEFAULT_FILTERS)}
                onSelect={(item) => {
                  setSelectedId(item.id);
                  setMobileSidebarOpen(false);
                }}
                searchInputRef={searchInputRef}
              />
            </div>

            <div
              className={`${
                mobileSidebarOpen ? "hidden lg:flex" : "flex"
              } min-w-0 flex-1`}
            >
              <TraceInspector
                doc={doc}
                loading={traceLoading}
                error={traceError}
                activeTrajId={activeTrajId}
                onSelectTrajId={handleSelectTrajId}
                activeTab={activeTab}
                onChangeTab={setActiveTab}
                expandAllCot={expandAllCot}
                onToggleExpandAllCot={() => setExpandAllCot((v) => !v)}
              />
            </div>
          </>
        )}

        {dragOver && (
          <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-zinc-900/60 backdrop-blur-xs">
            <div className="rounded-2xl border-2 border-dashed border-white/70 bg-zinc-900/90 px-8 py-6 text-center text-sm font-medium text-white">
              Drop one or more ATIF v2.0 (<code>.atif.jsonl</code> / <code>.atif-e.jsonl</code>) or ATIF v1 (<code>.json</code>) files
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
