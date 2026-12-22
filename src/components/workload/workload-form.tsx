"use client";

import { useMemo } from "react";
import { AlertCircle, Check, Plus, X } from "lucide-react";
import type {
  ModelPricing,
  QualityRequirement,
  TaskType,
} from "@/lib/cost-engine/types";
import { MODEL_CATALOG } from "@/lib/pricing/pricing-data";
import {
  formatCount,
  formatUsd,
  getModelOptionLabel,
  groupModelsByProvider,
  QUALITY_REQUIREMENT_OPTIONS,
  SOURCE_VERIFICATION_LABELS,
  TASK_TYPE_OPTIONS,
  type ParsedValidationErrors,
  type WorkloadFormDraft,
  type WorkloadFormField,
} from "@/lib/calculator/draft";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

export interface WorkloadFormProps {
  draft: WorkloadFormDraft;
  editingWorkloadId: string | null;
  errors: ParsedValidationErrors;
  catalog?: readonly ModelPricing[];
  onChange: (patch: Partial<WorkloadFormDraft>) => void;
  onSubmit: () => void;
  onCancelEdit: () => void;
}

const inputBaseClass =
  "h-10 w-full rounded-lg border border-slate-700/80 bg-[#060b18]/90 px-3 text-sm text-slate-100 placeholder:text-slate-500 transition-colors focus:border-indigo-400/70 focus:outline-none focus:ring-2 focus:ring-indigo-400/30";

const inputErrorClass =
  "border-rose-400/70 focus:border-rose-400 focus:ring-rose-400/30";

function getVerificationBadgeVariant(
  status: ModelPricing["sourceVerificationStatus"],
): "success" | "warning" | "danger" | "neutral" {
  switch (status) {
    case "officially_verified":
      return "success";
    case "conflicting_sources":
      return "danger";
    case "search_summary_only":
    case "unverified":
      return "warning";
  }
}

/**
 * Responsive manual intake form for a single `Workload`.
 * Delegates all validation to the existing `validateWorkloads` engine function.
 */
