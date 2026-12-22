"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { Calculator, HardDrive, X } from "lucide-react";
import type { CostEngineResult, Workload } from "@/lib/cost-engine/types";
import {
  CostEngineValidationError,
  validateWorkloads,
} from "@/lib/cost-engine/validation";
import { calculateCosts } from "@/lib/cost-engine/calculator";
import { MODEL_CATALOG } from "@/lib/pricing/pricing-data";
import {
  createEmptyDraft,
  draftToWorkload,
  generateNextWorkloadId,
  loadWorkloadsFromStorage,
  mapValidationError,
  saveWorkloadsToStorage,
  WORKLOAD_STORAGE_KEY,
  workloadToDraft,
  type ParsedValidationErrors,
  type StorageReadResult,
  type WorkloadFormDraft,
} from "@/lib/calculator/draft";
import { PlainEnglishIntake } from "@/components/workload/plain-english-intake";
import { WorkloadForm } from "@/components/workload/workload-form";
import { WorkloadList } from "@/components/workload/workload-list";
import { CalculationResults } from "@/components/results/calculation-results";
import { Badge } from "@/components/ui/badge";

const EMPTY_ERRORS: ParsedValidationErrors = {
  fieldErrors: {},
  messages: [],
};

const SERVER_SNAPSHOT: StorageReadResult = {
  workloads: [],
  warning: null,
  hasInvalidData: false,
};

const UNAVAILABLE_STORAGE_SENTINEL = "__unavailable__";

const storeListeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedSnapshot: StorageReadResult = SERVER_SNAPSHOT;

function emitStoreChange() {
  for (const listener of storeListeners) {
    listener();
  }
}

function subscribeToStorage(callback: () => void): () => void {
  storeListeners.add(callback);
  const handleStorageEvent = (event: StorageEvent) => {
    if (event.key === null || event.key === WORKLOAD_STORAGE_KEY) {
      cachedRaw = undefined;
      callback();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", handleStorageEvent);
  }
  return () => {
    storeListeners.delete(callback);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", handleStorageEvent);
    }
  };
}

function readStorageSnapshot(): StorageReadResult {
  if (typeof window === "undefined") {
    return SERVER_SNAPSHOT;
  }

  let currentRaw: string | null;
  try {
    currentRaw = window.localStorage.getItem(WORKLOAD_STORAGE_KEY);
  } catch {
    if (cachedRaw !== UNAVAILABLE_STORAGE_SENTINEL) {
      cachedRaw = UNAVAILABLE_STORAGE_SENTINEL;
      cachedSnapshot = {
        workloads: [],
        warning:
          "Browser storage is unavailable. Workload drafts will stay in memory for this session.",
        hasInvalidData: false,
      };
    }
    return cachedSnapshot;
  }

  if (currentRaw === cachedRaw) {
    return cachedSnapshot;
  }

  const next = loadWorkloadsFromStorage();
  cachedRaw = currentRaw;
  cachedSnapshot = next;
  return cachedSnapshot;
}

function persistWorkloads(nextWorkloads: readonly Workload[]): string | null {
  const error = saveWorkloadsToStorage(nextWorkloads);
  try {
    cachedRaw =
      typeof window !== "undefined"
        ? window.localStorage.getItem(WORKLOAD_STORAGE_KEY)
        : null;
  } catch {
    cachedRaw = UNAVAILABLE_STORAGE_SENTINEL;
  }
  cachedSnapshot = {
    workloads: nextWorkloads,
    warning: error,
    hasInvalidData: false,
  };
  emitStoreChange();
  return error;
}

/**
 * Interactive Day 3 calculator workspace combining multi-workload input,
 * Zod validation via `validateWorkloads`, browser localStorage persistence,
 * and live deterministic evaluation via `calculateCosts`.
 */
