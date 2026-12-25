import { useEffect, useMemo, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { diffWords } from "diff";
import {
  AlertTriangle,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Download,
  FileJson,
  FileText,
  GitBranch,
  GitCompare,
  Layers,
  Link2,
  MessageSquare,
  Sparkles,
  Terminal,
  User,
  Wrench,
} from "lucide-react";
import type {
  AtifAction,
  AtifContentPart,
  AtifStep,
  AtifTrajectory,
  ParsedAtifDocument,
} from "../lib/types";
import { getStepDataParts, getStepReasoningParts, getStepText } from "../lib/atif";
import { renderMarkdownSafe } from "../lib/markdown";
import { formatCost, formatTokens } from "../lib/store";
import { Pill, StatusPill, tagTone } from "./Badges";

export type InspectorTab = "steps" | "trajectories" | "compare" | "raw";

interface TraceInspectorProps {
  doc: ParsedAtifDocument | null;
  loading: boolean;
  error: string | null;
  activeTrajId: string;
  onSelectTrajId: (id: string) => void;
  activeTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
  expandAllCot: boolean;
  onToggleExpandAllCot: () => void;
}

export function TraceInspector({
  doc,
  loading,
  error,
  activeTrajId,
  onSelectTrajId,
  activeTab,
  onChangeTab,
  expandAllCot,
  onToggleExpandAllCot,
}: TraceInspectorProps) {
  const [copiedLink, setCopiedLink] = useState(false);
  const [renderMd, setRenderMd] = useState(true);

  const activeTraj = useMemo(() => {
    if (!doc) return null;
    return doc.trajectories[activeTrajId] || doc.trajectories[doc.trajectoryOrder[0]] || null;
  }, [doc, activeTrajId]);

  // Group child trajectories by parent_step_id for inline rendering
  const childrenByStep = useMemo(() => {
    const map = new Map<number, AtifTrajectory[]>();
    if (!doc || !activeTraj) return map;
    for (const tid of doc.trajectoryOrder) {
      const tr = doc.trajectories[tid];
      if (tr.parent_trajectory_id === activeTraj.trajectory_id && typeof tr.parent_step_id === "number") {
        const list = map.get(tr.parent_step_id) || [];
        list.push(tr);
        map.set(tr.parent_step_id, list);
      }
    }
    return map;
  }, [doc, activeTraj]);

  const copyPermalink = () => {
    navigator.clipboard.writeText(window.location.href).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1500);
  };

  const downloadAtif = () => {
    if (!doc) return;
    const blob = new Blob([doc.rawText], { type: "application/x-ndjson;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const base = (doc.sessionId || doc.sessionTitle || "trace").replace(/[^\w.-]+/g, "_");
    a.download = base.endsWith(".jsonl") || base.endsWith(".json") ? base : `${base}.atif.jsonl`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading && !doc) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-zinc-400">
        <div className="flex items-center gap-2">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-800 dark:border-zinc-700 dark:border-t-zinc-200" />
          Loading ATIF document…
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-center">
        <div className="max-w-md rounded-xl border border-rose-200 bg-rose-50/70 p-4 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
          <p className="font-semibold">Failed to load ATIF document</p>
          <p className="mt-1 font-mono opacity-80">{error}</p>
        </div>
      </div>
    );
  }

  if (!doc || !activeTraj) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-sm text-zinc-500">
        <FileText className="h-8 w-8 opacity-30" />
        <p className="font-medium text-zinc-700 dark:text-zinc-300">
          Select a trace or drop any <code className="font-mono">.atif.jsonl</code> /{" "}
          <code className="font-mono">.atif-e.jsonl</code> / <code className="font-mono">.json</code> file
        </p>
        <p className="text-xs text-zinc-400">
          Shortcuts: <kbd className="rounded border px-1 font-mono">j</kbd>/<kbd className="rounded border px-1 font-mono">k</kbd> navigate ·{" "}
          <kbd className="rounded border px-1 font-mono">/</kbd> search ·{" "}
          <kbd className="rounded border px-1 font-mono">1</kbd>–<kbd className="rounded border px-1 font-mono">4</kbd> tabs ·{" "}
          <kbd className="rounded border px-1 font-mono">c</kbd> toggle reasoning
        </p>
      </div>
    );
  }

  const fm = activeTraj.final_metrics || doc.sessionFinalMetrics;
  const allTags = Array.from(new Set([...(doc.sessionTags || []), ...(activeTraj.tags || [])]));

  return (
    <section className="flex h-full min-w-0 flex-1 flex-col bg-zinc-50/40 dark:bg-[#0b0c0e]">
      {/* Sticky Header */}
      <div className="border-b border-zinc-200/80 bg-white px-5 py-3 dark:border-zinc-800/80 dark:bg-[#0e1013]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {doc.sessionTitle}
              </h2>
              <Pill tone="neutral" className="font-mono">
                {doc.schemaVersion}
              </Pill>
              <StatusPill status={activeTraj.status} />
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
              {activeTraj.agent?.model?.name && <span>model: {activeTraj.agent.model.name}</span>}
              {activeTraj.agent?.name && <span>agent: {activeTraj.agent.name}</span>}
              {doc.sessionId && <span className="truncate opacity-75">id: {doc.sessionId}</span>}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={copyPermalink}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700/80 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              title="Copy permalink to this trace"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Link2 className="h-3.5 w-3.5" />}
              <span>{copiedLink ? "Copied" : "Copy link"}</span>
            </button>
            <button
              onClick={downloadAtif}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700/80 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              title="Download raw ATIF file"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Download</span>
            </button>
          </div>
        </div>

        {/* Multi-trajectory switcher strip (ATIF v2.0 trajectory tree) */}
        {doc.trajectoryOrder.length > 1 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-zinc-100 pt-2.5 dark:border-zinc-800/80">
            <span className="mr-1 inline-flex items-center gap-1 text-[10px] font-semibold tracking-wide text-zinc-400 uppercase">
              <GitBranch className="h-3 w-3" />
              Trajectories
            </span>
            {doc.trajectoryOrder.map((tid) => {
              const tr = doc.trajectories[tid];
              const isSelected = tid === activeTraj.trajectory_id;
              const depth = tr.trajectory_depth || (tr.parent_trajectory_id ? 1 : 0);
              return (
                <button
                  key={tid}
                  onClick={() => {
                    onSelectTrajId(tid);
                    if (activeTab === "trajectories") onChangeTab("steps");
                  }}
                  title={
                    tr.parent_trajectory_id
                      ? `Child of ${tr.parent_trajectory_id}${tr.parent_step_id ? ` @ step #${tr.parent_step_id}` : ""} (${tr.parent_reason || "subagent"})`
                      : "Root trajectory"
                  }
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    isSelected
                      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                      : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700/80 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  }`}
                >
                  {depth > 0 && <span className="opacity-50">↳</span>}
                  <span className="font-mono">{tid}</span>
                  {tr.agent?.role && (
                    <span className="opacity-65">· {tr.agent.role}</span>
                  )}
                  <span className="font-mono text-[10px] opacity-60">({tr.steps.length})</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Tabs + Metrics */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <TabButton
              active={activeTab === "steps"}
              onClick={() => onChangeTab("steps")}
              icon={<MessageSquare className="h-3.5 w-3.5" />}
              label={`Steps (${activeTraj.steps.length})`}
              kbd="1"
            />
            <TabButton
              active={activeTab === "trajectories"}
              onClick={() => onChangeTab("trajectories")}
              icon={<Layers className="h-3.5 w-3.5" />}
              label={`Metadata & Tree (${doc.trajectoryOrder.length})`}
              kbd="2"
            />
            <TabButton
              active={activeTab === "compare"}
              onClick={() => onChangeTab("compare")}
              icon={<GitCompare className="h-3.5 w-3.5" />}
              label="Compare Steps"
              kbd="3"
            />
            <TabButton
              active={activeTab === "raw"}
              onClick={() => onChangeTab("raw")}
              icon={<Code2 className="h-3.5 w-3.5" />}
              label={`Raw ATIF (${doc.rawRecords.length})`}
              kbd="4"
            />
          </div>

          <div className="flex items-center gap-3 text-[11px] text-zinc-500 dark:text-zinc-400">
            {fm && (
              <span className="font-mono">
                {fm.total_input_tokens ? `in ${formatTokens(fm.total_input_tokens)}` : ""}
                {fm.total_output_tokens ? ` · out ${formatTokens(fm.total_output_tokens)}` : ""}
                {fm.total_reasoning_tokens ? ` · CoT ${formatTokens(fm.total_reasoning_tokens)}` : ""}
                {fm.total_cost_usd ? ` · ${formatCost(fm.total_cost_usd)}` : ""}
              </span>
            )}
            {activeTab === "steps" && (
              <>
                <button
                  onClick={onToggleExpandAllCot}
                  className="rounded border border-zinc-200 px-1.5 py-0.5 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  title="Toggle all reasoning blocks (shortcut: c)"
                >
                  {expandAllCot ? "Collapse reasoning" : "Expand reasoning"}
                </button>
                <button
                  onClick={() => setRenderMd((v) => !v)}
                  className="rounded border border-zinc-200 px-1.5 py-0.5 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  {renderMd ? "Markdown" : "Plain"}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto px-5 py-4">
        <div className="mx-auto max-w-4xl space-y-4">
          {activeTab === "steps" && (
            <>
              {allTags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {allTags.map((t) => {
                    const [k] = t.split(":");
                    return (
                      <Pill key={t} tone={tagTone(k)} className="font-mono text-[10px]">
                        {t}
                      </Pill>
                    );
                  })}
                </div>
              )}

              {activeTraj.error && (
                <ErrorBanner error={activeTraj.error} title="Trajectory Error" />
              )}

              <div className="space-y-3.5">
                {activeTraj.steps.map((step) => (
                  <div key={step.step_id} className="space-y-2">
                    <StepCard
                      step={step}
                      expandCot={expandAllCot}
                      renderMd={renderMd}
                    />
                    {(childrenByStep.get(step.step_id) || []).map((child) => (
                      <InlineChildTrajectoryCard
                        key={child.trajectory_id}
                        traj={child}
                        onFocus={() => onSelectTrajId(child.trajectory_id)}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </>
          )}

          {activeTab === "trajectories" && (
            <TrajectoriesOverview doc={doc} onFocusTraj={(id) => { onSelectTrajId(id); onChangeTab("steps"); }} />
          )}

          {activeTab === "compare" && <StepCompareView doc={doc} activeTraj={activeTraj} />}

          {activeTab === "raw" && <RawAtifView records={doc.rawRecords} rawText={doc.rawText} />}
        </div>
      </div>
    </section>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
  kbd,
}: {
  active: boolean;
  onClick: () => void;
  icon: ComponentChildren;
  label: string;
  kbd: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
        active
          ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
          : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100"
      }`}
    >
      {icon}
      <span>{label}</span>
      <kbd
        className={`hidden rounded px-1 font-mono text-[10px] sm:inline ${
          active
            ? "bg-white/20 text-white dark:bg-black/15 dark:text-zinc-900"
            : "bg-zinc-100 text-zinc-400 dark:bg-zinc-800 dark:text-zinc-500"
        }`}
      >
        {kbd}
      </kbd>
    </button>
  );
}

function ErrorBanner({
  error,
  title,
}: {
  error: { code?: string; type?: string; message?: string };
  title: string;
}) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/30 dark:text-rose-200">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">
        <div className="font-semibold">
          {title}
          {error.code ? ` (${error.code})` : ""}
        </div>
        {error.message && <p className="mt-0.5 font-mono text-[11px]">{error.message}</p>}
      </div>
    </div>
  );
}

