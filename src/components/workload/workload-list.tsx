"use client";

import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import type { ModelPricing, Workload } from "@/lib/cost-engine/types";
import { MODEL_CATALOG } from "@/lib/pricing/pricing-data";
import {
  formatCount,
  PROVIDER_LABELS,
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
 * Displays confirmed workloads saved in the browser with per-item edit/remove
 * actions and an inline confirmation step before clearing the entire list.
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
      className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3
            id="workload-list-heading"
            className="text-base font-semibold tracking-tight text-[#172033]"
          >
            Saved workloads
          </h3>
          <Badge variant="neutral">{workloads.length}</Badge>
          {workloads.length > 0 && (
            <Badge variant="success" className="px-2 py-0.5 text-[10px]">
              Confirmed
            </Badge>
          )}
        </div>

        {workloads.length > 0 && !confirmingClear && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setConfirmingClear(true)}
            className="text-[#DC2626] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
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
          className="mb-4 rounded-lg border border-[#DC2626]/25 bg-[#FEF2F2] p-3.5"
        >
          <p
            id="confirm-clear-title"
            className="text-xs font-medium text-[#991B1B]"
          >
            Remove all {workloads.length} workload
            {workloads.length === 1 ? "" : "s"}? This clears your saved browser
            drafts.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              size="sm"
              className="bg-[#DC2626] text-white shadow-none hover:bg-[#B91C1C]"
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
        <div className="rounded-lg border border-dashed border-[#E5E7EB] bg-[#F7F8FC] px-4 py-8 text-center">
          <p className="text-sm font-medium text-[#172033]">
            No workloads added yet
          </p>
          <p className="mt-1 text-xs text-[#667085]">
            Add one or more workloads using the plain-English intake or manual
            form above to calculate costs.
          </p>
        </div>
      ) : (
        <ul
          className="grid gap-4 md:grid-cols-2"
          aria-label="Configured workloads"
        >
          {workloads.map((workload) => {
            const model = modelById.get(workload.currentModelId);
            const isBeingEdited = editingWorkloadId === workload.workloadId;

            return (
              <li
                key={workload.workloadId}
                className={cn(
                  "rounded-xl border p-4 transition-colors",
                  isBeingEdited
                    ? "border-[#6366F1] bg-[#6366F1]/[0.03]"
                    : "border-[#E5E7EB] bg-[#F7F8FC]/60 hover:border-[#D1D5DB]",
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-mono text-sm font-semibold text-[#172033]">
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
                    <p className="mt-1 text-xs text-[#667085]">
                      {model ? model.displayName : workload.currentModelId}
                      {model ? ` · ${PROVIDER_LABELS[model.provider]}` : ""}{" "}
                      <span className="font-mono text-[#98A2B3]">
                        ({workload.currentModelId})
                      </span>
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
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
                      className="text-[#667085] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Remove
                    </Button>
                  </div>
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-[#E5E7EB] pt-3 text-xs sm:grid-cols-3">
                  <div>
                    <dt className="text-[#667085]">Monthly requests</dt>
                    <dd className="mt-0.5 font-mono font-medium text-[#172033] tabular-nums">
                      {formatCount(workload.monthlyRequests)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#667085]">Avg tokens (in / out)</dt>
                    <dd className="mt-0.5 font-mono font-medium text-[#172033] tabular-nums">
                      {formatCount(workload.averageInputTokens)} /{" "}
                      {formatCount(workload.averageOutputTokens)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#667085]">Task type</dt>
                    <dd className="mt-0.5 text-[#172033]">
                      {TASK_TYPE_LABELS[workload.taskType]}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#667085]">Quality requirement</dt>
                    <dd className="mt-0.5 text-[#172033]">
                      {QUALITY_REQUIREMENT_LABELS[workload.qualityRequirement]}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#667085]">Repeated prefix</dt>
                    <dd className="mt-0.5 font-mono font-medium text-[#172033] tabular-nums">
                      {workload.repeatedInputPercent}%
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#667085]">Batchable</dt>
                    <dd className="mt-0.5 font-mono font-medium text-[#172033] tabular-nums">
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
