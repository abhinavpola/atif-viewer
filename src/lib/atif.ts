import type {
  AtifAction,
  AtifContentPart,
  AtifFinalMetrics,
  AtifStep,
  AtifTrajectory,
  ParsedAtifDocument,
  TraceCatalogItem,
} from "./types";

function inferContentPart(raw: Record<string, unknown>): AtifContentPart {
  if (typeof raw.type === "string") {
    return raw as unknown as AtifContentPart;
  }
  if (typeof raw.text === "string") return { type: "text", text: raw.text };
  if (raw.reasoning && typeof raw.reasoning === "object") {
    return { type: "reasoning", reasoning: raw.reasoning as AtifContentPart["reasoning"] };
  }
  if (raw.data && typeof raw.data === "object") {
    return { type: "data", data: raw.data as Record<string, unknown> };
  }
  if (typeof raw.action_id === "string") {
    return { type: "action", action_id: raw.action_id };
  }
  return { type: "text", text: JSON.stringify(raw) };
}

/**
 * Parse ATIF v2.0 consolidated trajectories (.atif.jsonl),
 * ATIF v2.0 event streams (.atif-e.jsonl), and legacy ATIF v1.x (.json).
 */
export function parseAtifText(rawText: string, filename?: string): ParsedAtifDocument {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error("Empty ATIF document");
  }

  // Detect single-object legacy ATIF v1.x JSON
  if (trimmed.startsWith("{") && !trimmed.includes("\n{")) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      if (
        (typeof obj.schema_version === "string" && obj.schema_version.startsWith("ATIF-v1")) ||
        (Array.isArray(obj.steps) && !obj.type)
      ) {
        return parseLegacyAtifV1(obj, rawText, filename);
      }
    } catch {
      // Fall through to NDJSON parser
    }
  }

  const lines = trimmed.split(/\r?\n/);
  const rawRecords: Record<string, unknown>[] = [];
  let schemaVersion = "ATIF-v2.0";
  let documentType = "trajectories";
  let createTime: string | undefined;
  let sessionId: string | undefined;
  let sessionTitle: string | undefined;
  let sessionTags: string[] = [];
  let sessionFinalMetrics: AtifFinalMetrics | undefined;
  let sessionExtensions: Record<string, unknown> | undefined;

  const trajectories: Record<string, AtifTrajectory> = {};
  const trajectoryOrder: string[] = [];

  const ensureTraj = (tid: string): AtifTrajectory => {
    if (!trajectories[tid]) {
      trajectoryOrder.push(tid);
      trajectories[tid] = { trajectory_id: tid, steps: [] };
    }
    return trajectories[tid];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const rec = JSON.parse(line) as Record<string, unknown>;
    rawRecords.push(rec);

    const type = rec.type as string;
    if (type === "meta") {
      const m = (rec.meta || {}) as Record<string, unknown>;
      if (typeof m.schema_version === "string") schemaVersion = m.schema_version;
      if (typeof m.document_type === "string") documentType = m.document_type;
      if (typeof m.create_time === "string") createTime = m.create_time;
    } else if (type === "session") {
      sessionId = rec.session_id as string;
      const s = (rec.session || {}) as Record<string, unknown>;
      if (typeof s.title === "string") sessionTitle = s.title;
      if (Array.isArray(s.tags)) sessionTags = s.tags.map(String);
      if (s.final_metrics && typeof s.final_metrics === "object") {
        sessionFinalMetrics = s.final_metrics as AtifFinalMetrics;
      }
      if (s.extensions && typeof s.extensions === "object") {
        sessionExtensions = s.extensions as Record<string, unknown>;
      }
    } else if (type === "trajectory") {
      const tid = String(rec.trajectory_id || "root");
      const t = (rec.trajectory || {}) as Record<string, unknown>;
      const prev = ensureTraj(tid);
      trajectories[tid] = {
        ...prev,
        ...(t as Partial<AtifTrajectory>),
        trajectory_id: tid,
        steps: prev.steps,
      };
    } else if (type === "step") {
      const tid = String(rec.trajectory_id || "root");
      const traj = ensureTraj(tid);
      const step = rec.step as AtifStep;
      if (Array.isArray(step.content)) {
        step.content = step.content.map((p) => inferContentPart(p as unknown as Record<string, unknown>));
      }
      traj.steps.push(step);
    } else if (type === "event") {
      // Consolidate ATIF v2.0 EventRecord (.atif-e.jsonl) on the fly
      const ev = (rec.event || {}) as Record<string, unknown>;
      if (ev.session && typeof ev.session === "object") {
        sessionId = (rec.session_id as string) || sessionId;
        const sp = ev.session as Record<string, unknown>;
        if (typeof sp.title === "string") sessionTitle = sp.title;
        if (Array.isArray(sp.tags)) sessionTags = sp.tags.map(String);
        if (sp.final_metrics) sessionFinalMetrics = sp.final_metrics as AtifFinalMetrics;
        if (sp.extensions) sessionExtensions = { ...(sessionExtensions || {}), ...(sp.extensions as Record<string, unknown>) };
      } else if (ev.trajectory && typeof ev.trajectory === "object") {
        const tid = String(rec.trajectory_id || "root");
        const prev = ensureTraj(tid);
        trajectories[tid] = {
          ...prev,
          ...(ev.trajectory as Partial<AtifTrajectory>),
          trajectory_id: tid,
          steps: prev.steps,
        };
      } else if (ev.step && typeof ev.step === "object") {
        const tid = String(rec.trajectory_id || "root");
        const traj = ensureTraj(tid);
        const st = ev.step as Record<string, unknown>;
        const stepId = typeof st.step_id === "number" ? st.step_id : traj.steps.length + 1;
        const content = Array.isArray(st.content)
          ? (st.content as Record<string, unknown>[]).map(inferContentPart)
          : undefined;
        const actions = Array.isArray(st.actions) ? (st.actions as AtifAction[]) : undefined;
        traj.steps.push({
          ...(st as unknown as AtifStep),
          step_id: stepId,
          start_time: (st.start_time as string) || (ev.timestamp as string),
          content,
          actions,
        });
      } else if (ev.action && typeof ev.action === "object") {
        const tid = String(rec.trajectory_id || "root");
        const traj = ensureTraj(tid);
        const act = ev.action as AtifAction;
        // Attach or merge into latest step containing this action_id
        let merged = false;
        for (let s = traj.steps.length - 1; s >= 0; s--) {
          const existing = traj.steps[s].actions?.find((a) => a.action_id === act.action_id);
          if (existing) {
            Object.assign(existing, act, {
              output: [...(existing.output || []), ...(act.output || [])],
            });
            merged = true;
            break;
          }
        }
        if (!merged && traj.steps.length > 0) {
          const last = traj.steps[traj.steps.length - 1];
          last.actions = [...(last.actions || []), act];
        }
      }
    }
  }

  for (const tid of trajectoryOrder) {
    trajectories[tid].steps.sort((a, b) => a.step_id - b.step_id);
  }

  return {
    schemaVersion,
    documentType,
    createTime,
    sessionId,
    sessionTitle: sessionTitle || trajectories[trajectoryOrder[0]]?.title || filename || sessionId || "ATIF Trace",
    sessionTags,
    sessionFinalMetrics,
    sessionExtensions,
    trajectories,
    trajectoryOrder,
    rawRecords,
    rawText,
  };
}