function StepCard({
  step,
  expandCot,
  renderMd,
}: {
  step: AtifStep;
  expandCot: boolean;
  renderMd: boolean;
}) {
  const isSystem = step.source === "system";
  const isUser = step.source === "user";

  const [systemOpen, setSystemOpen] = useState(false);
  const [cotOpenOverride, setCotOpenOverride] = useState<boolean | null>(null);
  const [extOpen, setExtOpen] = useState(false);
  const cotOpen = cotOpenOverride !== null ? cotOpenOverride : expandCot;

  // Reset per-step override when global toggle flips
  useEffect(() => {
    setCotOpenOverride(null);
  }, [expandCot]);

  const text = getStepText(step);
  const reasoningParts = getStepReasoningParts(step);
  const dataParts = getStepDataParts(step);
  const mediaParts = (step.content || []).filter((p) =>
    ["image", "audio", "video", "document"].includes(p.type)
  );

  if (isSystem) {
    return (
      <div className="rounded-xl border border-zinc-200/80 bg-zinc-100/60 dark:border-zinc-800 dark:bg-zinc-900/40">
        <button
          onClick={() => setSystemOpen((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-2 text-left text-xs font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
        >
          <span className="inline-flex items-center gap-2">
            <Terminal className="h-3.5 w-3.5 opacity-60" />
            <span>Step #{step.step_id} · system</span>
            <span className="font-mono text-[10px] text-zinc-400">
              ({text.length.toLocaleString()} chars)
            </span>
          </span>
          {systemOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </button>
        {systemOpen && (
          <pre className="border-t border-zinc-200/70 px-4 py-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-zinc-700 dark:border-zinc-800 dark:text-zinc-300">
            {text}
          </pre>
        )}
      </div>
    );
  }

  return (
    <article
      className={`rounded-xl border shadow-[0_1px_2px_rgba(0,0,0,0.03)] ${
        isUser
          ? "border-zinc-200/90 bg-zinc-50/80 dark:border-zinc-800 dark:bg-zinc-900/60"
          : "border-zinc-200/90 bg-white dark:border-zinc-800 dark:bg-[#111317]"
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/70 px-4 py-2 dark:border-zinc-800/80">
        <div className="flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
          {isUser ? (
            <User className="h-3.5 w-3.5 text-zinc-500" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
          )}
          <span className="font-mono">#{step.step_id}</span>
          <span>{step.source}</span>
          {step.agent_name && (
            <span className="font-mono text-[11px] font-normal text-zinc-500 dark:text-zinc-400">
              {step.agent_name}
            </span>
          )}
          {step.model?.name && (
            <Pill tone="neutral" className="font-mono text-[10px]">
              {step.model.name}
            </Pill>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-zinc-400">
          {step.metrics?.input_tokens !== undefined && (
            <span>in {formatTokens(step.metrics.input_tokens)}</span>
          )}
          {step.metrics?.output_tokens !== undefined && (
            <span>out {formatTokens(step.metrics.output_tokens)}</span>
          )}
          {step.metrics?.cache_read_tokens !== undefined && step.metrics.cache_read_tokens > 0 && (
            <span>cache {formatTokens(step.metrics.cache_read_tokens)}</span>
          )}
          {step.metrics?.reasoning_tokens !== undefined && step.metrics.reasoning_tokens > 0 && (
            <span className="text-violet-500 dark:text-violet-400">
              CoT {formatTokens(step.metrics.reasoning_tokens)}
            </span>
          )}
          {step.metrics?.duration_ms !== undefined && (
            <span>{(step.metrics.duration_ms / 1000).toFixed(2)}s</span>
          )}
          {step.metrics?.cost_usd !== undefined && step.metrics.cost_usd > 0 && (
            <span>{formatCost(step.metrics.cost_usd)}</span>
          )}
          {step.stop_reason && step.stop_reason !== "completed" && (
            <Pill tone="amber">{step.stop_reason}</Pill>
          )}
        </div>
      </div>

      <div className="space-y-3 p-4">
        {/* Compaction boundary info */}
        {step.compaction && (
          <div className="rounded-lg border border-sky-200/80 bg-sky-50/50 px-3 py-2 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200">
            <span className="font-semibold">Context Compaction</span>
            {step.compaction.trigger && <span> · trigger: {step.compaction.trigger}</span>}
            {step.compaction.tokens_before !== undefined && step.compaction.tokens_after !== undefined && (
              <span className="font-mono">
                {" "}
                ({formatTokens(step.compaction.tokens_before)} → {formatTokens(step.compaction.tokens_after)} tok)
              </span>
            )}
            {step.compaction.summary && <p className="mt-1 opacity-85">{step.compaction.summary}</p>}
          </div>
        )}

        {step.error && <ErrorBanner error={step.error} title="Step Error" />}

        {/* Reasoning parts */}
        {reasoningParts.map((r, i) => (
          <div
            key={i}
            className="rounded-lg border border-violet-200/80 bg-violet-50/40 dark:border-violet-900/60 dark:bg-violet-950/20"
          >
            <button
              onClick={() => setCotOpenOverride(!cotOpen)}
              className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium text-violet-900 dark:text-violet-200"
            >
              <span className="inline-flex items-center gap-2">
                <Brain className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                <span>Reasoning</span>
                <Pill tone="violet">{r.summarized ? "summarized" : "raw"}</Pill>
                {r.signature && <Pill tone="neutral">signed</Pill>}
                <span className="font-mono text-[10px] text-violet-600/75 dark:text-violet-300/70">
                  {r.text.length.toLocaleString()} chars
                </span>
              </span>
              {cotOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </button>
            {cotOpen && (
              <div className="max-h-[480px] overflow-y-auto border-t border-violet-200/70 px-3.5 py-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-zinc-700 dark:border-violet-900/50 dark:text-zinc-300">
                {r.text}
              </div>
            )}
          </div>
        ))}

        {/* Text content */}
        {text &&
          (renderMd ? (
            <div
              className="trace-prose text-zinc-800 dark:text-zinc-200"
              dangerouslySetInnerHTML={{ __html: renderMarkdownSafe(text) }}
            />
          ) : (
            <pre className="font-mono text-xs leading-relaxed whitespace-pre-wrap text-zinc-800 dark:text-zinc-200">
              {text}
            </pre>
          ))}

        {/* Structured data parts */}
        {dataParts.map((d, i) => (
          <div
            key={i}
            className="rounded-lg border border-zinc-200/80 bg-zinc-50/80 p-3 dark:border-zinc-800 dark:bg-zinc-900/60"
          >
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold tracking-wide text-zinc-400 uppercase">
              <FileJson className="h-3 w-3" />
              <span>Structured Data</span>
            </div>
            <pre className="max-h-96 overflow-auto font-mono text-xs leading-relaxed text-zinc-800 dark:text-zinc-200">
              {JSON.stringify(d, null, 2)}
            </pre>
          </div>
        ))}

        {/* Media parts */}
        {mediaParts.map((m, i) => (
          <MediaPartView key={i} part={m} />
        ))}

        {/* Tool / Action calls */}
        {step.actions && step.actions.length > 0 && (
          <div className="space-y-2 pt-1">
            {step.actions.map((act) => (
              <ActionCard key={act.action_id} action={act} />
            ))}
          </div>
        )}

        {/* Citations */}
        {step.citations && step.citations.length > 0 && (
          <div className="rounded-lg border border-zinc-200/70 bg-zinc-50/60 p-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-900/40">
            <div className="mb-1 text-[10px] font-semibold tracking-wide text-zinc-400 uppercase">
              Citations ({step.citations.length})
            </div>
            <ul className="space-y-1">
              {step.citations.map((c, idx) => (
                <li key={idx} className="truncate text-zinc-600 dark:text-zinc-300">
                  {c.uri && isSafeHttpUrl(c.uri) ? (
                    <a href={c.uri} target="_blank" rel="noopener noreferrer" className="underline">
                      {c.title || c.uri}
                    </a>
                  ) : (
                    <span>{c.title || c.uri || c.cited_text}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Step extensions */}
        {step.extensions && Object.keys(step.extensions).length > 0 && (
          <div className="pt-1">
            <button
              onClick={() => setExtOpen((v) => !v)}
              className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            >
              {extOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
              extensions ({Object.keys(step.extensions).join(", ")})
            </button>
            {extOpen && (
              <pre className="mt-1.5 max-h-72 overflow-auto rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 font-mono text-[11px] text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                {JSON.stringify(step.extensions, null, 2)}
              </pre>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

function ActionCard({ action }: { action: AtifAction }) {
  const [open, setOpen] = useState(true);
  const canonicalType =
    action.canonical && typeof action.canonical.type === "string" ? action.canonical.type : null;

  return (
    <div
      className={`rounded-lg border font-mono text-xs ${
        action.errored || action.error
          ? "border-rose-200/90 bg-rose-50/40 dark:border-rose-900/70 dark:bg-rose-950/20"
          : "border-zinc-200/90 bg-zinc-50/80 dark:border-zinc-800 dark:bg-zinc-900/60"
      }`}
    >
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left"
      >
        <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
          <Wrench className="h-3.5 w-3.5 text-zinc-500" />
          <span>{action.name}</span>
          {action.type && <Pill tone="neutral">{action.type}</Pill>}
          {canonicalType && <Pill tone="indigo">{canonicalType}</Pill>}
          {action.executor && <Pill tone="neutral">{action.executor}</Pill>}
          {action.approval && (
            <Pill tone={action.approval.decision === "approved" ? "emerald" : "rose"}>
              {action.approval.decision} ({action.approval.authority})
            </Pill>
          )}
          {(action.errored || action.error) && <Pill tone="rose">error</Pill>}
        </span>
        <span className="inline-flex items-center gap-2 text-[10px] text-zinc-400">
          <span>{action.action_id}</span>
          {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </span>
      </button>

      {open && (
        <div className="space-y-2 border-t border-zinc-200/70 p-3 dark:border-zinc-800">
          {action.arguments && Object.keys(action.arguments).length > 0 && (
            <div>
              <div className="mb-1 text-[10px] text-zinc-400 uppercase">Arguments</div>
              <pre className="max-h-64 overflow-auto text-[11px] text-zinc-700 dark:text-zinc-300">
                {JSON.stringify(action.arguments, null, 2)}
              </pre>
            </div>
          )}
          {action.error && <ErrorBanner error={action.error} title="Action Error" />}
          {action.output && action.output.length > 0 && (
            <div>
              <div className="mb-1 text-[10px] text-zinc-400 uppercase">Output</div>
              <div className="space-y-1.5">
                {action.output.map((o, idx) => (
                  <pre
                    key={idx}
                    className="max-h-80 overflow-auto rounded border border-zinc-200/70 bg-white p-2 text-[11px] whitespace-pre-wrap text-zinc-700 dark:border-zinc-800 dark:bg-[#0e1013] dark:text-zinc-300"
                  >
                    {o.text ?? (o.data ? JSON.stringify(o.data, null, 2) : JSON.stringify(o, null, 2))}
                  </pre>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const SAFE_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

function isSafeHttpUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

function MediaPartView({ part }: { part: AtifContentPart }) {
  const src = part.source;
  const imgSrc =
    part.type === "image" && src?.data && src?.media_type && SAFE_IMAGE_TYPES.has(src.media_type)
      ? `data:${src.media_type};base64,${src.data}`
      : part.type === "image" && isSafeHttpUrl(src?.uri)
        ? src!.uri!
        : null;

  if (imgSrc) {
    return (
      <div className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
        <img src={imgSrc} alt="ATIF media" referrerPolicy="no-referrer" className="max-h-96 w-auto object-contain" />
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-zinc-200/80 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
      [{part.type}] {src?.uri || src?.path || src?.media_type || "media attachment"}
    </div>
  );
}

function InlineChildTrajectoryCard({
  traj,
  onFocus,
}: {
  traj: AtifTrajectory;
  onFocus: () => void;
}) {
  const [open, setOpen] = useState(false);
  const lastAgent = [...traj.steps].reverse().find((s) => s.source === "agent");
  const dataParts = getStepDataParts(lastAgent);
  const lastText = getStepText(lastAgent);

  return (
    <div className="ml-4 rounded-xl border border-zinc-200/80 bg-white/80 dark:border-zinc-800/90 dark:bg-[#101216]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2">
        <button
          onClick={() => setOpen((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs font-medium text-zinc-700 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white"
        >
          {open ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
          <GitBranch className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          <span className="truncate font-semibold">{traj.title || traj.trajectory_id}</span>
          <Pill tone="neutral" className="font-mono text-[10px]">
            {traj.trajectory_id}
          </Pill>
          {traj.agent?.role && <Pill tone="indigo">{traj.agent.role}</Pill>}
          {traj.agent?.model?.name && (
            <span className="hidden truncate font-mono text-[10px] text-zinc-400 sm:inline">
              {traj.agent.model.name}
            </span>
          )}
        </button>

        <button
          onClick={onFocus}
          className="shrink-0 text-[11px] font-medium text-zinc-500 underline decoration-zinc-300 underline-offset-2 hover:text-zinc-900 dark:text-zinc-400 dark:decoration-zinc-700 dark:hover:text-zinc-100"
        >
          Open ({traj.steps.length} steps) →
        </button>
      </div>

      {open && (
        <div className="space-y-2 border-t border-zinc-100 px-3.5 py-3 dark:border-zinc-800/80">
          {dataParts.length > 0 ? (
            dataParts.map((d, i) => (
              <pre
                key={i}
                className="max-h-72 overflow-auto rounded-lg border border-zinc-200/70 bg-zinc-50 p-2.5 font-mono text-[11px] leading-relaxed text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-200"
              >
                {JSON.stringify(d, null, 2)}
              </pre>
            ))
          ) : (
            <pre className="max-h-72 overflow-auto font-mono text-[11px] whitespace-pre-wrap text-zinc-700 dark:text-zinc-300">
              {lastText || "(no agent output)"}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

function TrajectoriesOverview({
  doc,
  onFocusTraj,
}: {
  doc: ParsedAtifDocument;
  onFocusTraj: (id: string) => void;
}) {
  return (
    <div className="space-y-3">
      {/* Session metadata */}
      <div className="rounded-xl border border-zinc-200/90 bg-white p-4 dark:border-zinc-800 dark:bg-[#111317]">
        <div className="mb-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
          Session Metadata
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-3">
          <MetaPair k="schema_version" v={doc.schemaVersion} />
          <MetaPair k="document_type" v={doc.documentType} />
          <MetaPair k="session_id" v={doc.sessionId || "—"} />
          <MetaPair k="create_time" v={doc.createTime || "—"} />
          <MetaPair k="trajectories" v={String(doc.trajectoryOrder.length)} />
          <MetaPair k="records" v={String(doc.rawRecords.length)} />
        </dl>
        {doc.sessionExtensions && Object.keys(doc.sessionExtensions).length > 0 && (
          <div className="mt-3 border-t border-zinc-100 pt-3 dark:border-zinc-800">
            <div className="mb-1 text-[10px] font-semibold tracking-wide text-zinc-400 uppercase">
              Session Extensions
            </div>
            <pre className="max-h-64 overflow-auto rounded-lg bg-zinc-50 p-2.5 font-mono text-[11px] text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
              {JSON.stringify(doc.sessionExtensions, null, 2)}
            </pre>
          </div>
        )}
      </div>

      {/* Trajectory tree cards */}
      {doc.trajectoryOrder.map((tid) => {
        const tr = doc.trajectories[tid];
        const depth = tr.trajectory_depth || (tr.parent_trajectory_id ? 1 : 0);
        return (
          <div
            key={tid}
            style={{ marginLeft: `${Math.min(depth, 4) * 16}px` }}
            className="rounded-xl border border-zinc-200/90 bg-white p-4 dark:border-zinc-800 dark:bg-[#111317]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {tid}
                </span>
                {tr.title && (
                  <span className="text-xs text-zinc-600 dark:text-zinc-300">{tr.title}</span>
                )}
                <StatusPill status={tr.status} />
                {tr.agent?.role && <Pill tone="indigo">{tr.agent.role}</Pill>}
              </div>
              <button
                onClick={() => onFocusTraj(tid)}
                className="rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                View {tr.steps.length} steps →
              </button>
            </div>

            <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-4">
              <MetaPair k="agent" v={tr.agent?.name || "—"} />
              <MetaPair k="model" v={tr.agent?.model?.name || "—"} />
              <MetaPair
                k="parent"
                v={
                  tr.parent_trajectory_id
                    ? `${tr.parent_trajectory_id}${tr.parent_step_id ? ` #${tr.parent_step_id}` : ""}`
                    : "root"
                }
              />
              <MetaPair
                k="tokens"
                v={
                  tr.final_metrics?.total_input_tokens || tr.final_metrics?.total_output_tokens
                    ? `${formatTokens(tr.final_metrics.total_input_tokens)} in / ${formatTokens(tr.final_metrics.total_output_tokens)} out`
                    : "—"
                }
              />
            </dl>

            {tr.agent?.tools && tr.agent.tools.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1">
                {tr.agent.tools.map((tool) => (
                  <Pill key={tool.name} tone="neutral" className="font-mono text-[10px]">
                    {tool.name}
                  </Pill>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function MetaPair({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-0">
      <dt className="font-mono text-[10px] text-zinc-400">{k}</dt>
      <dd className="truncate font-mono text-xs text-zinc-800 dark:text-zinc-200" title={v}>
        {v}
      </dd>
    </div>
  );
}

function StepCompareView({
  doc,
  activeTraj,
}: {
  doc: ParsedAtifDocument;
  activeTraj: AtifTrajectory;
}) {
  const allStepOptions = useMemo(() => {
    const opts: { key: string; label: string; text: string; source: string }[] = [];
    for (const tid of doc.trajectoryOrder) {
      const tr = doc.trajectories[tid];
      for (const s of tr.steps) {
        const txt = getStepText(s);
        if (!txt) continue;
        opts.push({
          key: `${tid}:${s.step_id}`,
          label: `${tid} · #${s.step_id} (${s.source})`,
          text: txt,
          source: s.source,
        });
      }
    }
    return opts;
  }, [doc]);

  const defaults = useMemo(() => {
    const agentOpts = allStepOptions.filter(
      (o) => o.key.startsWith(`${activeTraj.trajectory_id}:`) && o.source === "agent"
    );
    if (agentOpts.length >= 2) {
      return [agentOpts[0].key, agentOpts[agentOpts.length - 1].key];
    }
    return [allStepOptions[0]?.key || "", allStepOptions[1]?.key || allStepOptions[0]?.key || ""];
  }, [allStepOptions, activeTraj]);

  const [leftKey, setLeftKey] = useState(defaults[0]);
  const [rightKey, setRightKey] = useState(defaults[1]);
  const [mode, setMode] = useState<"side" | "inline">("side");

  useEffect(() => {
    setLeftKey(defaults[0]);
    setRightKey(defaults[1]);
  }, [defaults]);

  const left = allStepOptions.find((o) => o.key === leftKey);
  const right = allStepOptions.find((o) => o.key === rightKey);

  const parts = useMemo(() => {
    if (mode !== "inline" || !left || !right) return [];
    return diffWords(left.text, right.text);
  }, [left, right, mode]);

  if (allStepOptions.length < 2) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-white p-6 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:bg-[#111317]">
        At least two text steps are required to compare.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200/90 bg-white px-4 py-2.5 dark:border-zinc-800 dark:bg-[#111317]">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={leftKey}
            onChange={(e) => setLeftKey((e.target as HTMLSelectElement).value)}
            className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-900"
          >
            {allStepOptions.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </select>
          <span className="text-zinc-400">vs</span>
          <select
            value={rightKey}
            onChange={(e) => setRightKey((e.target as HTMLSelectElement).value)}
            className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-900"
          >
            {allStepOptions.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-zinc-100 p-0.5 text-xs dark:bg-zinc-800">
          <button
            onClick={() => setMode("side")}
            className={`rounded-md px-2 py-0.5 font-medium ${
              mode === "side"
                ? "bg-white text-zinc-900 shadow-xs dark:bg-zinc-700 dark:text-zinc-100"
                : "text-zinc-500 dark:text-zinc-400"
            }`}
          >
            Side-by-side
          </button>
          <button
            onClick={() => setMode("inline")}
            className={`rounded-md px-2 py-0.5 font-medium ${
              mode === "inline"
                ? "bg-white text-zinc-900 shadow-xs dark:bg-zinc-700 dark:text-zinc-100"
                : "text-zinc-500 dark:text-zinc-400"
            }`}
          >
            Word diff
          </button>
        </div>
      </div>

      {mode === "side" && left && right ? (
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="rounded-xl border border-zinc-200/90 bg-white p-4 dark:border-zinc-800 dark:bg-[#111317]">
            <div className="mb-2 flex items-center justify-between border-b border-zinc-100 pb-1.5 font-mono text-xs font-semibold text-zinc-500 dark:border-zinc-800">
              <span>{left.label}</span>
              <span className="text-[11px]">{left.text.length.toLocaleString()} chars</span>
            </div>
            <div
              className="trace-prose text-zinc-800 dark:text-zinc-200"
              dangerouslySetInnerHTML={{ __html: renderMarkdownSafe(left.text) }}
            />
          </div>
          <div className="rounded-xl border border-zinc-200/90 bg-white p-4 dark:border-zinc-800 dark:bg-[#111317]">
            <div className="mb-2 flex items-center justify-between border-b border-zinc-100 pb-1.5 font-mono text-xs font-semibold text-zinc-500 dark:border-zinc-800">
              <span>{right.label}</span>
              <span className="text-[11px]">{right.text.length.toLocaleString()} chars</span>
            </div>
            <div
              className="trace-prose text-zinc-800 dark:text-zinc-200"
              dangerouslySetInnerHTML={{ __html: renderMarkdownSafe(right.text) }}
            />
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-zinc-200/90 bg-white p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap dark:border-zinc-800 dark:bg-[#111317]">
          {parts.map((part, idx) => (
            <span
              key={idx}
              className={
                part.added
                  ? "rounded bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200"
                  : part.removed
                    ? "rounded bg-rose-100 text-rose-900 line-through opacity-75 dark:bg-rose-950/70 dark:text-rose-200"
                    : "text-zinc-700 dark:text-zinc-300"
              }
            >
              {part.value}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function RawAtifView({
  records,
  rawText,
}: {
  records: Record<string, unknown>[];
  rawText: string;
}) {
  const [copied, setCopied] = useState(false);
  const [typeFilter, setTypeFilter] = useState("all");

  const types = useMemo(() => {
    const s = new Set<string>();
    for (const r of records) s.add(String(r.type || "record"));
    return Array.from(s);
  }, [records]);

  const visible = useMemo(
    () =>
      typeFilter === "all"
        ? records.map((r, i) => ({ r, i }))
        : records.map((r, i) => ({ r, i })).filter(({ r }) => String(r.type || "record") === typeFilter),
    [records, typeFilter]
  );

  const copyAll = () => {
    navigator.clipboard.writeText(rawText).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          <button
            onClick={() => setTypeFilter("all")}
            className={`rounded-md px-2 py-0.5 font-mono text-[11px] ${
              typeFilter === "all"
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
            }`}
          >
            all ({records.length})
          </button>
          {types.map((t) => (
            <button
              key={t}
              onClick={() => setTypeFilter(t)}
              className={`rounded-md px-2 py-0.5 font-mono text-[11px] ${
                typeFilter === t
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <button
          onClick={copyAll}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : `Copy raw (${(rawText.length / 1024).toFixed(1)} KB)`}
        </button>
      </div>
      {visible.map(({ r, i }) => (
        <RawRecordRow key={i} index={i + 1} rec={r} />
      ))}
    </div>
  );
}

function RawRecordRow({ index, rec }: { index: number; rec: Record<string, unknown> }) {
  const [open, setOpen] = useState(index <= 3);
  const type = String(rec.type || "record");
  const tid = rec.trajectory_id ? String(rec.trajectory_id) : "";
  const stepObj = rec.step as Record<string, unknown> | undefined;
  const tone =
    type === "meta"
      ? "violet"
      : type === "session"
        ? "blue"
        : type === "trajectory"
          ? "amber"
          : type === "event"
            ? "indigo"
            : "neutral";

  return (
    <div className="rounded-lg border border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-[#111317]">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-xs"
      >
        <span className="flex items-center gap-2">
          <span className="font-mono text-[10px] text-zinc-400">L{index}</span>
          <Pill tone={tone} className="font-mono">
            {type}
          </Pill>
          {tid && <span className="font-mono text-zinc-600 dark:text-zinc-300">{tid}</span>}
          {stepObj?.step_id !== undefined && (
            <span className="font-mono text-zinc-400">
              step #{String(stepObj.step_id)} ({String(stepObj.source || "")})
            </span>
          )}
        </span>
        {open ? <ChevronDown className="h-3.5 w-3.5 text-zinc-400" /> : <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />}
      </button>
      {open && (
        <pre className="max-h-96 overflow-auto border-t border-zinc-100 p-3 font-mono text-[11px] leading-relaxed text-zinc-700 dark:border-zinc-800 dark:text-zinc-300">
          {JSON.stringify(rec, null, 2)}
        </pre>
      )}
    </div>
  );
}
