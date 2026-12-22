import {
  AlertTriangle,
  Info,
  Layers,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type {
  CostEngineResult,
  SavingsClassification,
  SourceVerificationStatus,
} from "@/lib/cost-engine/types";
import {
  formatPercent,
  formatUsd,
  PORTFOLIO_PRICING_LABELS,
  PRICING_AVAILABILITY_LABELS,
  SAVINGS_CLASSIFICATION_LABELS,
  SOURCE_VERIFICATION_LABELS,
} from "@/lib/calculator/draft";
import { Badge } from "@/components/ui/badge";

export interface CalculationResultsProps {
  result: CostEngineResult | null;
  calculationError?: string | null;
}

function getSavingsBadgeVariant(
  classification: SavingsClassification,
): "success" | "warning" | "danger" {
  switch (classification) {
    case "officially_verified":
      return "success";
    case "estimate":
      return "warning";
    case "unavailable":
      return "danger";
  }
}

function getVerificationBadgeVariant(
  status: SourceVerificationStatus,
): "success" | "warning" | "danger" {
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
 * Displays deterministic outputs from `calculateCosts(workloads)`.
 * Uses `result.display` values for all portfolio monetary figures and never
 * renders `null` pricing as `$0.00` or estimate-only savings as verified.
 */
export function CalculationResults({
  result,
  calculationError = null,
}: CalculationResultsProps) {
  if (calculationError) {
    return (
      <section
        aria-labelledby="results-heading"
        className="rounded-2xl border border-rose-400/35 bg-rose-950/25 p-5 sm:p-6"
      >
        <h2
          id="results-heading"
          className="text-lg font-semibold tracking-tight text-rose-100"
        >
          Optimization results unavailable
        </h2>
        <p role="alert" className="mt-2 text-sm text-rose-200">
          {calculationError}
        </p>
      </section>
    );
  }

  if (!result) {
    return (
      <section
        aria-labelledby="results-heading"
        className="rounded-2xl border border-slate-800/80 bg-[#0b1328]/90 p-6 text-center shadow-xl shadow-black/20"
      >
        <h2
          id="results-heading"
          className="text-lg font-semibold tracking-tight text-slate-50"
        >
          Cost optimization results
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
          Add at least one valid workload to run Meterline&apos;s deterministic
          5-stage cost engine.
        </p>
      </section>
    );
  }

  const isIncomplete = result.pricingStatus === "incomplete";
  const isEstimate = result.estimateOnly;
  const committedCapacityApplied = result.workloads.some(
    (workload) => workload.stages.capacity.applied,
  );
  const committedPercent = result.config.committedCapacityDiscountPercent;

  const displayStages = [
    {
      id: "downgrade",
      label: "Stage A: Model downgrade",
      costAfter: result.display.costAfterDowngrade,
      savings: result.display.savingsDowngrade,
      isAssumption: false,
    },
    {
      id: "caching",
      label: "Stage B: Prompt caching",
      costAfter: result.display.costAfterCaching,
      savings: result.display.savingsCaching,
      isAssumption: false,
    },
    {
      id: "batch",
      label: "Stage C: Batch processing",
      costAfter: result.display.costAfterBatch,
      savings: result.display.savingsBatch,
      isAssumption: false,
    },
    {
      id: "routing",
      label: "Stage D: Smart routing",
      costAfter: result.display.costAfterRouting,
      savings: result.display.savingsRouting,
      isAssumption: false,
    },
    {
      id: "capacity",
      label: `Stage E: Committed capacity (${committedPercent}% assumption)`,
      costAfter: result.display.finalMonthlyCost,
      savings: result.display.savingsCapacity,
      isAssumption: true,
    },
  ];

  return (
    <section
      aria-labelledby="results-heading"
      className="space-y-5 rounded-2xl border border-slate-800/80 bg-[#0b1328]/90 p-5 shadow-xl shadow-black/20 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="results-heading"
            className="text-lg font-semibold tracking-tight text-slate-50"
          >
            Cost optimization results
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Deterministic 5-stage pipeline across {result.workloads.length}{" "}
            workload{result.workloads.length === 1 ? "" : "s"} ({result.currency}
            ).
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Badge variant={isIncomplete ? "danger" : "accent"}>
            Pricing: {PORTFOLIO_PRICING_LABELS[result.pricingStatus]}
          </Badge>
          <Badge variant={getSavingsBadgeVariant(result.savingsClassification)}>
            {result.savingsClassification === "officially_verified" ? (
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {SAVINGS_CLASSIFICATION_LABELS[result.savingsClassification]}
          </Badge>
        </div>
      </div>

      {/* Prominent Estimate / Incomplete / Source Verification notices */}
      {isIncomplete && (
        <div
          role="note"
          className="rounded-xl border border-rose-400/35 bg-rose-950/30 p-4 text-xs text-rose-100"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-rose-300"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold text-rose-100">
                Incomplete portfolio pricing — missing prices are never treated
                as $0.00
              </p>
              <p className="mt-1 leading-relaxed text-rose-200/95">
                Base pricing is missing for workload(s):{" "}
                <span className="font-mono">
                  {result.unpricedWorkloadIds.join(", ")}
                </span>
                . Complete portfolio totals are reported as{" "}
                <strong>Unavailable</strong>.
              </p>
            </div>
          </div>
        </div>
      )}

      {!isIncomplete && isEstimate && (
        <div
          role="note"
          className="rounded-xl border border-amber-400/35 bg-amber-950/25 p-4 text-xs text-amber-100"
        >
          <div className="flex items-start gap-2.5">
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-300"
              aria-hidden="true"
            />
            <p className="leading-relaxed">
              <strong>Estimate only — not officially verified savings.</strong>{" "}
              Figures rely on catalogued rates that are not all directly
              verified against official provider pages, have partial/preview/
              conflicting status, or include the {committedPercent}%
              committed-capacity assignment assumption.
            </p>
          </div>
        </div>
      )}

      {/* Primary KPI cards using result.display */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-800/90 bg-[#060b18]/75 p-4">
          <p className="text-xs font-medium text-slate-400">
            Current monthly cost
          </p>
          <p
            data-testid="current-monthly-cost"
            className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-slate-50"
          >
            {formatUsd(result.display.currentMonthlyCost)}
          </p>
        </div>

        <div className="rounded-xl border border-indigo-400/30 bg-indigo-950/20 p-4">
          <p className="text-xs font-medium text-indigo-200/80">
            Optimized monthly cost
          </p>
          <p
            data-testid="optimized-monthly-cost"
            className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-indigo-100"
          >
            {formatUsd(result.display.finalMonthlyCost)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#060b18]/75 p-4">
          <p className="text-xs font-medium text-slate-400">Monthly savings</p>
          <p
            data-testid="monthly-savings"
            className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-violet-200"
          >
            {formatUsd(result.display.monthlySavings)}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {formatPercent(result.display.savingsPercent)} reduction
            {isEstimate && !isIncomplete ? " (estimate)" : ""}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#060b18]/75 p-4">
          <p className="text-xs font-medium text-slate-400">Annual savings</p>
          <p
            data-testid="annual-savings"
            className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-violet-200"
          >
            {formatUsd(result.display.annualSavings)}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            12× monthly savings
            {isEstimate && !isIncomplete ? " (estimate)" : ""}
          </p>
        </div>
      </div>

      {/* Calculable subset summary when portfolio is incomplete */}
      {isIncomplete && result.pricedOnlyTotals.workloadCount > 0 && (
        <div className="rounded-xl border border-slate-700/80 bg-[#060b18]/60 p-4 text-xs">
          <p className="font-medium text-slate-200">
            Calculable subset only ({result.pricedOnlyTotals.workloadCount}{" "}
            priced workload
            {result.pricedOnlyTotals.workloadCount === 1 ? "" : "s"} — excludes
            unpriced items)
          </p>
          <dl className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <dt className="text-slate-400">Current / mo</dt>
              <dd className="font-mono text-slate-100">
                {formatUsd(result.display.pricedOnly.currentMonthlyCost)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Optimized / mo</dt>
              <dd className="font-mono text-slate-100">
                {formatUsd(result.display.pricedOnly.finalMonthlyCost)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Savings / mo</dt>
              <dd className="font-mono text-violet-200">
                {formatUsd(result.display.pricedOnly.monthlySavings)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Savings / yr</dt>
              <dd className="font-mono text-violet-200">
                {formatUsd(result.display.pricedOnly.annualSavings)}
              </dd>
            </div>
          </dl>
        </div>
      )}

      {/* Status metadata strip */}
      <dl className="grid gap-3 rounded-xl border border-slate-800/80 bg-[#060b18]/60 p-4 text-xs sm:grid-cols-3">
        <div>
          <dt className="text-slate-400">Pricing completeness</dt>
          <dd className="mt-1 font-medium text-slate-100">
            {PORTFOLIO_PRICING_LABELS[result.pricingStatus]} (
            {PRICING_AVAILABILITY_LABELS[result.pricingAvailability]})
          </dd>
        </div>
        <div>
          <dt className="text-slate-400">Savings classification</dt>
          <dd className="mt-1 font-medium text-slate-100">
            {SAVINGS_CLASSIFICATION_LABELS[result.savingsClassification]}
          </dd>
        </div>
        <div>
          <dt className="text-slate-400">Source verification status</dt>
          <dd className="mt-1">
            <Badge
              variant={getVerificationBadgeVariant(
                result.sourceVerificationStatus,
              )}
              className="px-2 py-0.5 text-[11px]"
            >
              {SOURCE_VERIFICATION_LABELS[result.sourceVerificationStatus]}
            </Badge>
          </dd>
        </div>
      </dl>

      {/* 20% Committed-capacity assumption callout */}
      <div className="rounded-xl border border-indigo-400/25 bg-indigo-950/20 p-4 text-xs text-indigo-100">
        <div className="flex items-start gap-2.5">
          <Layers
            className="mt-0.5 h-4 w-4 shrink-0 text-indigo-300"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold text-indigo-100">
              {committedPercent}% committed-capacity assignment assumption
            </p>
            <p className="mt-1 leading-relaxed text-indigo-200/90">
              {committedCapacityApplied
                ? `Stage E applies Meterline's flat ${committedPercent}% committed-capacity discount once to the remaining optimized spend after Stages A–D. This is an assignment assumption — not a verified public provider discount.`
                : `Stage E (${committedPercent}% committed-capacity assignment assumption) was not applied to these workloads (e.g., disabled, zero spend, or missing base pricing).`}
            </p>
          </div>
        </div>
      </div>

      {/* Stage-by-stage breakdown table */}
      <div>
        <h3 className="mb-2.5 text-sm font-semibold text-slate-100">
          Stage-by-stage breakdown
        </h3>
        <div className="overflow-x-auto rounded-xl border border-slate-800/80">
          <table className="w-full min-w-[420px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800/90 bg-[#060b18]/80 text-slate-400">
                <th className="px-3.5 py-2.5 font-medium">Optimization stage</th>
                <th className="px-3.5 py-2.5 text-right font-medium">
                  Cost after stage
                </th>
                <th className="px-3.5 py-2.5 text-right font-medium">
                  Stage savings
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {displayStages.map((stage) => (
                <tr key={stage.id} className="bg-[#060b18]/35">
                  <td className="px-3.5 py-2.5 text-slate-200">
                    <span>{stage.label}</span>
                    {stage.isAssumption && (
                      <Badge
                        variant="warning"
                        className="ml-2 px-1.5 py-0.5 text-[10px]"
                      >
                        Assumption
                      </Badge>
                    )}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono text-slate-100">
                    {formatUsd(stage.costAfter)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono text-violet-200">
                    {formatUsd(stage.savings)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Per-workload breakdown */}
      <div>
        <h3 className="mb-2.5 text-sm font-semibold text-slate-100">
          Per-workload breakdown
        </h3>
        <div className="space-y-2.5">
          {result.workloads.map((workload) => (
            <div
              key={workload.workloadId}
              className="rounded-xl border border-slate-800/80 bg-[#060b18]/55 p-3.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold text-slate-100">
                    {workload.workloadId}
                  </span>
                  <span className="text-slate-400">
                    ({workload.currentModelId})
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge
                    variant={getSavingsBadgeVariant(
                      workload.savingsClassification,
                    )}
                    className="px-2 py-0.5 text-[10px]"
                  >
                    {
                      SAVINGS_CLASSIFICATION_LABELS[
                        workload.savingsClassification
                      ]
                    }
                  </Badge>
                  <Badge
                    variant={getVerificationBadgeVariant(
                      workload.sourceVerificationStatus,
                    )}
                    className="px-2 py-0.5 text-[10px]"
                  >
                    {
                      SOURCE_VERIFICATION_LABELS[
                        workload.sourceVerificationStatus
                      ]
                    }
                  </Badge>
                </div>
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <span className="text-slate-400">Current / mo</span>
                  <p className="font-mono text-slate-100">
                    {formatUsd(workload.currentMonthlyCost)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400">Optimized / mo</span>
                  <p className="font-mono text-indigo-200">
                    {formatUsd(workload.finalMonthlyCost)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400">Savings / mo</span>
                  <p className="font-mono text-violet-200">
                    {formatUsd(workload.monthlySavings)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400">Recommended</span>
                  <p className="font-mono text-slate-200">
                    {workload.recommendedModels.mode === "single"
                      ? workload.recommendedModels.primaryModelId
                      : workload.recommendedModels.mode === "routed"
                        ? `${workload.recommendedModels.easyModelId} / ${workload.recommendedModels.hardModelId}`
                        : "Unavailable"}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Engine warnings */}
      <div>
        <h3 className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-slate-100">
          <AlertTriangle
            className="h-4 w-4 text-amber-300"
            aria-hidden="true"
          />
          Engine warnings ({result.warnings.length})
        </h3>
        {result.warnings.length === 0 ? (
          <p className="text-xs text-slate-400">
            No warnings reported for this run.
          </p>
        ) : (
          <ul
            aria-label="Engine warnings"
            className="space-y-2 rounded-xl border border-amber-400/25 bg-amber-950/20 p-4 text-xs leading-relaxed text-amber-100/95"
          >
            {result.warnings.map((warning) => (
              <li key={warning} className="flex items-start gap-2">
                <span
                  aria-hidden="true"
                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300"
                />
                <span>{warning}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