function parseLegacyAtifV1(
  obj: Record<string, unknown>,
  rawText: string,
  filename?: string
): ParsedAtifDocument {
  const agent = (obj.agent || {}) as Record<string, unknown>;
  const rawSteps = (obj.steps || []) as Record<string, unknown>[];
  const steps: AtifStep[] = rawSteps.map((s, idx) => {
    const content: AtifContentPart[] = [];
    if (typeof s.reasoning_content === "string" && s.reasoning_content.trim()) {
      content.push({ type: "reasoning", reasoning: { text: s.reasoning_content } });
    }
    if (typeof s.message === "string" && s.message.length > 0) {
      content.push({ type: "text", text: s.message });
    }

    const obs = (s.observation || {}) as Record<string, unknown>;
    const obsResults = Array.isArray(obs.results) ? (obs.results as Record<string, unknown>[]) : [];
    const obsByCallId = new Map<string, AtifContentPart[]>();
    for (const r of obsResults) {
      const cid = String(r.source_call_id || "");
      const txt = typeof r.content === "string" ? r.content : JSON.stringify(r.content ?? "");
      const arr = obsByCallId.get(cid) || [];
      arr.push({ type: "text", text: txt });
      obsByCallId.set(cid, arr);
    }

    const actions: AtifAction[] | undefined = Array.isArray(s.tool_calls)
      ? (s.tool_calls as Record<string, unknown>[]).map((tc, j) => {
          const id = String(tc.tool_call_id || `tc_${j}`);
          return {
            action_id: id,
            name: String(tc.function_name || "tool"),
            type: "tool",
            arguments: (tc.arguments as Record<string, unknown>) || {},
            output: obsByCallId.get(id),
          };
        })
      : undefined;

    if (!actions?.length && obsResults.length > 0) {
      for (const r of obsResults) {
        const txt = typeof r.content === "string" ? r.content : JSON.stringify(r.content ?? "");
        content.push({ type: "text", text: txt });
      }
    }

    const m = (s.metrics || {}) as Record<string, unknown>;
    return {
      step_id: typeof s.step_id === "number" ? s.step_id : idx + 1,
      source: (s.source as "system" | "user" | "agent") || "agent",
      start_time: typeof s.timestamp === "string" ? s.timestamp : undefined,
      model: typeof s.model_name === "string" ? { name: s.model_name } : undefined,
      content,
      actions,
      metrics: Object.keys(m).length
        ? {
            input_tokens: typeof m.prompt_tokens === "number" ? m.prompt_tokens : undefined,
            output_tokens: typeof m.completion_tokens === "number" ? m.completion_tokens : undefined,
            cache_read_tokens: typeof m.cached_tokens === "number" ? m.cached_tokens : undefined,
            cost_usd: typeof m.cost_usd === "number" ? m.cost_usd : undefined,
          }
        : undefined,
    };
  });

  const fmRaw = (obj.final_metrics || {}) as Record<string, unknown>;
  const finalMetrics: AtifFinalMetrics | undefined = Object.keys(fmRaw).length
    ? {
        total_input_tokens: typeof fmRaw.total_prompt_tokens === "number" ? fmRaw.total_prompt_tokens : undefined,
        total_output_tokens: typeof fmRaw.total_completion_tokens === "number" ? fmRaw.total_completion_tokens : undefined,
        total_cache_read_tokens: typeof fmRaw.total_cached_tokens === "number" ? fmRaw.total_cached_tokens : undefined,
        total_cost_usd: typeof fmRaw.total_cost_usd === "number" ? fmRaw.total_cost_usd : undefined,
        total_steps: typeof fmRaw.total_steps === "number" ? fmRaw.total_steps : steps.length,
      }
    : { total_steps: steps.length };

  const tid = "root";
  const traj: AtifTrajectory = {
    trajectory_id: tid,
    trajectory_depth: 0,
    title: filename || String(obj.session_id || "ATIF v1 Trajectory"),
    status: "completed",
    agent: {
      name: String(agent.name || "agent"),
      version: typeof agent.version === "string" ? agent.version : undefined,
      model: typeof agent.model_name === "string" ? { name: agent.model_name } : undefined,
    },
    step_count: steps.length,
    final_metrics: finalMetrics,
    steps,
  };

  return {
    schemaVersion: String(obj.schema_version || "ATIF-v1"),
    documentType: "trajectories",
    sessionId: String(obj.session_id || filename || "legacy-atif"),
    sessionTitle: filename || String(obj.session_id || "ATIF v1 Trace"),
    sessionTags: [],
    sessionFinalMetrics: finalMetrics,
    trajectories: { [tid]: traj },
    trajectoryOrder: [tid],
    rawRecords: [obj],
    rawText,
  };
}

