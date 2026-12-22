"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  Info,
  Loader2,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import type {
  ModelPricing,
  QualityRequirement,
  TaskType,
  Workload,
} from "@/lib/cost-engine/types";
import {
  CostEngineValidationError,
  validateWorkloads,
} from "@/lib/cost-engine/validation";
import { MODEL_CATALOG } from "@/lib/pricing/pricing-data";
import {
  draftToWorkload,
  getModelOptionLabel,
  groupModelsByProvider,
  mapValidationError,
  QUALITY_REQUIREMENT_OPTIONS,
  TASK_TYPE_OPTIONS,
  type ParsedValidationErrors,
  type WorkloadFormDraft,
  type WorkloadFormField,
} from "@/lib/calculator/draft";
import {
  MAX_INTAKE_DESCRIPTION_CHARS,
  type ExtractedWorkloadFields,
  type FieldProvenance,
  type FieldProvenanceMap,
  type IntakeApiErrorResponse,
  type IntakeApiSuccessResponse,
  type IntakeMetadata,
  type WorkloadFieldName,
} from "@/lib/ai/intake-schema";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

const EXAMPLE_DESCRIPTION =
  "We run a customer support chatbot called support-bot on gpt-6.3-astra handling 300,000 requests per month. Average prompts are 1,500 input tokens with 350 output tokens. About 60% of the input is a repeated system prompt and FAQ context, and requests must be answered live (0% batchable). Quality can be balanced (good enough).";

const EMPTY_ERRORS: ParsedValidationErrors = {
  fieldErrors: {},
  messages: [],
};

const inputBaseClass =
  "h-10 w-full rounded-lg border border-slate-700/80 bg-[#060b18]/90 px-3 text-sm text-slate-100 placeholder:text-slate-500 transition-colors focus:border-indigo-400/70 focus:outline-none focus:ring-2 focus:ring-indigo-400/30";

const inputErrorClass =
  "border-rose-400/70 focus:border-rose-400 focus:ring-rose-400/30";

const PROVENANCE_META: Record<
  FieldProvenance,
  { label: string; variant: "success" | "accent" | "warning" | "danger" }
> = {
  explicit: { label: "Explicit", variant: "success" },
  inferred: { label: "Inferred", variant: "accent" },
  defaulted: { label: "Defaulted", variant: "warning" },
  missing: { label: "Missing", variant: "danger" },
};

interface ReviewState {
  status: "ready" | "needs_clarification";
  draft: WorkloadFormDraft;
  fieldProvenance: FieldProvenanceMap;
  missingFields: WorkloadFieldName[];
  clarificationMessage: string | null;
  hasAmbiguityClarification: boolean;
  assumptions: string[];
  metadata: IntakeMetadata;
}

function extractedToDraft(fields: ExtractedWorkloadFields): WorkloadFormDraft {
  return {
    workloadId: fields.workloadId ?? "",
    currentModelId: fields.currentModelId ?? "",
    monthlyRequests:
      fields.monthlyRequests !== null ? String(fields.monthlyRequests) : "",
    averageInputTokens:
      fields.averageInputTokens !== null
        ? String(fields.averageInputTokens)
        : "",
    averageOutputTokens:
      fields.averageOutputTokens !== null
        ? String(fields.averageOutputTokens)
        : "",
    taskType: fields.taskType ?? "chat",
    qualityRequirement: fields.qualityRequirement ?? "good_enough",
    repeatedInputPercent:
      fields.repeatedInputPercent !== null
        ? String(fields.repeatedInputPercent)
        : "",
    batchablePercent:
      fields.batchablePercent !== null ? String(fields.batchablePercent) : "",
  };
}

function ProvenanceBadge({ provenance }: { provenance: FieldProvenance }) {
  const meta = PROVENANCE_META[provenance];
  return (
    <Badge variant={meta.variant} className="px-1.5 py-0.5 text-[10px]">
      {meta.label}
    </Badge>
  );
}

export interface PlainEnglishIntakeProps {
  existingWorkloads: readonly Workload[];
  catalog?: readonly ModelPricing[];
  onConfirmWorkload: (workload: Workload) => void;
  onFocusManualForm?: () => void;
}

/**
 * Plain-English LLM Workload Intake section.
 * Calls the server-side `/api/workload-intake` route (Gemini structured JSON extraction)
 * and requires explicit user review and editing before confirming into the calculator.
 */
