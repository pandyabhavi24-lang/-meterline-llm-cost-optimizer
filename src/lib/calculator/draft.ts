import type {
  ModelPricing,
  PortfolioPricingStatus,
  PricingAvailability,
  QualityRequirement,
  SavingsClassification,
  SourceVerificationStatus,
  TaskType,
  Workload,
} from "@/lib/cost-engine/types";
import {
  CostEngineValidationError,
  validateWorkloads,
} from "@/lib/cost-engine/validation";
import { MODEL_CATALOG } from "@/lib/pricing/pricing-data";

export const WORKLOAD_STORAGE_KEY = "meterline:workloads:v1";

/** String-backed form draft matching all 9 fields of `Workload`. */
export interface WorkloadFormDraft {
  workloadId: string;
  currentModelId: string;
  monthlyRequests: string;
  averageInputTokens: string;
  averageOutputTokens: string;
  taskType: TaskType;
  qualityRequirement: QualityRequirement;
  repeatedInputPercent: string;
  batchablePercent: string;
}

export const TASK_TYPE_OPTIONS: readonly {
  value: TaskType;
  label: string;
  description: string;
}[] = [
  { value: "chat", label: "Chat / Conversational", description: "Interactive assistant and support dialogs" },
  {
    value: "classification_extraction",
    label: "Classification / Extraction",
    description: "Structured tagging, routing, and JSON extraction",
  },
  {
    value: "summarization",
    label: "Summarization",
    description: "Condensing documents, transcripts, or threads",
  },
  {
    value: "code_generation",
    label: "Code Generation",
    description: "Coding assistance, refactoring, and review",
  },
  {
    value: "rag_qa",
    label: "RAG / Q&A",
    description: "Retrieval-augmented question answering",
  },
  {
    value: "agentic",
    label: "Agentic Workflows",
    description: "Multi-step planning, tool use, and reasoning",
  },
];

export const QUALITY_REQUIREMENT_OPTIONS: readonly {
  value: QualityRequirement;
  label: string;
  description: string;
}[] = [
  {
    value: "must_stay_frontier",
    label: "Must stay frontier",
    description: "No downgrades or routing away from frontier tier",
  },
  {
    value: "good_enough",
    label: "Good enough (balanced)",
    description: "Allow mid-tier downgrades and smart routing",
  },
  {
    value: "cheapest_that_works",
    label: "Cheapest that works",
    description: "Allow economical models that meet task suitability",
  },
];

export const TASK_TYPE_LABELS: Record<TaskType, string> = Object.fromEntries(
  TASK_TYPE_OPTIONS.map((item) => [item.value, item.label]),
) as Record<TaskType, string>;

export const QUALITY_REQUIREMENT_LABELS: Record<QualityRequirement, string> =
  Object.fromEntries(
    QUALITY_REQUIREMENT_OPTIONS.map((item) => [item.value, item.label]),
  ) as Record<QualityRequirement, string>;

export const SOURCE_VERIFICATION_LABELS: Record<
  SourceVerificationStatus,
  string
> = {
  officially_verified: "Officially verified",
  search_summary_only: "Search summary only (unverified)",
  conflicting_sources: "Conflicting sources",
  unverified: "Unverified",
};

export const PRICING_AVAILABILITY_LABELS: Record<PricingAvailability, string> = {
  available: "All rates available",
  partial: "Partial rates available",
  missing: "Missing base pricing",
};

export const PORTFOLIO_PRICING_LABELS: Record<PortfolioPricingStatus, string> = {
  complete: "Complete",
  incomplete: "Incomplete",
};

export const SAVINGS_CLASSIFICATION_LABELS: Record<
  SavingsClassification,
  string
> = {
  officially_verified: "Officially verified",
  estimate: "Estimate only (not officially verified)",
  unavailable: "Unavailable",
};

export const PROVIDER_LABELS: Record<ModelPricing["provider"], string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google Gemini",
  mistral: "Mistral",
  deepseek: "DeepSeek",
  groq: "Groq (Third-party hosted)",
};

const USD_FORMATTER = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const INTEGER_FORMATTER = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

/**
 * Formats a USD monetary value for display. Never formats `null` as `$0.00`.
 */