export function docToCatalogItem(doc: ParsedAtifDocument, id: string, filename?: string): TraceCatalogItem {
  const root = doc.trajectories[doc.trajectoryOrder[0]];
  const fm = root?.final_metrics || doc.sessionFinalMetrics;
  const tags = Array.from(new Set([...(doc.sessionTags || []), ...(root?.tags || [])]));
  const firstUser = root?.steps.find((s) => s.source === "user");
  const preview = getStepText(firstUser).slice(0, 160);
  const item: TraceCatalogItem = {
    id,
    path: `local://${id}`,
    title: doc.sessionTitle || filename || id,
    schema_version: doc.schemaVersion,
    model: root?.agent?.model?.name || root?.steps.find((s) => s.model?.name)?.model?.name || "unknown",
    agent: root?.agent?.name || "agent",
    status: root?.status || "completed",
    steps: root?.steps.length ?? 0,
    children: Math.max(0, doc.trajectoryOrder.length - 1),
    input_tokens: fm?.total_input_tokens,
    output_tokens: fm?.total_output_tokens,
    reasoning_tokens: fm?.total_reasoning_tokens,
    cost_usd: fm?.total_cost_usd,
    tags,
    preview,
    _localDoc: doc,
  };
  hydrateCatalogItem(item);
  return item;
}

export function hydrateCatalogItem(item: TraceCatalogItem): void {
  const tagMap: Record<string, string[]> = {};
  for (const t of item.tags || []) {
    const idx = t.indexOf(":");
    if (idx > 0 && idx < t.length - 1) {
      const k = t.slice(0, idx);
      const v = t.slice(idx + 1);
      (tagMap[k] ||= []).push(v);
    } else {
      (tagMap["tag"] ||= []).push(t);
    }
  }
  item._tagMap = tagMap;
  item._haystack = `${item.id} ${item.title} ${item.model} ${item.agent} ${item.status} ${(item.tags || []).join(" ")} ${item.preview || ""}`.toLowerCase();
}

export function getStepText(step?: AtifStep): string {
  if (!step?.content) return "";
  return step.content
    .filter((p) => p.type === "text" && typeof p.text === "string")
    .map((p) => p.text!)
    .join("\n\n");
}

export function getStepReasoningParts(step?: AtifStep): { text: string; summarized: boolean; signature?: string }[] {
  if (!step?.content) return [];
  return step.content
    .filter((p) => p.type === "reasoning" && p.reasoning?.text)
    .map((p) => ({
      text: p.reasoning!.text!,
      summarized: Boolean(p.reasoning!.summarized),
      signature: p.reasoning!.signature,
    }));
}

export function getStepDataParts(step?: AtifStep): Record<string, unknown>[] {
  if (!step?.content) return [];
  return step.content
    .filter((p) => p.type === "data" && p.data)
    .map((p) => p.data!);
}
