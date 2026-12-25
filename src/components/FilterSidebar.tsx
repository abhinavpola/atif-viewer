import { useEffect, useMemo, useRef } from "preact/hooks";
import type { RefObject } from "preact";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  Database,
  Filter,
  GitBranch,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type {
  DatasetCatalogEntry,
  GenericFilterState,
  TraceCatalogItem,
} from "../lib/types";
import { formatTokens, prefetchTrace } from "../lib/store";
import { Pill, tagTone } from "./Badges";

interface FilterSidebarProps {
  datasets: DatasetCatalogEntry[];
  activeDatasetId: string | null;
  onSelectDataset: (id: string) => void;
  allItems: TraceCatalogItem[];
  items: TraceCatalogItem[];
  selectedId: string | null;
  filters: GenericFilterState;
  showFilters: boolean;
  onToggleFilters: () => void;
  onChangeFilters: (next: Partial<GenericFilterState>) => void;
  onChangeTagFilter: (key: string, val: string) => void;
  onResetFilters: () => void;
  onSelect: (item: TraceCatalogItem) => void;
  searchInputRef: RefObject<HTMLInputElement>;
}

export function FilterSidebar({
  datasets,
  activeDatasetId,
  onSelectDataset,
  allItems,
  items,
  selectedId,
  filters,
  showFilters,
  onToggleFilters,
  onChangeFilters,
  onChangeTagFilter,
  onResetFilters,
  onSelect,
  searchInputRef,
}: FilterSidebarProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Dynamically discover ATIF facets (models, agents, statuses, and key:value tags) from the active dataset
  const facets = useMemo(() => {
    const models = new Set<string>();
    const agents = new Set<string>();
    const statuses = new Set<string>();
    const tagValues = new Map<string, Set<string>>();

    for (const item of allItems) {
      if (item.model) models.add(item.model);
      if (item.agent) agents.add(item.agent);
      if (item.status) statuses.add(item.status);
      if (item._tagMap) {
        for (const [k, vals] of Object.entries(item._tagMap)) {
          let set = tagValues.get(k);
          if (!set) {
            set = new Set<string>();
            tagValues.set(k, set);
          }
          for (const v of vals) set.add(v);
        }
      }
    }

    // Keep tag facets that actually partition the dataset (>1 distinct value, <= 100 values)
    const tagFacets = Array.from(tagValues.entries())
      .filter(([, vals]) => vals.size > 1 && vals.size <= 100)
      .map(([key, vals]) => ({
        key,
        values: Array.from(vals).sort(),
      }));

    return {
      models: Array.from(models).sort(),
      agents: Array.from(agents).sort(),
      statuses: Array.from(statuses).sort(),
      tagFacets,
    };
  }, [allItems]);

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 88,
    overscan: 10,
  });

  useEffect(() => {
    if (!selectedId) return;
    const idx = items.findIndex((i) => i.id === selectedId);
    if (idx >= 0) {
      virtualizer.scrollToIndex(idx, { align: "auto" });
    }
  }, [selectedId, items, virtualizer]);

  const activeTagCount = Object.values(filters.tagFilters).filter((v) => v && v !== "all").length;
  const hasActiveFilters =
    filters.search !== "" ||
    filters.model !== "all" ||
    filters.agent !== "all" ||
    filters.status !== "all" ||
    activeTagCount > 0;

  return (
    <aside className="flex h-full w-full flex-col border-r border-zinc-200/80 bg-white dark:border-zinc-800/80 dark:bg-[#0e1013] lg:w-[390px] lg:shrink-0 xl:w-[420px]">
      {/* Dataset switcher + search + dynamic facets */}
      <div className="space-y-2 border-b border-zinc-200/80 p-3 dark:border-zinc-800/80">
        {datasets.length > 0 && (
          <div className="flex items-center gap-1.5">
            <Database className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            <select
              value={activeDatasetId || ""}
              onChange={(e) => onSelectDataset((e.target as HTMLSelectElement).value)}
              className="w-full truncate rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1 text-xs font-medium text-zinc-800 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-700/80 dark:bg-zinc-900 dark:text-zinc-200"
            >
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title} ({d.count.toLocaleString()})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              ref={searchInputRef}
              type="text"
              value={filters.search}
              onInput={(e) => onChangeFilters({ search: (e.target as HTMLInputElement).value })}
              placeholder="Search id, title, model, tags… (/)"
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50/70 py-1.5 pr-7 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-700/80 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-zinc-500"
            />
            {filters.search && (
              <button
                onClick={() => onChangeFilters({ search: "" })}
                className="absolute top-1/2 right-2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                title="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            onClick={onToggleFilters}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              showFilters
                ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700/80 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            }`}
            title="Toggle ATIF facets"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              Filters{activeTagCount > 0 ? ` (${activeTagCount})` : ""}
            </span>
          </button>

          {hasActiveFilters && (
            <button
              onClick={onResetFilters}
              className="inline-flex items-center rounded-lg border border-zinc-200 p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-700/80 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              title="Reset all filters"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Dynamic ATIF Facet Controls */}
        {showFilters && (
          <div className="max-h-60 overflow-y-auto pt-1 pr-0.5">
            <div className="grid grid-cols-2 gap-2">
              {facets.models.length > 1 && (
                <SelectField
                  label="model"
                  value={filters.model}
                  onChange={(v) => onChangeFilters({ model: v })}
                  options={[
                    { value: "all", label: `All (${facets.models.length})` },
                    ...facets.models.map((m) => ({ value: m, label: m })),
                  ]}
                  className="col-span-2"
                />
              )}
              {facets.agents.length > 1 && (
                <SelectField
                  label="agent"
                  value={filters.agent}
                  onChange={(v) => onChangeFilters({ agent: v })}
                  options={[
                    { value: "all", label: `All (${facets.agents.length})` },
                    ...facets.agents.map((a) => ({ value: a, label: a })),
                  ]}
                />
              )}
              {facets.statuses.length > 1 && (
                <SelectField
                  label="status"
                  value={filters.status}
                  onChange={(v) => onChangeFilters({ status: v })}
                  options={[
                    { value: "all", label: `All (${facets.statuses.length})` },
                    ...facets.statuses.map((s) => ({ value: s, label: s })),
                  ]}
                />
              )}
              {facets.tagFacets.map((tf) => (
                <SelectField
                  key={tf.key}
                  label={tf.key}
                  value={filters.tagFilters[tf.key] || "all"}
                  onChange={(v) => onChangeTagFilter(tf.key, v)}
                  options={[
                    { value: "all", label: `Any (${tf.values.length})` },
                    ...tf.values.map((v) => ({ value: v, label: v })),
                  ]}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Virtualized Trace List */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        {items.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center gap-2 px-6 text-center text-xs text-zinc-500">
            <Filter className="h-5 w-5 opacity-40" />
            <p>No traces match the current filters.</p>
            {hasActiveFilters && (
              <button
                onClick={onResetFilters}
                className="rounded-md bg-zinc-900 px-2.5 py-1 text-white dark:bg-zinc-100 dark:text-zinc-900"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <div
            style={{
              height: `${virtualizer.getTotalSize()}px`,
              width: "100%",
              position: "relative",
            }}
          >
            {virtualizer.getVirtualItems().map((vRow) => {
              const item = items[vRow.index];
              const active = item.id === selectedId;
              const displayTags = (item.tags || [])
                .filter((t) => !t.startsWith("model:") && !t.startsWith("task:"))
                .slice(0, 4);

              return (
                <div
                  key={item.id}
                  data-index={vRow.index}
                  ref={virtualizer.measureElement}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    transform: `translateY(${vRow.start}px)`,
                  }}
                >
                  <button
                    onClick={() => onSelect(item)}
                    onMouseEnter={() => prefetchTrace(item.path)}
                    className={`flex w-full flex-col gap-1.5 border-b border-zinc-100 px-3 py-2.5 text-left transition-colors dark:border-zinc-800/60 ${
                      active
                        ? "bg-zinc-100/95 dark:bg-zinc-800/75"
                        : "hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {item.title}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-zinc-400">
                        {item.steps}s
                        {item.children > 0 && (
                          <span className="ml-1 inline-flex items-center gap-0.5 text-zinc-500">
                            <GitBranch className="inline h-2.5 w-2.5" />
                            {item.children}
                          </span>
                        )}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                        {item.model}
                      </span>
                      {(item.input_tokens || item.output_tokens) ? (
                        <span className="shrink-0 font-mono text-[10px] text-zinc-400">
                          {formatTokens((item.input_tokens || 0) + (item.output_tokens || 0))} tok
                        </span>
                      ) : null}
                    </div>

                    {displayTags.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        {displayTags.map((t) => {
                          const [k] = t.split(":");
                          return (
                            <Pill key={t} tone={tagTone(k)} className="font-mono text-[10px]">
                              {t}
                            </Pill>
                          );
                        })}
                      </div>
                    )}

                    {item.preview && (
                      <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                        {item.preview}
                      </p>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
  className = "",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  className?: string;
}) {
  return (
    <label className={`flex flex-col gap-0.5 ${className}`}>
      <span className="truncate font-mono text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
        {label}
      </span>
      <select
        value={value}
        onChange={(e) => onChange((e.target as HTMLSelectElement).value)}
        className="w-full rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 text-xs text-zinc-800 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-700/80 dark:bg-zinc-900 dark:text-zinc-200"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