export function PlainEnglishIntake({
  existingWorkloads,
  catalog = MODEL_CATALOG,
  onConfirmWorkload,
  onFocusManualForm,
}: PlainEnglishIntakeProps) {
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [review, setReview] = useState<ReviewState | null>(null);
  const [reviewErrors, setReviewErrors] =
    useState<ParsedValidationErrors>(EMPTY_ERRORS);
  const [confirmedNotice, setConfirmedNotice] = useState<string | null>(null);

  const providerGroups = useMemo(
    () => groupModelsByProvider(catalog),
    [catalog],
  );

  async function handleAnalyse() {
    setErrorMessage(null);
    setConfirmedNotice(null);
    setReviewErrors(EMPTY_ERRORS);

    const trimmed = description.trim();
    if (!trimmed) {
      setErrorMessage(
        "Please describe your workload first, or use the manual workload form below.",
      );
      return;
    }

    if (trimmed.length > MAX_INTAKE_DESCRIPTION_CHARS) {
      setErrorMessage(
        `Description must be ${MAX_INTAKE_DESCRIPTION_CHARS} characters or fewer.`,
      );
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/workload-intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: trimmed,
          existingWorkloadIds: existingWorkloads.map((w) => w.workloadId),
        }),
      });

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        setErrorMessage(
          "Received an unreadable response from the AI intake endpoint. Please use the manual workload form below.",
        );
        return;
      }

      if (!response.ok) {
        const errPayload = payload as Partial<IntakeApiErrorResponse>;
        setErrorMessage(
          errPayload.error ??
            "AI workload extraction failed. Please use the manual workload form below.",
        );
        return;
      }

      const data = payload as IntakeApiSuccessResponse;
      setReview({
        status: data.status,
        draft: extractedToDraft(data.workload),
        fieldProvenance: data.fieldProvenance,
        missingFields: data.missingFields,
        clarificationMessage: data.clarificationMessage,
        hasAmbiguityClarification:
          data.status === "needs_clarification" &&
          data.missingFields.length === 0,
        assumptions: data.assumptions,
        metadata: data.metadata,
      });
    } catch {
      setErrorMessage(
        "Could not reach the AI intake service. Check your connection or use the manual workload form below.",
      );
    } finally {
      setLoading(false);
    }
  }

  function handleReviewFieldChange(
    field: WorkloadFieldName,
    value: string,
  ) {
    setReview((prev) => {
      if (!prev) return prev;
      const isEmptyValue = value.trim() === "";
      const nextMissingFields = isEmptyValue
        ? prev.missingFields.includes(field)
          ? prev.missingFields
          : [...prev.missingFields, field]
        : prev.missingFields.filter((item) => item !== field);

      let nextStatus = prev.status;
      let nextClarificationMessage = prev.clarificationMessage;

      if (nextMissingFields.length > 0) {
        nextStatus = "needs_clarification";
        if (
          !prev.hasAmbiguityClarification &&
          nextMissingFields.length !== prev.missingFields.length
        ) {
          nextClarificationMessage = `Please review and supply missing or ambiguous field(s): ${nextMissingFields.join(", ")}.`;
        }
      } else if (!prev.hasAmbiguityClarification) {
        nextStatus = "ready";
        nextClarificationMessage = null;
      }

      return {
        ...prev,
        status: nextStatus,
        draft: { ...prev.draft, [field]: value },
        fieldProvenance: {
          ...prev.fieldProvenance,
          [field]: isEmptyValue ? "missing" : "explicit",
        },
        missingFields: nextMissingFields,
        clarificationMessage: nextClarificationMessage,
      };
    });

    if (reviewErrors.messages.length > 0) {
      const nextFieldErrors = { ...reviewErrors.fieldErrors };
      delete nextFieldErrors[field];
      setReviewErrors({
        fieldErrors: nextFieldErrors,
        messages:
          Object.keys(nextFieldErrors).length > 0 ? reviewErrors.messages : [],
      });
    }
  }

  function handleConfirmReviewedWorkload() {
    if (!review) return;

    const candidate = draftToWorkload(review.draft);
    const nextList = [...existingWorkloads, candidate];
    const targetIndex = existingWorkloads.length;

    try {
      const validated = validateWorkloads(nextList, catalog);
      const confirmed = validated[targetIndex];
      if (!confirmed) {
        setReviewErrors({
          fieldErrors: {},
          messages: ["Could not confirm the reviewed workload."],
        });
        return;
      }
      onConfirmWorkload(confirmed);
      setReview(null);
      setReviewErrors(EMPTY_ERRORS);
      setDescription("");
      setConfirmedNotice(
        `Added reviewed workload "${confirmed.workloadId}" to the calculator.`,
      );
    } catch (error) {
      if (error instanceof CostEngineValidationError) {
        setReviewErrors(mapValidationError(error, targetIndex));
        return;
      }
      setReviewErrors({
        fieldErrors: {},
        messages: [
          "Please review all highlighted fields before adding this workload.",
        ],
      });
    }
  }

  function handleReturnToManual() {
    setReview(null);
    setReviewErrors(EMPTY_ERRORS);
    onFocusManualForm?.();
  }

  const fieldError = (field: WorkloadFormField) =>
    reviewErrors.fieldErrors[field];

  return (
    <section
      aria-labelledby="plain-english-intake-heading"
      className="rounded-2xl border border-indigo-400/25 bg-[#0b1328]/90 p-5 shadow-xl shadow-black/20 sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="plain-english-intake-heading"
              className="flex items-center gap-2 text-lg font-semibold tracking-tight text-slate-50"
            >
              <Sparkles
                className="h-4 w-4 text-violet-300"
                aria-hidden="true"
              />
              Plain-English Workload Intake
            </h2>
            <Badge variant="accent" className="px-2 py-0.5 text-[10px]">
              Gemini extraction only
            </Badge>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Describe your LLM usage in normal English to pre-fill a draft for
            review. All costs and optimizations are computed deterministically
            by Meterline&apos;s TypeScript engine.
          </p>
        </div>
      </div>

      {confirmedNotice && (
        <div
          role="status"
          className="mb-4 rounded-xl border border-emerald-400/35 bg-emerald-950/25 px-3.5 py-2.5 text-xs text-emerald-100"
        >
          {confirmedNotice}
        </div>
      )}

      {!review ? (
        <div className="space-y-3">
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="intake-description"
                className="text-xs font-medium text-slate-200"
              >
                Describe your workload
              </label>
              <button
                type="button"
                onClick={() => {
                  setDescription(EXAMPLE_DESCRIPTION);
                  setErrorMessage(null);
                  setConfirmedNotice(null);
                }}
                disabled={loading}
                className="text-xs font-medium text-indigo-300 transition-colors hover:text-indigo-200 disabled:opacity-50"
              >
                Use example description
              </button>
            </div>
            <textarea
              id="intake-description"
              name="intakeDescription"
              rows={4}
              maxLength={MAX_INTAKE_DESCRIPTION_CHARS}
              value={description}
              disabled={loading}
              onChange={(event) => {
                setDescription(event.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="e.g. We summarize 40,000 support tickets a month on gpt-6.3-astra with ~1,800 input tokens and ~300 output tokens..."
              className="w-full resize-y rounded-lg border border-slate-700/80 bg-[#060b18]/90 px-3 py-2.5 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 transition-colors focus:border-indigo-400/70 focus:outline-none focus:ring-2 focus:ring-indigo-400/30 disabled:opacity-60"
            />
            <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
              <span>You will review and edit all fields before adding.</span>
              <span className="font-mono">
                {description.length} / {MAX_INTAKE_DESCRIPTION_CHARS}
              </span>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-rose-400/35 bg-rose-950/35 p-3.5 text-xs text-rose-100"
            >
              <div className="flex items-start gap-2">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-rose-300"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <p>{errorMessage}</p>
                  <p className="text-rose-200/90">
                    Manual entry below remains fully available.
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              onClick={handleAnalyse}
              disabled={loading || description.trim().length === 0}
            >
              {loading ? (
                <>
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Analysing description…
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  Analyse description
                </>
              )}
            </Button>
          </div>
        </div>
      ) : (
        <div
          aria-labelledby="intake-review-heading"
          className="space-y-4 rounded-xl border border-slate-700/80 bg-[#060b18]/65 p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3
                id="intake-review-heading"
                className="text-sm font-semibold text-slate-50"
              >
                Review extracted workload before adding
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Extracted with{" "}
                <span className="font-mono text-slate-300">
                  {review.metadata.model}
                </span>
                . Edit any field below, then confirm to add it to the
                calculator.
              </p>
            </div>
            <Badge
              variant={
                review.status === "ready" ? "success" : "warning"
              }
            >
              {review.status === "ready"
                ? "Ready to confirm"
                : "Needs clarification"}
            </Badge>
          </div>

          {review.clarificationMessage && (
            <div
              role="status"
              className="rounded-lg border border-amber-400/35 bg-amber-950/25 p-3 text-xs text-amber-100"
            >
              <div className="flex items-start gap-2">
                <Info
                  className="mt-0.5 h-4 w-4 shrink-0 text-amber-300"
                  aria-hidden="true"
                />
                <span>{review.clarificationMessage}</span>
              </div>
            </div>
          )}

          {review.assumptions.length > 0 && (
            <div className="rounded-lg border border-indigo-400/25 bg-indigo-950/20 p-3 text-xs text-indigo-100">
              <p className="font-medium text-indigo-100">
                Inferred / defaulted notes
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-indigo-200/90">
                {review.assumptions.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </div>
          )}

          {reviewErrors.messages.length > 0 && (
            <div
              role="alert"
              className="rounded-lg border border-rose-400/35 bg-rose-950/35 p-3 text-xs text-rose-100"
            >
              <p className="font-medium">
                Please fix the highlighted fields before confirming:
              </p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-rose-200">
                {reviewErrors.messages.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <div className="mb-1 flex items-center justify-between gap-2">
                <label
                  htmlFor="review-workload-id"
                  className="text-xs font-medium text-slate-200"
                >
                  Workload ID
                </label>
                <ProvenanceBadge
                  provenance={review.fieldProvenance.workloadId}
                />
              </div>
              <input
                id="review-workload-id"
                type="text"
                value={review.draft.workloadId}
                onChange={(e) =>
                  handleReviewFieldChange("workloadId", e.target.value)
                }
                aria-invalid={Boolean(fieldError("workloadId"))}
                className={cn(
                  inputBaseClass,
                  fieldError("workloadId") && inputErrorClass,
                )}
              />
              {fieldError("workloadId") && (
                <p className="mt-1 text-xs text-rose-300">
                  {fieldError("workloadId")}
                </p>
              )}
            </div>

            <div className="sm:col-span-2">
              <div className="mb-1 flex items-center justify-between gap-2">
                <label
                  htmlFor="review-model-id"
                  className="text-xs font-medium text-slate-200"
                >
                  Current AI model
                </label>
                <ProvenanceBadge
                  provenance={review.fieldProvenance.currentModelId}
                />
              </div>
              <select
                id="review-model-id"
                value={review.draft.currentModelId}
                onChange={(e) =>
                  handleReviewFieldChange("currentModelId", e.target.value)
                }
                aria-invalid={Boolean(fieldError("currentModelId"))}
                className={cn(
                  inputBaseClass,
                  "cursor-pointer",
                  fieldError("currentModelId") && inputErrorClass,
                )}
              >
                <option value="">Select a model from catalog…</option>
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
                <p className="mt-1 text-xs text-rose-300">
                  {fieldError("currentModelId")}
                </p>
              )}
            </div>

            <div className="sm:col-span-2">
              <div className="mb-1 flex items-center justify-between gap-2">
                <label
                  htmlFor="review-monthly-requests"
                  className="text-xs font-medium text-slate-200"
                >
                  Monthly request count
                </label>
                <ProvenanceBadge
                  provenance={review.fieldProvenance.monthlyRequests}
                />
              </div>
              <input
                id="review-monthly-requests"
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={review.draft.monthlyRequests}
                onChange={(e) =>
                  handleReviewFieldChange("monthlyRequests", e.target.value)
                }
                aria-invalid={Boolean(fieldError("monthlyRequests"))}
                className={cn(
                  inputBaseClass,
                  "font-mono",
                  fieldError("monthlyRequests") && inputErrorClass,
                )}
              />
              {fieldError("monthlyRequests") && (
                <p className="mt-1 text-xs text-rose-300">
                  {fieldError("monthlyRequests")}
                </p>
              )}
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label
                  htmlFor="review-input-tokens"
                  className="text-xs font-medium text-slate-200"
                >
                  Avg input tokens
                </label>
                <ProvenanceBadge
                  provenance={review.fieldProvenance.averageInputTokens}
                />
              </div>
              <input
                id="review-input-tokens"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={review.draft.averageInputTokens}
                onChange={(e) =>
                  handleReviewFieldChange("averageInputTokens", e.target.value)
                }
                aria-invalid={Boolean(fieldError("averageInputTokens"))}
                className={cn(
                  inputBaseClass,
                  "font-mono",
                  fieldError("averageInputTokens") && inputErrorClass,
                )}
              />
              {fieldError("averageInputTokens") && (
                <p className="mt-1 text-xs text-rose-300">
                  {fieldError("averageInputTokens")}
                </p>
              )}
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label
                  htmlFor="review-output-tokens"
                  className="text-xs font-medium text-slate-200"
                >
                  Avg output tokens
                </label>
                <ProvenanceBadge
                  provenance={review.fieldProvenance.averageOutputTokens}
                />
              </div>
              <input
                id="review-output-tokens"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={review.draft.averageOutputTokens}
                onChange={(e) =>
                  handleReviewFieldChange("averageOutputTokens", e.target.value)
                }
                aria-invalid={Boolean(fieldError("averageOutputTokens"))}
                className={cn(
                  inputBaseClass,
                  "font-mono",
                  fieldError("averageOutputTokens") && inputErrorClass,
                )}
              />
              {fieldError("averageOutputTokens") && (
                <p className="mt-1 text-xs text-rose-300">
                  {fieldError("averageOutputTokens")}
                </p>
              )}
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label
                  htmlFor="review-task-type"
                  className="text-xs font-medium text-slate-200"
                >
                  Task type
                </label>
                <ProvenanceBadge provenance={review.fieldProvenance.taskType} />
              </div>
              <select
                id="review-task-type"
                value={review.draft.taskType}
                onChange={(e) =>
                  handleReviewFieldChange(
                    "taskType",
                    e.target.value as TaskType,
                  )
                }
                className={cn(inputBaseClass, "cursor-pointer")}
              >
                {TASK_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label
                  htmlFor="review-quality-requirement"
                  className="text-xs font-medium text-slate-200"
                >
                  Quality requirement
                </label>
                <ProvenanceBadge
                  provenance={review.fieldProvenance.qualityRequirement}
                />
              </div>
              <select
                id="review-quality-requirement"
                value={review.draft.qualityRequirement}
                onChange={(e) =>
                  handleReviewFieldChange(
                    "qualityRequirement",
                    e.target.value as QualityRequirement,
                  )
                }
                className={cn(inputBaseClass, "cursor-pointer")}
              >
                {QUALITY_REQUIREMENT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label
                  htmlFor="review-repeated-input"
                  className="text-xs font-medium text-slate-200"
                >
                  Repeated prefix (%)
                </label>
                <ProvenanceBadge
                  provenance={review.fieldProvenance.repeatedInputPercent}
                />
              </div>
              <input
                id="review-repeated-input"
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step="any"
                value={review.draft.repeatedInputPercent}
                onChange={(e) =>
                  handleReviewFieldChange(
                    "repeatedInputPercent",
                    e.target.value,
                  )
                }
                aria-invalid={Boolean(fieldError("repeatedInputPercent"))}
                className={cn(
                  inputBaseClass,
                  "font-mono",
                  fieldError("repeatedInputPercent") && inputErrorClass,
                )}
              />
              {fieldError("repeatedInputPercent") && (
                <p className="mt-1 text-xs text-rose-300">
                  {fieldError("repeatedInputPercent")}
                </p>
              )}
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label
                  htmlFor="review-batchable-percent"
                  className="text-xs font-medium text-slate-200"
                >
                  Batchable (%)
                </label>
                <ProvenanceBadge
                  provenance={review.fieldProvenance.batchablePercent}
                />
              </div>
              <input
                id="review-batchable-percent"
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step="any"
                value={review.draft.batchablePercent}
                onChange={(e) =>
                  handleReviewFieldChange("batchablePercent", e.target.value)
                }
                aria-invalid={Boolean(fieldError("batchablePercent"))}
                className={cn(
                  inputBaseClass,
                  "font-mono",
                  fieldError("batchablePercent") && inputErrorClass,
                )}
              />
              {fieldError("batchablePercent") && (
                <p className="mt-1 text-xs text-rose-300">
                  {fieldError("batchablePercent")}
                </p>
              )}
            </div>
          </div>

          <p className="text-[11px] text-slate-400">
            Intake guard: process-local daily cap (${review.metadata.budget.dailyLimitUsd.toFixed(2)} limit, estimated max ${review.metadata.estimatedRequestCostUsd.toFixed(5)} for this request — not globally enforced across restarts/instances).
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button type="button" onClick={handleConfirmReviewedWorkload}>
              <Check className="h-4 w-4" aria-hidden="true" />
              Confirm &amp; add workload
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={handleReturnToManual}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Return to manual entry
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