export function CalculatorWorkspace() {
  const storageSnapshot = useSyncExternalStore(
    subscribeToStorage,
    readStorageSnapshot,
    () => SERVER_SNAPSHOT,
  );

  const workloads = storageSnapshot.workloads;
  const [draft, setDraft] = useState<WorkloadFormDraft>(() =>
    createEmptyDraft([]),
  );
  const [hasCustomWorkloadId, setHasCustomWorkloadId] = useState(false);
  const [editingWorkloadId, setEditingWorkloadId] = useState<string | null>(
    null,
  );
  const [errors, setErrors] = useState<ParsedValidationErrors>(EMPTY_ERRORS);

  // Derive the next collision-free workload ID when the user has not typed a custom one.
  const effectiveDraft = useMemo<WorkloadFormDraft>(() => {
    if (editingWorkloadId !== null || hasCustomWorkloadId) {
      return draft;
    }
    return {
      ...draft,
      workloadId: generateNextWorkloadId(
        workloads.map((item) => item.workloadId),
      ),
    };
  }, [draft, editingWorkloadId, hasCustomWorkloadId, workloads]);

  const calculationState = useMemo<{
    result: CostEngineResult | null;
    error: string | null;
  }>(() => {
    if (workloads.length === 0) {
      return { result: null, error: null };
    }
    try {
      return { result: calculateCosts(workloads), error: null };
    } catch (error) {
      if (error instanceof CostEngineValidationError) {
        return { result: null, error: error.message };
      }
      return {
        result: null,
        error: "An unexpected error occurred while calculating workload costs.",
      };
    }
  }, [workloads]);

  function handleDraftChange(patch: Partial<WorkloadFormDraft>) {
    if (Object.prototype.hasOwnProperty.call(patch, "workloadId")) {
      setHasCustomWorkloadId(true);
    }
    setDraft((prev) => ({
      ...prev,
      ...patch,
    }));
    if (errors.messages.length > 0) {
      const nextFieldErrors = { ...errors.fieldErrors };
      for (const key of Object.keys(patch)) {
        delete nextFieldErrors[key as keyof typeof nextFieldErrors];
      }
      setErrors({
        fieldErrors: nextFieldErrors,
        messages:
          Object.keys(nextFieldErrors).length > 0 ? errors.messages : [],
      });
    }
  }

  function resetDraft(nextWorkloads: readonly Workload[]) {
    setEditingWorkloadId(null);
    setHasCustomWorkloadId(false);
    setErrors(EMPTY_ERRORS);
    setDraft(createEmptyDraft(nextWorkloads.map((item) => item.workloadId)));
  }

  function handleSubmit() {
    const candidate = draftToWorkload(effectiveDraft);
    const editingIndex =
      editingWorkloadId !== null
        ? workloads.findIndex((item) => item.workloadId === editingWorkloadId)
        : -1;

    const isUpdating = editingIndex >= 0;
    const nextList = isUpdating
      ? workloads.map((item, idx) => (idx === editingIndex ? candidate : item))
      : [...workloads, candidate];
    const targetIndex = isUpdating ? editingIndex : workloads.length;

    try {
      const validated = validateWorkloads(nextList, MODEL_CATALOG);
      persistWorkloads(validated);
      resetDraft(validated);
    } catch (error) {
      if (error instanceof CostEngineValidationError) {
        setErrors(mapValidationError(error, targetIndex));
        return;
      }
      setErrors({
        fieldErrors: {},
        messages: ["Unable to validate workload. Please check your entries."],
      });
    }
  }

  function handleEdit(workload: Workload) {
    setEditingWorkloadId(workload.workloadId);
    setHasCustomWorkloadId(true);
    setDraft(workloadToDraft(workload));
    setErrors(EMPTY_ERRORS);
  }

  function handleCancelEdit() {
    resetDraft(workloads);
  }

  function handleRemove(workloadId: string) {
    const nextList = workloads.filter((item) => item.workloadId !== workloadId);
    persistWorkloads(nextList);
    if (editingWorkloadId === workloadId) {
      resetDraft(nextList);
    }
  }

  function handleClearAll() {
    persistWorkloads([]);
    resetDraft([]);
  }

  function handleDismissStorageWarning() {
    persistWorkloads(workloads);
  }

  function handleConfirmIntakeWorkload(confirmed: Workload) {
    const nextList = [...workloads, confirmed];
    const validated = validateWorkloads(nextList, MODEL_CATALOG);
    persistWorkloads(validated);
    resetDraft(validated);
  }

  function handleFocusManualForm() {
    if (typeof document !== "undefined") {
      document.getElementById("workload-id")?.focus();
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <Badge variant="accent" className="mb-3">
            <Calculator
              className="h-3.5 w-3.5 text-violet-300"
              aria-hidden="true"
            />
            Multi-Workload Estimator
          </Badge>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-50 sm:text-4xl">
            LLM Cost Calculator
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
            Configure one or more production workloads to inspect baseline spend
            and deterministic optimization savings across downgrade, caching,
            batching, smart routing, and committed capacity.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-lg border border-slate-800/80 bg-[#0b1328]/70 px-3 py-2 text-xs text-slate-300">
          <HardDrive
            className="h-3.5 w-3.5 text-indigo-300"
            aria-hidden="true"
          />
          <span>Drafts saved in this browser</span>
        </div>
      </div>

      {storageSnapshot.warning && (
        <div
          role="status"
          className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-amber-400/35 bg-amber-950/25 px-4 py-3 text-xs text-amber-100"
        >
          <span>{storageSnapshot.warning}</span>
          {storageSnapshot.hasInvalidData && (
            <button
              type="button"
              onClick={handleDismissStorageWarning}
              aria-label="Reset invalid saved drafts"
              className="shrink-0 rounded p-1 text-amber-200 hover:bg-amber-900/40 hover:text-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <div className="space-y-6 lg:col-span-5">
          <PlainEnglishIntake
            existingWorkloads={workloads}
            onConfirmWorkload={handleConfirmIntakeWorkload}
            onFocusManualForm={handleFocusManualForm}
          />
          <WorkloadForm
            draft={effectiveDraft}
            editingWorkloadId={editingWorkloadId}
            errors={errors}
            onChange={handleDraftChange}
            onSubmit={handleSubmit}
            onCancelEdit={handleCancelEdit}
          />
          <WorkloadList
            workloads={workloads}
            editingWorkloadId={editingWorkloadId}
            onEdit={handleEdit}
            onRemove={handleRemove}
            onClearAll={handleClearAll}
          />
        </div>

        <div className="lg:col-span-7">
          <CalculationResults
            result={calculationState.result}
            calculationError={calculationState.error}
          />
        </div>
      </div>
    </div>
  );
}