export function WorkloadForm({
  draft,
  editingWorkloadId,
  errors,
  catalog = MODEL_CATALOG,
  onChange,
  onSubmit,
  onCancelEdit,
}: WorkloadFormProps) {
  const isEditing = editingWorkloadId !== null;
  const providerGroups = useMemo(
    () => groupModelsByProvider(catalog),
    [catalog],
  );

  const selectedModel = useMemo(
    () => catalog.find((model) => model.id === draft.currentModelId) ?? null,
    [catalog, draft.currentModelId],
  );

  const fieldError = (field: WorkloadFormField) => errors.fieldErrors[field];
  const errorId = (field: WorkloadFormField) => `workload-${field}-error`;

  return (
    <section
      aria-labelledby="workload-form-heading"
      className="rounded-2xl border border-slate-800/80 bg-[#0b1328]/90 p-5 shadow-xl shadow-black/20 sm:p-6"
    >
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="workload-form-heading"
            className="text-lg font-semibold tracking-tight text-slate-50"
          >
            {isEditing ? `Edit workload: ${editingWorkloadId}` : "Add a workload"}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Enter monthly request volume, average token counts, quality
            constraints, and optimization eligibility.
          </p>
        </div>
        {isEditing && (
          <Badge variant="accent">Editing</Badge>
        )}
      </div>

      {errors.messages.length > 0 && (
        <div
          role="alert"
          aria-live="assertive"
          className="mb-5 rounded-xl border border-rose-400/35 bg-rose-950/35 p-4 text-xs text-rose-100"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-rose-300"
              aria-hidden="true"
            />
            <div>
              <p className="font-medium text-rose-100">
                Please fix the validation errors before saving:
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-rose-200/95">
                {errors.messages.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
        className="space-y-4"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label
              htmlFor="workload-id"
              className="mb-1.5 block text-xs font-medium text-slate-200"
            >
              Workload ID
            </label>
            <input
              id="workload-id"
              name="workloadId"
              type="text"
              value={draft.workloadId}
              onChange={(event) => onChange({ workloadId: event.target.value })}
              placeholder="e.g. support-chat-prod"
              aria-invalid={Boolean(fieldError("workloadId"))}
              aria-describedby={
                fieldError("workloadId") ? errorId("workloadId") : undefined
              }
              className={cn(
                inputBaseClass,
                fieldError("workloadId") && inputErrorClass,
              )}
            />
            {fieldError("workloadId") && (
              <p
                id={errorId("workloadId")}
                className="mt-1.5 text-xs text-rose-300"
              >
                {fieldError("workloadId")}
              </p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="workload-model"
              className="mb-1.5 block text-xs font-medium text-slate-200"
            >
              Current AI model
            </label>
            <select
              id="workload-model"
              name="currentModelId"
              value={draft.currentModelId}
              onChange={(event) =>
                onChange({ currentModelId: event.target.value })
              }
              aria-invalid={Boolean(fieldError("currentModelId"))}
              aria-describedby={
                fieldError("currentModelId")
                  ? errorId("currentModelId")
                  : undefined
              }
              className={cn(
                inputBaseClass,
                "cursor-pointer",
                fieldError("currentModelId") && inputErrorClass,
              )}
            >
              {providerGroups.map((group) => (
                <optgroup key={group.provider} label={group.label}>
                  {group.models.map((model) => (
                    <option key={model.id} value={model.id}>
                      {getModelOptionLabel(model)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            {fieldError("currentModelId") && (
              <p
                id={errorId("currentModelId")}
                className="mt-1.5 text-xs text-rose-300"
              >
                {fieldError("currentModelId")}
              </p>
            )}

            {selectedModel && (
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-slate-800/90 bg-[#060b18]/60 px-3 py-2 text-[11px] text-slate-300">
                <Badge
                  variant={getVerificationBadgeVariant(
                    selectedModel.sourceVerificationStatus,
                  )}
                  className="px-2 py-0.5 text-[10px]"
                >
                  {SOURCE_VERIFICATION_LABELS[
                    selectedModel.sourceVerificationStatus
                  ]}
                </Badge>
                <span>
                  In:{" "}
                  <strong className="font-mono text-slate-100">
                    {formatUsd(selectedModel.inputPricePer1M)}
                  </strong>
                  /1M
                </span>
                <span>
                  Out:{" "}
                  <strong className="font-mono text-slate-100">
                    {formatUsd(selectedModel.outputPricePer1M)}
                  </strong>
                  /1M
                </span>
                <span>
                  Context:{" "}
                  <strong className="font-mono text-slate-100">
                    {formatCount(selectedModel.contextWindowTokens)}
                  </strong>
                </span>
              </div>
            )}
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="workload-monthly-requests"
              className="mb-1.5 block text-xs font-medium text-slate-200"
            >
              Monthly request count
            </label>
            <input
              id="workload-monthly-requests"
              name="monthlyRequests"
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={draft.monthlyRequests}
              onChange={(event) =>
                onChange({ monthlyRequests: event.target.value })
              }
              placeholder="e.g. 100000"
              aria-invalid={Boolean(fieldError("monthlyRequests"))}
              aria-describedby={
                fieldError("monthlyRequests")
                  ? errorId("monthlyRequests")
                  : undefined
              }
              className={cn(
                inputBaseClass,
                "font-mono",
                fieldError("monthlyRequests") && inputErrorClass,
              )}
            />
            {fieldError("monthlyRequests") && (
              <p
                id={errorId("monthlyRequests")}
                className="mt-1.5 text-xs text-rose-300"
              >
                {fieldError("monthlyRequests")}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="workload-input-tokens"
              className="mb-1.5 block text-xs font-medium text-slate-200"
            >
              Avg input tokens / request
            </label>
            <input
              id="workload-input-tokens"
              name="averageInputTokens"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={draft.averageInputTokens}
              onChange={(event) =>
                onChange({ averageInputTokens: event.target.value })
              }
              placeholder="e.g. 1500"
              aria-invalid={Boolean(fieldError("averageInputTokens"))}
              aria-describedby={
                fieldError("averageInputTokens")
                  ? errorId("averageInputTokens")
                  : undefined
              }
              className={cn(
                inputBaseClass,
                "font-mono",
                fieldError("averageInputTokens") && inputErrorClass,
              )}
            />
            {fieldError("averageInputTokens") && (
              <p
                id={errorId("averageInputTokens")}
                className="mt-1.5 text-xs text-rose-300"
              >
                {fieldError("averageInputTokens")}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="workload-output-tokens"
              className="mb-1.5 block text-xs font-medium text-slate-200"
            >
              Avg output tokens / request
            </label>
            <input
              id="workload-output-tokens"
              name="averageOutputTokens"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={draft.averageOutputTokens}
              onChange={(event) =>
                onChange({ averageOutputTokens: event.target.value })
              }
              placeholder="e.g. 400"
              aria-invalid={Boolean(fieldError("averageOutputTokens"))}
              aria-describedby={
                fieldError("averageOutputTokens")
                  ? errorId("averageOutputTokens")
                  : undefined
              }
              className={cn(
                inputBaseClass,
                "font-mono",
                fieldError("averageOutputTokens") && inputErrorClass,
              )}
            />
            {fieldError("averageOutputTokens") && (
              <p
                id={errorId("averageOutputTokens")}
                className="mt-1.5 text-xs text-rose-300"
              >
                {fieldError("averageOutputTokens")}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="workload-task-type"
              className="mb-1.5 block text-xs font-medium text-slate-200"
            >
              Task type
            </label>
            <select
              id="workload-task-type"
              name="taskType"
              value={draft.taskType}
              onChange={(event) =>
                onChange({ taskType: event.target.value as TaskType })
              }
              aria-invalid={Boolean(fieldError("taskType"))}
              aria-describedby={
                fieldError("taskType") ? errorId("taskType") : undefined
              }
              className={cn(
                inputBaseClass,
                "cursor-pointer",
                fieldError("taskType") && inputErrorClass,
              )}
            >
              {TASK_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {fieldError("taskType") && (
              <p
                id={errorId("taskType")}
                className="mt-1.5 text-xs text-rose-300"
              >
                {fieldError("taskType")}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="workload-quality-requirement"
              className="mb-1.5 block text-xs font-medium text-slate-200"
            >
              Quality requirement
            </label>
            <select
              id="workload-quality-requirement"
              name="qualityRequirement"
              value={draft.qualityRequirement}
              onChange={(event) =>
                onChange({
                  qualityRequirement: event.target.value as QualityRequirement,
                })
              }
              aria-invalid={Boolean(fieldError("qualityRequirement"))}
              aria-describedby={
                fieldError("qualityRequirement")
                  ? errorId("qualityRequirement")
                  : undefined
              }
              className={cn(
                inputBaseClass,
                "cursor-pointer",
                fieldError("qualityRequirement") && inputErrorClass,
              )}
            >
              {QUALITY_REQUIREMENT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {fieldError("qualityRequirement") && (
              <p
                id={errorId("qualityRequirement")}
                className="mt-1.5 text-xs text-rose-300"
              >
                {fieldError("qualityRequirement")}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="workload-repeated-input-percent"
              className="mb-1.5 block text-xs font-medium text-slate-200"
            >
              Repeated input prefix (%)
            </label>
            <input
              id="workload-repeated-input-percent"
              name="repeatedInputPercent"
              type="number"
              inputMode="decimal"
              min={0}
              max={100}
              step="any"
              value={draft.repeatedInputPercent}
              onChange={(event) =>
                onChange({ repeatedInputPercent: event.target.value })
              }
              aria-invalid={Boolean(fieldError("repeatedInputPercent"))}
              aria-describedby={
                fieldError("repeatedInputPercent")
                  ? errorId("repeatedInputPercent")
                  : undefined
              }
              className={cn(
                inputBaseClass,
                "font-mono",
                fieldError("repeatedInputPercent") && inputErrorClass,
              )}
            />
            {fieldError("repeatedInputPercent") && (
              <p
                id={errorId("repeatedInputPercent")}
                className="mt-1.5 text-xs text-rose-300"
              >
                {fieldError("repeatedInputPercent")}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="workload-batchable-percent"
              className="mb-1.5 block text-xs font-medium text-slate-200"
            >
              Batchable request (%)
            </label>
            <input
              id="workload-batchable-percent"
              name="batchablePercent"
              type="number"
              inputMode="decimal"
              min={0}
              max={100}
              step="any"
              value={draft.batchablePercent}
              onChange={(event) =>
                onChange({ batchablePercent: event.target.value })
              }
              aria-invalid={Boolean(fieldError("batchablePercent"))}
              aria-describedby={
                fieldError("batchablePercent")
                  ? errorId("batchablePercent")
                  : undefined
              }
              className={cn(
                inputBaseClass,
                "font-mono",
                fieldError("batchablePercent") && inputErrorClass,
              )}
            />
            {fieldError("batchablePercent") && (
              <p
                id={errorId("batchablePercent")}
                className="mt-1.5 text-xs text-rose-300"
              >
                {fieldError("batchablePercent")}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Button type="submit" className="w-full sm:w-auto">
            {isEditing ? (
              <>
                <Check className="h-4 w-4" aria-hidden="true" />
                Save changes
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add workload
              </>
            )}
          </Button>
          {isEditing && (
            <Button
              type="button"
              variant="secondary"
              onClick={onCancelEdit}
              className="w-full sm:w-auto"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Cancel edit
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}
