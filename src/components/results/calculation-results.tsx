import {
  AlertTriangle,
  ChevronDown,
  Info,
  Layers,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type {
  CostEngineResult,
  SavingsClassification,
  SourceVerificationStatus,
  Workload,
} from "@/lib/cost-engine/types";
import {
  formatPercent,
  formatUsd,
  PORTFOLIO_PRICING_LABELS,
  PRICING_AVAILABILITY_LABELS,
  SAVINGS_CLASSIFICATION_LABELS,
  SOURCE_VERIFICATION_LABELS,
} from "@/lib/calculator/draft";
import {
  buildSavingsChartModel,
  getSmartCta,
  hasValidSavingsPercent,
} from "@/lib/dashboard/analytics";
import { Badge } from "@/components/ui/badge";
import { SavingsChart } from "@/components/results/savings-chart";
import { ModelComparison } from "@/components/results/model-comparison";
import { SmartCta } from "@/components/results/smart-cta";
import { ReportPreview } from "@/components/results/report-preview";

export interface CalculationResultsProps {
  result: CostEngineResult | null;
  workloads?: readonly Workload[];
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
 * Executive cost overview dashboard displaying deterministic outputs from
 * `calculateCosts(workloads)`. Reuses `result.display` for all portfolio
 * monetary figures, never renders `null` pricing as `$0.00`, and never presents
 * estimate-only results as confirmed savings.
 */
export function CalculationResults({
  result,
  workloads = [],
  calculationError = null,
}: CalculationResultsProps) {
  if (calculationError) {
    return (
      <section
        aria-labelledby="results-heading"
        className="rounded-xl border border-[#DC2626]/25 bg-[#FEF2F2] p-6"
      >
        <h2
          id="results-heading"
          className="text-lg font-semibold tracking-tight text-[#991B1B]"
        >
          Optimization results unavailable
        </h2>
        <p role="alert" className="mt-2 text-sm text-[#B91C1C]">
          {calculationError}
        </p>
      </section>
    );
  }

  if (!result) {
    return (
      <section
        aria-labelledby="results-heading"
        className="rounded-xl border border-[#E5E7EB] bg-white p-10 text-center shadow-xs"
      >
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[#6366F1]/20 bg-[#6366F1]/8 text-[#6366F1]">
          <Layers className="h-5 w-5" aria-hidden="true" />
        </div>
        <h2
          id="results-heading"
          className="mt-4 text-lg font-semibold tracking-tight text-[#172033]"
        >
          Cost optimization dashboard
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#667085]">
          Add at least one valid workload using the plain-English intake or
          manual form to inspect spend, optimization stage savings, and eligible
          model comparisons.
        </p>
      </section>
    );
  }

  const isIncomplete = result.pricingStatus === "incomplete";
  const isEstimate = result.estimateOnly;
  const showSavingsPercent = hasValidSavingsPercent(result);
  const committedCapacityApplied = result.workloads.some(
    (workload) => workload.stages.capacity.applied,
  );
  const committedPercent = result.config.committedCapacityDiscountPercent;
  const chartModel = buildSavingsChartModel(result);
  const smartCta = getSmartCta(result);

  const displayStages = [
    {
      id: "downgrade" as const,
      label: "Stage A: Model downgrade",
      description:
        "Switches eligible requests to the cheapest matching catalog tier.",
      costAfter: result.display.costAfterDowngrade,
      savings: result.display.savingsDowngrade,
      isAssumption: false,
      appliedCount: result.workloads.filter((w) => w.stages.downgrade.applied)
        .length,
    },
    {
      id: "caching" as const,
      label: "Stage B: Prompt caching",
      description: "Applies cached input read rates to repeated prefixes only.",
      costAfter: result.display.costAfterCaching,
      savings: result.display.savingsCaching,
      isAssumption: false,
      appliedCount: result.workloads.filter((w) => w.stages.caching.applied)
        .length,
    },
    {
      id: "batch" as const,
      label: "Stage C: Batch processing",
      description:
        "Applies 24-hour batch pricing strictly to eligible request shares.",
      costAfter: result.display.costAfterBatch,
      savings: result.display.savingsBatch,
      isAssumption: false,
      appliedCount: result.workloads.filter((w) => w.stages.batch.applied)
        .length,
    },
    {
      id: "routing" as const,
      label: "Stage D: Smart routing",
      description:
        "Splits traffic between cheaper easy-tier and retained hard-tier models.",
      costAfter: result.display.costAfterRouting,
      savings: result.display.savingsRouting,
      isAssumption: false,
      appliedCount: result.workloads.filter((w) => w.stages.routing.applied)
        .length,
    },
    {
      id: "capacity" as const,
      label: `Stage E: Committed capacity (${committedPercent}% assumption)`,
      description:
        "Assignment assumption — not a verified public provider discount.",
      costAfter: result.display.finalMonthlyCost,
      savings: result.display.savingsCapacity,
      isAssumption: true,
      appliedCount: result.workloads.filter((w) => w.stages.capacity.applied)
        .length,
    },
  ];

  return (
    <div aria-labelledby="results-heading" className="space-y-6">
      {/* Section Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#667085]">
            Cost Overview
          </p>
          <h2
            id="results-heading"
            className="mt-1 text-xl font-semibold tracking-tight text-[#172033]"
          >
            Cost optimization dashboard
          </h2>
          <p className="mt-0.5 text-xs text-[#667085]">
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

      {/* Prominent Incomplete / Estimate-Only notices near KPIs */}
      {isIncomplete && (
        <div
          role="note"
          className="rounded-xl border border-[#DC2626]/25 bg-[#FEF2F2] p-4 text-xs text-[#991B1B]"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">
                Incomplete portfolio pricing — missing prices are never treated
                as $0.00
              </p>
              <p className="mt-1 leading-relaxed text-[#B91C1C]">
                Base pricing is missing for workload(s):{" "}
                <span className="font-mono font-medium">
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
          className="rounded-xl border border-[#D97706]/25 bg-[#FFFBEB] p-4 text-xs text-[#92400E]"
        >
          <div className="flex items-start gap-2.5">
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]"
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

      {/* 4-column executive KPI grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-[#667085]">
            Current monthly spend
          </p>
          <p
            data-testid="current-monthly-cost"
            className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#172033] tabular-nums xl:text-[28px]"
          >
            {formatUsd(result.display.currentMonthlyCost)}
          </p>
          <p className="mt-1.5 text-xs text-[#98A2B3]">
            Baseline unoptimized spend
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-[#667085]">
            Optimized monthly spend
          </p>
          <p
            data-testid="optimized-monthly-cost"
            className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#172033] tabular-nums xl:text-[28px]"
          >
            {formatUsd(result.display.finalMonthlyCost)}
          </p>
          <p className="mt-1.5 text-xs text-[#98A2B3]">
            After applicable pipeline stages
          </p>
        </div>

        <div className="rounded-xl border border-[#059669]/25 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-[#047857]">
            Monthly projected savings
          </p>
          <p
            data-testid="monthly-savings"
            className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#059669] tabular-nums xl:text-[28px]"
          >
            {formatUsd(result.display.monthlySavings)}
          </p>
          <p
            data-testid="savings-percent"
            className="mt-1.5 text-xs text-[#667085]"
          >
            {showSavingsPercent
              ? `${formatPercent(result.display.savingsPercent)} reduction${isEstimate ? " (estimate)" : ""}`
              : isIncomplete
                ? "Percentage unavailable (incomplete pricing)"
                : "Percentage N/A (zero baseline spend)"}
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-[#667085]">
            Annual projected savings
          </p>
          <p
            data-testid="annual-savings"
            className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#172033] tabular-nums xl:text-[28px]"
          >
            {formatUsd(result.display.annualSavings)}
          </p>
          <p className="mt-1.5 text-xs text-[#98A2B3]">
            12× monthly savings
            {isEstimate && !isIncomplete ? " (estimate)" : ""}
          </p>
        </div>
      </div>

      {/* Calculable subset summary when portfolio is incomplete */}
      {isIncomplete && result.pricedOnlyTotals.workloadCount > 0 && (
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 text-xs shadow-xs">
          <p className="font-semibold text-[#172033]">
            Calculable subset only ({result.pricedOnlyTotals.workloadCount}{" "}
            priced workload
            {result.pricedOnlyTotals.workloadCount === 1 ? "" : "s"} — excludes
            unpriced items)
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <dt className="text-[#667085]">Current / mo</dt>
              <dd className="mt-0.5 font-mono font-semibold text-[#172033] tabular-nums">
                {formatUsd(result.display.pricedOnly.currentMonthlyCost)}
              </dd>
            </div>
            <div>
              <dt className="text-[#667085]">Optimized / mo</dt>
              <dd className="mt-0.5 font-mono font-semibold text-[#172033] tabular-nums">
                {formatUsd(result.display.pricedOnly.finalMonthlyCost)}
              </dd>
            </div>
            <div>
              <dt className="text-[#667085]">Savings / mo</dt>
              <dd className="mt-0.5 font-mono font-semibold text-[#059669] tabular-nums">
                {formatUsd(result.display.pricedOnly.monthlySavings)}
              </dd>
            </div>
            <div>
              <dt className="text-[#667085]">Savings / yr</dt>
              <dd className="mt-0.5 font-mono font-semibold text-[#059669] tabular-nums">
                {formatUsd(result.display.pricedOnly.annualSavings)}
              </dd>
            </div>
          </dl>
        </div>
      )}

      {/* Status metadata strip */}
      <dl className="grid gap-4 rounded-xl border border-[#E5E7EB] bg-white p-4 text-xs shadow-xs sm:grid-cols-3 sm:px-5">
        <div>
          <dt className="text-[#667085]">Pricing completeness</dt>
          <dd className="mt-1 font-medium text-[#172033]">
            {PORTFOLIO_PRICING_LABELS[result.pricingStatus]} (
            {PRICING_AVAILABILITY_LABELS[result.pricingAvailability]})
          </dd>
        </div>
        <div>
          <dt className="text-[#667085]">Savings classification</dt>
          <dd className="mt-1 font-medium text-[#172033]">
            {SAVINGS_CLASSIFICATION_LABELS[result.savingsClassification]}
          </dd>
        </div>
        <div>
          <dt className="text-[#667085]">Source verification status</dt>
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

      {/* Smart threshold CTA */}
      <SmartCta recommendation={smartCta} />

      {/* Optimization performance section */}
      <section
        aria-labelledby="optimization-breakdown-heading"
        className="space-y-5 rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-xs sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3
              id="optimization-breakdown-heading"
              className="text-base font-semibold tracking-tight text-[#172033]"
            >
              Optimization performance
            </h3>
            <p className="mt-0.5 text-xs text-[#667085]">
              Sequential 5-stage pipeline (no double counting across stages)
            </p>
          </div>
        </div>

        <SavingsChart model={chartModel} />

        {/* 20% Committed-capacity assumption callout */}
        <div className="rounded-xl border border-[#D97706]/25 bg-[#FFFBEB] p-4 text-xs text-[#92400E]">
          <div className="flex items-start gap-2.5">
            <Layers
              className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold text-[#92400E]">
                {committedPercent}% committed-capacity assignment assumption
              </p>
              <p className="mt-1 leading-relaxed text-[#B45309]">
                {committedCapacityApplied
                  ? `Stage E applies Meterline's flat ${committedPercent}% committed-capacity discount once to the remaining optimized spend after Stages A–D. This is an assignment assumption — not a verified public provider discount.`
                  : `Stage E (${committedPercent}% committed-capacity assignment assumption) was not applied to these workloads (e.g., disabled, zero spend, or missing base pricing).`}
              </p>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-[#E5E7EB]">
          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F7F8FC] text-[11px] font-medium uppercase tracking-wider text-[#667085]">
                <th className="px-4 py-3">Optimization stage</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Cost after stage</th>
                <th className="px-4 py-3 text-right">Stage savings</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {displayStages.map((stage) => (
                <tr
                  key={stage.id}
                  className="bg-white transition-colors hover:bg-[#F7F8FC]"
                >
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-[#172033]">
                        {stage.label}
                      </span>
                      {stage.isAssumption && (
                        <Badge
                          variant="warning"
                          className="px-1.5 py-0 text-[10px]"
                        >
                          Assumption
                        </Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#667085]">
                      {stage.description}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-[#667085]">
                    {isIncomplete
                      ? "Incomplete"
                      : stage.appliedCount > 0
                        ? `Applied (${stage.appliedCount}/${result.workloads.length})`
                        : "Skipped"}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-[#172033] tabular-nums">
                    {formatUsd(stage.costAfter)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-semibold text-[#059669] tabular-nums">
                    {formatUsd(stage.savings)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Top-3 eligible model comparison */}
      <ModelComparison workloads={workloads} breakdowns={result.workloads} />

      {/* Per-workload breakdown (collapsed by default) */}
      <section
        aria-labelledby="per-workload-heading"
        className="space-y-3 rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-xs sm:p-6"
      >
        <div>
          <h3
            id="per-workload-heading"
            className="text-base font-semibold tracking-tight text-[#172033]"
          >
            Per-workload breakdown
          </h3>
          <p className="mt-0.5 text-xs text-[#667085]">
            Expand any workload to inspect stage-by-stage explanations.
          </p>
        </div>

        <div className="space-y-2.5">
          {result.workloads.map((workload) => (
            <details
              key={workload.workloadId}
              className="group rounded-lg border border-[#E5E7EB] bg-[#F7F8FC]/50 transition-colors open:bg-white"
            >
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]/50">
                <div className="flex flex-wrap items-center gap-2">
                  <ChevronDown
                    className="h-4 w-4 text-[#667085] transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                  <span className="font-mono text-sm font-semibold text-[#172033]">
                    {workload.workloadId}
                  </span>
                  <span className="text-[#667085]">
                    ({workload.currentModelId})
                  </span>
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

                <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                  <span className="text-[#667085]">
                    {formatUsd(workload.currentMonthlyCost)} →{" "}
                    <strong className="font-semibold text-[#172033]">
                      {formatUsd(workload.finalMonthlyCost)}
                    </strong>
                  </span>
                  <span className="font-semibold text-[#059669]">
                    Save {formatUsd(workload.monthlySavings)}/mo
                  </span>
                </div>
              </summary>

              <div className="border-t border-[#E5E7EB] px-4 py-4 text-xs">
                <div className="mb-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div>
                    <span className="text-[#667085]">Current / mo</span>
                    <p className="mt-0.5 font-mono font-semibold text-[#172033] tabular-nums">
                      {formatUsd(workload.currentMonthlyCost)}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#667085]">Optimized / mo</span>
                    <p className="mt-0.5 font-mono font-semibold text-[#172033] tabular-nums">
                      {formatUsd(workload.finalMonthlyCost)}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#667085]">Savings / mo</span>
                    <p className="mt-0.5 font-mono font-semibold text-[#059669] tabular-nums">
                      {formatUsd(workload.monthlySavings)}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#667085]">Recommended</span>
                    <p className="mt-0.5 font-mono font-medium text-[#172033]">
                      {workload.recommendedModels.mode === "single"
                        ? workload.recommendedModels.primaryModelId
                        : workload.recommendedModels.mode === "routed"
                          ? `${workload.recommendedModels.easyModelId} / ${workload.recommendedModels.hardModelId}`
                          : "Unavailable"}
                    </p>
                  </div>
                </div>

                <ul className="space-y-2 text-xs leading-relaxed text-[#667085]">
                  {(
                    [
                      "downgrade",
                      "caching",
                      "batch",
                      "routing",
                      "capacity",
                    ] as const
                  ).map((stageKey) => {
                    const outcome = workload.stages[stageKey];
                    return (
                      <li
                        key={stageKey}
                        className="rounded-lg border border-[#E5E7EB] bg-[#F7F8FC] px-3 py-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold capitalize text-[#172033]">
                            {stageKey}
                            {outcome.isAssumption ? " (assumption)" : ""}
                          </span>
                          <span className="font-mono text-[11px] text-[#667085] tabular-nums">
                            {outcome.applied ? "Applied" : "Skipped"} ·{" "}
                            {formatUsd(outcome.savings)}
                          </span>
                        </div>
                        <p className="mt-1 text-[#667085]">{outcome.reason}</p>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </details>
          ))}
        </div>
      </section>

      {/* Expandable Engine Warnings & Assumptions */}
      <section className="rounded-xl border border-[#E5E7EB] bg-white shadow-xs">
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]/50">
            <div className="flex items-center gap-2.5">
              <AlertTriangle
                className="h-4 w-4 text-[#D97706]"
                aria-hidden="true"
              />
              <h3 className="text-sm font-semibold text-[#172033]">
                Engine warnings &amp; assumptions ({result.warnings.length})
              </h3>
            </div>
            <ChevronDown
              className="h-4 w-4 text-[#667085] transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>

          <div className="border-t border-[#E5E7EB] px-5 py-4">
            {result.warnings.length === 0 ? (
              <p className="text-xs text-[#667085]">
                No warnings reported for this run.
              </p>
            ) : (
              <ul
                aria-label="Engine warnings"
                className="space-y-2 text-xs leading-relaxed text-[#667085]"
              >
                {result.warnings.map((warning) => (
                  <li
                    key={warning}
                    className="flex items-start gap-2.5 rounded-lg border border-[#E5E7EB] bg-[#F7F8FC] px-3 py-2"
                  >
                    <span
                      aria-hidden="true"
                      className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#D97706]"
                    />
                    <span>{warning}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </details>
      </section>

      {/* Privacy-safe shareable public report */}
      <ReportPreview result={result} workloads={workloads} />
    </div>
  );
}