export function formatUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Unavailable";
  }
  return USD_FORMATTER.format(value);
}

/**
 * Formats a percentage value for display. Never formats `null` as `0%`.
 */
export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Unavailable";
  }
  return `${value.toFixed(2)}%`;
}

export function formatCount(value: number): string {
  return INTEGER_FORMATTER.format(value);
}

/**
 * Generates a unique workload ID that does not collide with existing IDs.
 */
export function generateNextWorkloadId(existingIds: readonly string[]): string {
  const taken = new Set(existingIds.map((id) => id.trim()));
  let index = existingIds.length + 1;
  while (taken.has(`workload-${index}`)) {
    index += 1;
  }
  return `workload-${index}`;
}

export function createEmptyDraft(
  existingIds: readonly string[] = [],
  catalog: readonly ModelPricing[] = MODEL_CATALOG,
): WorkloadFormDraft {
  return {
    workloadId: generateNextWorkloadId(existingIds),
    currentModelId: catalog[0]?.id ?? "",
    monthlyRequests: "",
    averageInputTokens: "",
    averageOutputTokens: "",
    taskType: "chat",
    qualityRequirement: "good_enough",
    repeatedInputPercent: "0",
    batchablePercent: "0",
  };
}

export function workloadToDraft(workload: Workload): WorkloadFormDraft {
  return {
    workloadId: workload.workloadId,
    currentModelId: workload.currentModelId,
    monthlyRequests: String(workload.monthlyRequests),
    averageInputTokens: String(workload.averageInputTokens),
    averageOutputTokens: String(workload.averageOutputTokens),
    taskType: workload.taskType,
    qualityRequirement: workload.qualityRequirement,
    repeatedInputPercent: String(workload.repeatedInputPercent),
    batchablePercent: String(workload.batchablePercent),
  };
}

/**
 * Parses a numeric text input into a JavaScript `number`.
 * Blank strings intentionally become `NaN` so `validateWorkloads` rejects them
 * instead of silently coercing empty inputs to `0`.
 */
function parseNumericField(raw: string): number {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return Number.NaN;
  }
  return Number(trimmed);
}

/**
 * Converts a string-backed form draft into a numeric `Workload` candidate
 * before passing it to `validateWorkloads`.
 */
export function draftToWorkload(draft: WorkloadFormDraft): Workload {
  return {
    workloadId: draft.workloadId.trim(),
    currentModelId: draft.currentModelId.trim(),
    monthlyRequests: parseNumericField(draft.monthlyRequests),
    averageInputTokens: parseNumericField(draft.averageInputTokens),
    averageOutputTokens: parseNumericField(draft.averageOutputTokens),
    taskType: draft.taskType,
    qualityRequirement: draft.qualityRequirement,
    repeatedInputPercent: parseNumericField(draft.repeatedInputPercent),
    batchablePercent: parseNumericField(draft.batchablePercent),
  };
}

export type WorkloadFormField = keyof Workload;

export interface ParsedValidationErrors {
  fieldErrors: Partial<Record<WorkloadFormField, string>>;
  messages: string[];
}

const KNOWN_FIELDS = new Set<string>([
  "workloadId",
  "currentModelId",
  "monthlyRequests",
  "averageInputTokens",
  "averageOutputTokens",
  "taskType",
  "qualityRequirement",
  "repeatedInputPercent",
  "batchablePercent",
]);

/**
 * Maps `CostEngineValidationError` issues from `validateWorkloads` back to
 * individual form fields and a readable summary list.
 */
export function mapValidationError(
  error: CostEngineValidationError,
  targetIndex: number,
): ParsedValidationErrors {
  const fieldErrors: Partial<Record<WorkloadFormField, string>> = {};
  const messages: string[] = [];

  for (const issue of error.issues) {
    if (/^Duplicate workload ID\b/i.test(issue)) {
      fieldErrors.workloadId = issue;
      messages.push(issue);
      continue;
    }

    const match = /^(\d+)\.([a-zA-Z0-9_]+):\s*(.+)$/.exec(issue);
    if (match) {
      const idx = Number(match[1]);
      const field = match[2];
      const msg = match[3];
      if (idx === targetIndex && field && msg && KNOWN_FIELDS.has(field)) {
        const key = field as WorkloadFormField;
        if (!fieldErrors[key]) {
          fieldErrors[key] = msg;
        }
        messages.push(msg);
        continue;
      }
      if (msg) {
        messages.push(issue);
        continue;
      }
    }

    messages.push(issue);
  }

  return { fieldErrors, messages: Array.from(new Set(messages)) };
}

