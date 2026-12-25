import { useMemo } from "preact/hooks";
import type { TraceCatalogItem } from "../lib/types";
import { formatCost, formatTokens } from "../lib/store";

export function StatsStrip({ items, total }: { items: TraceCatalogItem[]; total: number }) {
  const stats = useMemo(() => {
    let steps = 0;
    let children = 0;
    let inTok = 0;
    let outTok = 0;
    let rTok = 0;
    let cost = 0;
    const models = new Set<string>();

    for (const t of items) {
      steps += t.steps || 0;
      children += t.children || 0;
      inTok += t.input_tokens || 0;
      outTok += t.output_tokens || 0;
      rTok += t.reasoning_tokens || 0;
      cost += t.cost_usd || 0;
      if (t.model) models.add(t.model);
    }
    return { n: items.length, steps, children, inTok, outTok, rTok, cost, modelCount: models.size };
  }, [items]);

  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-zinc-200/80 bg-zinc-50/80 px-4 py-1.5 text-xs dark:border-zinc-800/80 dark:bg-zinc-900/50">
      <div className="flex items-baseline gap-1.5">
        <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
          {stats.n.toLocaleString()}
        </span>
        <span className="text-zinc-500 dark:text-zinc-400">
          / {total.toLocaleString()} traces
        </span>
      </div>

      <div className="h-3.5 w-px bg-zinc-200 dark:bg-zinc-800" />

      <Metric label="Models" value={String(stats.modelCount)} />
      <Metric label="Steps" value={stats.steps.toLocaleString()} />
      {stats.children > 0 && <Metric label="Sub-trajectories" value={stats.children.toLocaleString()} />}
      {stats.inTok > 0 && <Metric label="Input tok" value={formatTokens(stats.inTok)} />}
      {stats.outTok > 0 && <Metric label="Output tok" value={formatTokens(stats.outTok)} />}
      {stats.rTok > 0 && (
        <Metric
          label="Reasoning tok"
          value={formatTokens(stats.rTok)}
          accent="text-violet-600 dark:text-violet-400"
        />
      )}
      {stats.cost > 0 && <Metric label="Cost" value={formatCost(stats.cost)} />}
    </div>
  );
}

function Metric({
  label,
  value,
  accent = "text-zinc-800 dark:text-zinc-200",
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="flex items-baseline gap-1.5">
      <span className="text-zinc-500 dark:text-zinc-400">{label}</span>
      <span className={`font-mono font-semibold ${accent}`}>{value}</span>
    </div>
  );
}
