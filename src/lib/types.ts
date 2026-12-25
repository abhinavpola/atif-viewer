export interface DatasetCatalogEntry {
  id: string;
  title: string;
  description?: string;
  link?: string;
  index_path: string;
  count: number;
  isLocal?: boolean;
}

export interface RootCatalog {
  schema: string;
  generated_at?: string;
  datasets: DatasetCatalogEntry[];
}

export interface TraceCatalogItem {
  id: string;
  path: string;
  title: string;
  schema_version: string;
  model: string;
  agent: string;
  status: string;
  steps: number;
  children: number;
  input_tokens?: number;
  output_tokens?: number;
  reasoning_tokens?: number;
  cost_usd?: number;
  tags: string[];
  preview?: string;
  // Client-computed helpers
  _haystack?: string;
  _tagMap?: Record<string, string[]>;
  _localDoc?: ParsedAtifDocument;
}

export interface DatasetIndex {
  schema: string;
  id: string;
  title: string;
  description?: string;
  link?: string;
  generated_at?: string;
  traces: TraceCatalogItem[];
}

export interface AtifMediaSource {
  type?: string;
  media_type?: string;
  uri?: string;
  path?: string;
  data?: string;
}

export interface AtifContentPart {
  type: "text" | "reasoning" | "data" | "action" | "image" | "audio" | "video" | "document";
  text?: string;
  reasoning?: {
    text?: string;
    summarized?: boolean;
    signature?: string;
  };
  data?: Record<string, unknown>;
  source?: AtifMediaSource;
  action_id?: string;
  extensions?: Record<string, unknown>;
}

export interface AtifStepMetrics {
  input_tokens?: number;
  output_tokens?: number;
  cache_read_tokens?: number;
  cache_write_tokens?: number;
  reasoning_tokens?: number;
  cost_usd?: number;
  cost_source?: string;
  duration_ms?: number;
  time_to_first_token_ms?: number;
  retry_count?: number;
  response_id?: string;
}

export interface AtifErrorInfo {
  code?: string;
  type?: string;
  message?: string;
  recoverable?: boolean;
  details?: Record<string, unknown>;
}

export interface AtifApprovalInfo {
  decision: "approved" | "rejected" | "timeout";
  authority: "user" | "agent" | "policy";
  reason?: string;
  reviewer?: string;
}

export interface AtifAction {
  action_id: string;
  name: string;
  type?: string;
  executor?: string;
  environment_name?: string;
  parent_action_id?: string;
  uri?: string;
  arguments?: Record<string, unknown>;
  approval?: AtifApprovalInfo;
  output?: AtifContentPart[];
  canonical?: Record<string, unknown>;
  errored?: boolean;
  error?: AtifErrorInfo;
  metrics?: AtifStepMetrics;
  start_time?: string;
  end_time?: string;
  extensions?: Record<string, unknown>;
}

export interface AtifCitation {
  uri?: string;
  title?: string;
  cited_text?: string;
}

export interface AtifCompactionInfo {
  trigger?: string;
  boundary?: string;
  summary?: string;
  tokens_before?: number;
  tokens_after?: number;
  step_id_start?: number;
  step_id_end?: number;
}

export interface AtifStep {
  step_id: number;
  source: "system" | "user" | "agent";
  agent_name?: string;
  start_time?: string;
  end_time?: string;
  model?: {
    name?: string;
    provider?: string;
    version?: string;
    reasoning_effort?: string;
  };
  compaction?: AtifCompactionInfo;
  content?: AtifContentPart[];
  actions?: AtifAction[];
  citations?: AtifCitation[];
  error?: AtifErrorInfo;
  stop_reason?: string;
  metrics?: AtifStepMetrics;
  extensions?: Record<string, unknown>;
}

export interface AtifAgentMetadata {
  name: string;
  version?: string;
  role?: string;
  model?: {
    name?: string;
    provider?: string;
    version?: string;
    reasoning_effort?: string;
    parameters?: Record<string, unknown>;
  };
  system_instructions?: string;
  tools?: { name: string; description?: string }[];
  mcp_servers?: { name: string; transport?: string; uri?: string }[];
  skills?: { name: string; description?: string }[];
  subagents?: { name: string; description?: string; model_name?: string }[];
  extensions?: Record<string, unknown>;
}

export interface AtifFinalMetrics {
  total_input_tokens?: number;
  total_output_tokens?: number;
  total_cache_read_tokens?: number;
  total_cache_write_tokens?: number;
  total_reasoning_tokens?: number;
  total_cost_usd?: number;
  total_steps?: number;
  total_llm_calls?: number;
  total_duration_ms?: number;
}

export interface AtifTrajectory {
  trajectory_id: string;
  parent_trajectory_id?: string;
  parent_reason?: string;
  parent_step_id?: number;
  child_trajectory_ids?: string[];
  ancestor_trajectory_ids?: string[];
  trajectory_depth?: number;
  title?: string;
  status?: string;
  error?: AtifErrorInfo;
  start_time?: string;
  end_time?: string;
  agent?: AtifAgentMetadata;
  environments?: Record<string, unknown>[];
  step_count?: number;
  first_step_id?: number;
  final_metrics?: AtifFinalMetrics;
  tags?: string[];
  notes?: string;
  extensions?: Record<string, unknown>;
  steps: AtifStep[];
}

export interface ParsedAtifDocument {
  schemaVersion: string;
  documentType: string;
  createTime?: string;
  sessionId?: string;
  sessionTitle?: string;
  sessionTags: string[];
  sessionFinalMetrics?: AtifFinalMetrics;
  sessionExtensions?: Record<string, unknown>;
  trajectories: Record<string, AtifTrajectory>;
  trajectoryOrder: string[];
  rawRecords: Record<string, unknown>[];
  rawText: string;
}

export interface GenericFilterState {
  search: string;
  model: string;
  agent: string;
  status: string;
  tagFilters: Record<string, string>;
}