export interface StorageReadResult {
  workloads: readonly Workload[];
  warning: string | null;
  hasInvalidData: boolean;
}

const EMPTY_STORAGE_SNAPSHOT: StorageReadResult = {
  workloads: [],
  warning: null,
  hasInvalidData: false,
};

/**
 * Safely reads and validates persisted workloads from `localStorage`.
 * Pure read (no side effects): returns an empty list on SSR, missing data,
 * or corrupted payloads along with a clear warning message.
 */
export function loadWorkloadsFromStorage(): StorageReadResult {
  if (typeof window === "undefined") {
    return EMPTY_STORAGE_SNAPSHOT;
  }

  let raw: string | null;
  try {
    raw = window.localStorage.getItem(WORKLOAD_STORAGE_KEY);
  } catch {
    return {
      workloads: [],
      warning:
        "Browser storage is unavailable. Workload drafts will stay in memory for this session.",
      hasInvalidData: false,
    };
  }

  if (raw === null || raw.trim() === "") {
    return EMPTY_STORAGE_SNAPSHOT;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      workloads: [],
      warning:
        "Saved workload drafts were corrupted and could not be restored. Starting with a clean list.",
      hasInvalidData: true,
    };
  }

  if (!Array.isArray(parsed)) {
    return {
      workloads: [],
      warning:
        "Saved workload drafts had an invalid format and were ignored. Starting with a clean list.",
      hasInvalidData: true,
    };
  }

  if (parsed.length === 0) {
    return EMPTY_STORAGE_SNAPSHOT;
  }

  try {
    const validated = validateWorkloads(parsed as Workload[], MODEL_CATALOG);
    return { workloads: validated, warning: null, hasInvalidData: false };
  } catch {
    return {
      workloads: [],
      warning:
        "Saved workload drafts failed validation against the current model catalog and were ignored.",
      hasInvalidData: true,
    };
  }
}

/**
 * Safely persists workloads to `localStorage`. Never accesses `localStorage` on the server.
 */
export function saveWorkloadsToStorage(
  workloads: readonly Workload[],
): string | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    if (workloads.length === 0) {
      window.localStorage.removeItem(WORKLOAD_STORAGE_KEY);
    } else {
      window.localStorage.setItem(
        WORKLOAD_STORAGE_KEY,
        JSON.stringify(workloads),
      );
    }
    return null;
  } catch {
    return "Could not save workload drafts to browser storage.";
  }
}

/**
 * Returns catalog models grouped by provider in canonical catalog order.
 */
export function groupModelsByProvider(
  catalog: readonly ModelPricing[] = MODEL_CATALOG,
): { provider: ModelPricing["provider"]; label: string; models: ModelPricing[] }[] {
  const groups = new Map<ModelPricing["provider"], ModelPricing[]>();
  for (const model of catalog) {
    const existing = groups.get(model.provider);
    if (existing) {
      existing.push(model);
    } else {
      groups.set(model.provider, [model]);
    }
  }
  return Array.from(groups.entries()).map(([provider, models]) => ({
    provider,
    label: PROVIDER_LABELS[provider],
    models,
  }));
}

export function getModelOptionLabel(model: ModelPricing): string {
  const tags: string[] = [];
  if (model.lifecycleStatus === "preview") {
    tags.push("Preview");
  }
  if (model.sourceVerificationStatus === "conflicting_sources") {
    tags.push("Conflicting sources");
  } else if (model.sourceVerificationStatus === "unverified") {
    tags.push("Unverified");
  } else if (model.sourceVerificationStatus === "search_summary_only") {
    tags.push("Estimate");
  }
  if (model.pricingAvailability === "missing") {
    tags.push("Missing pricing");
  }
  const suffix = tags.length > 0 ? ` — ${tags.join(", ")}` : "";
  return `${model.displayName} (${model.id})${suffix}`;
}
