"use client";

import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import type { ModelPricing, Workload } from "@/lib/cost-engine/types";
import { MODEL_CATALOG } from "@/lib/pricing/pricing-data";
import {
  formatCount,
  QUALITY_REQUIREMENT_LABELS,
  SOURCE_VERIFICATION_LABELS,
  TASK_TYPE_LABELS,
} from "@/lib/calculator/draft";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

export interface WorkloadListProps {
  workloads: readonly Workload[];
  editingWorkloadId: string | null;
  catalog?: readonly ModelPricing[];
  onEdit: (workload: Workload) => void;
  onRemove: (workloadId: string) => void;
  onClearAll: () => void;
}

/**
 * Displays added workloads with per-item edit/remove actions and a
 * confirmation step before clearing the entire list.
 */
export function WorkloadList({
  workloads,
  editingWorkloadId,
  catalog = MODEL_CATALOG,
  onEdit,
  onRemove,
  onClearAll,
}: WorkloadListProps) {
  const [confirmingClear, setConfirmingClear] = useState(false);

  const modelById = new Map(catalog.map((model) => [model.id, model]));

  return (
    <section
      aria-labelledby="workload-list-heading"
      className="rounded-2xl border border-slate-800/80 bg-[#0b1328]/90 p-5 shadow-xl shadow-black/20 sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2
            id="workload-list-heading"
            className="text-lg font-semibold tracking-tight text-slate-50"
          >
            Workloads
          </h2>
          <Badge variant="neutral">{workloads.length}</Badge>
        </div>

        {workloads.length > 0 && !confirmingClear && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setConfirmingClear(true)}
            className="text-rose-300 hover:bg-rose-950/40 hover:text-rose-200"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear all
          </Button>
        )}
      </div>

      {confirmingClear && workloads.length > 0 && (
        <div
          role="alertdialog"
          aria-labelledby="confirm-clear-title"
          className="mb-4 rounded-xl border border-rose-400/35 bg-rose-950/30 p-3.5"
        >
          <p
            id="confirm-clear-title"
            className="text-xs font-medium text-rose-100"
          >
            Remove all {workloads.length} workload
            {workloads.length === 1 ? "" : "s"}? This clears your saved browser
            drafts.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              size="sm"
              className="bg-rose-600 bg-none text-white hover:bg-rose-500"
              onClick={() => {
                setConfirmingClear(false);
                onClearAll();
              }}
            >
              Confirm clear all
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmingClear(false)}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {workloads.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-700/80 bg-[#060b18]/50 px-4 py-8 text-center">
          <p className="text-sm font-medium text-slate-300">
            No workloads added yet
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Add one or more workloads using the form to estimate spend and
            compare deterministic optimizations.
          </p>
        </div>
      ) : (
        <ul className="space-y-3" aria-label="Configured workloads">
          {workloads.map((workload) => {
            const model = modelById.get(workload.currentModelId);
            const isBeingEdited = editingWorkloadId === workload.workloadId;

            return (
              <li
                key={workload.workloadId}
                className={cn(
                  "rounded-xl border p-4 transition-colors",
                  isBeingEdited
                    ? "border-indigo-400/60 bg-indigo-950/25"
                    : "border-slate-800/90 bg-[#060b18]/65",
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-mono text-sm font-semibold text-slate-50">
                        {workload.workloadId}
                      </span>
                      {model && (
                        <Badge
                          variant={
                            model.sourceVerificationStatus ===
                            "officially_verified"
                              ? "success"
                              : model.sourceVerificationStatus ===
                                  "conflicting_sources"
                                ? "danger"
                                : "warning"
                          }
                          className="px-2 py-0.5 text-[10px]"
                        >
                          {
                            SOURCE_VERIFICATION_LABELS[
                              model.sourceVerificationStatus
                            ]
                          }
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-300">
                      {model ? model.displayName : workload.currentModelId}{" "}
                      <span className="font-mono text-slate-400">
                        ({workload.currentModelId})
                      </span>
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`Edit workload ${workload.workloadId}`}
                      onClick={() => onEdit(workload)}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove workload ${workload.workloadId}`}
                      onClick={() => onRemove(workload.workloadId)}
                      className="text-slate-300 hover:bg-rose-950/40 hover:text-rose-200"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Remove
                    </Button>
                  </div>
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-slate-800/80 pt-3 text-xs sm:grid-cols-3">
                  <div>
                    <dt className="text-slate-400">Monthly requests</dt>
                    <dd className="font-mono text-slate-100">
                      {formatCount(workload.monthlyRequests)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Avg tokens (in / out)</dt>
                    <dd className="font-mono text-slate-100">
                      {formatCount(workload.averageInputTokens)} /{" "}
                      {formatCount(workload.averageOutputTokens)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Task type</dt>
                    <dd className="text-slate-200">
                      {TASK_TYPE_LABELS[workload.taskType]}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Quality requirement</dt>
                    <dd className="text-slate-200">
                      {QUALITY_REQUIREMENT_LABELS[workload.qualityRequirement]}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Repeated prefix</dt>
                    <dd className="font-mono text-slate-100">
                      {workload.repeatedInputPercent}%
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Batchable</dt>
                    <dd className="font-mono text-slate-100">
                      {workload.batchablePercent}%
                    </dd>
                  </div>
                </dl>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
