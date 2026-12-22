"use client";

import { useState } from "react";
import { Scale } from "lucide-react";
import type {
  ModelPricing,
  SourceVerificationStatus,
  Workload,
  WorkloadCostBreakdown,
} from "@/lib/cost-engine/types";
import {
  formatUsd,
  PROVIDER_LABELS,
  QUALITY_REQUIREMENT_LABELS,
  SOURCE_VERIFICATION_LABELS,
  TASK_TYPE_LABELS,
} from "@/lib/calculator/draft";
import { buildWorkloadModelComparison } from "@/lib/dashboard/analytics";
import { MODEL_CATALOG } from "@/lib/pricing/pricing-data";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils/cn";

export interface ModelComparisonProps {
  workloads: readonly Workload[];
  breakdowns: readonly WorkloadCostBreakdown[];
  catalog?: readonly ModelPricing[];
}

function verificationVariant(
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

function formatDelta(delta: number | null): string {
  if (delta === null) return "—";
  if (delta === 0) return "Baseline";
  return delta < 0
    ? `−${formatUsd(Math.abs(delta))}`
    : `+${formatUsd(delta)}`;
}

/**
 * Displays a top-3 eligible model comparison per workload ranked on unoptimized
 * base monthly spend via the existing pricing helpers (`isModelEligibleForWorkload`,
 * `calculateBaseCost`, `compareCandidateModels`).
 */
export function ModelComparison({
  workloads,
  breakdowns,
  catalog = MODEL_CATALOG,
}: ModelComparisonProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  if (workloads.length === 0 || breakdowns.length === 0) {
    return null;
  }

  const activeWorkload =
    workloads.find((w) => w.workloadId === selectedId) ?? workloads[0];
  if (!activeWorkload) {
    return null;
  }

  const activeBreakdown = breakdowns.find(
    (b) => b.workloadId === activeWorkload.workloadId,
  );
  if (!activeBreakdown) {
    return null;
  }

  const comparison = buildWorkloadModelComparison(
    activeWorkload,
    activeBreakdown,
    catalog,
  );

  return (
    <section
      aria-labelledby="model-comparison-heading"
      className="space-y-4 rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3
            id="model-comparison-heading"
            className="flex items-center gap-2 text-base font-semibold tracking-tight text-[#172033]"
          >
            <Scale className="h-4 w-4 text-[#6366F1]" aria-hidden="true" />
            Top-3 eligible model comparison
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#667085]">
            Ranked strictly on unoptimized base monthly spend (before caching,
            batching, smart routing, and committed capacity) for{" "}
            <strong className="font-medium text-[#172033]">
              {TASK_TYPE_LABELS[comparison.taskType]}
            </strong>{" "}
            under{" "}
            <strong className="font-medium text-[#172033]">
              {QUALITY_REQUIREMENT_LABELS[comparison.qualityRequirement]}
            </strong>
            .
          </p>
        </div>
        <Badge variant="neutral" className="px-2.5 py-0.5 text-[11px]">
          Eligible tiers: {comparison.allowedTiers.join(", ")}
        </Badge>
      </div>

      {workloads.length > 1 && (
        <div
          role="tablist"
          aria-label="Select workload for model comparison"
          className="flex flex-wrap gap-2"
        >
          {workloads.map((workload) => {
            const isSelected = workload.workloadId === activeWorkload.workloadId;
            return (
              <button
                key={workload.workloadId}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setSelectedId(workload.workloadId)}
                className={cn(
                  "rounded-lg border px-3 py-1.5 font-mono text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]/50 cursor-pointer",
                  isSelected
                    ? "border-[#6366F1] bg-[#6366F1]/8 text-[#4F46E5]"
                    : "border-[#E5E7EB] bg-white text-[#667085] hover:border-[#D1D5DB] hover:text-[#172033]",
                )}
              >
                {workload.workloadId}
              </button>
            );
          })}
        </div>
      )}

      {comparison.rows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#E5E7EB] bg-[#F7F8FC] px-4 py-6 text-center text-xs text-[#667085]">
          {comparison.limitationNote ??
            "No eligible catalogued models available for comparison."}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#E5E7EB]">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F7F8FC] text-[11px] font-medium uppercase tracking-wider text-[#667085]">
                <th className="px-4 py-3">Rank</th>
                <th className="px-4 py-3">Model</th>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">Rates (/1M in · out)</th>
                <th className="px-4 py-3">Verification</th>
                <th className="px-4 py-3 text-right">Base / mo</th>
                <th className="px-4 py-3 text-right">vs current</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {comparison.rows.map((row) => (
                <tr
                  key={row.modelId}
                  className={cn(
                    "transition-colors hover:bg-[#F7F8FC]",
                    row.isEngineRecommended ? "bg-[#6366F1]/[0.04]" : "bg-white",
                  )}
                >
                  <td className="px-4 py-3 font-mono font-medium text-[#667085] tabular-nums">
                    #{row.rank}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-[#172033]">
                        {row.displayName}
                      </span>
                      {row.isCurrentModel && (
                        <Badge
                          variant="neutral"
                          className="px-1.5 py-0 text-[10px]"
                        >
                          Current
                        </Badge>
                      )}
                      {row.isEngineRecommended && (
                        <Badge
                          variant="accent"
                          className="px-1.5 py-0 text-[10px]"
                        >
                          Selected
                        </Badge>
                      )}
                      {row.evidenceStatus === "provisional" && (
                        <Badge
                          variant="warning"
                          className="px-1.5 py-0 text-[10px]"
                        >
                          Provisional
                        </Badge>
                      )}
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-[#98A2B3]">
                      {row.modelId} · {row.qualityTier} tier
                    </p>
                  </td>
                  <td className="px-4 py-3 text-[#667085]">
                    {PROVIDER_LABELS[row.provider]}
                  </td>
                  <td className="px-4 py-3 font-mono text-[12px] text-[#172033] tabular-nums">
                    {formatUsd(row.inputPricePer1M)} ·{" "}
                    {formatUsd(row.outputPricePer1M)}
                    {row.longContextApplied && (
                      <span className="ml-1.5 text-[10px] font-sans font-medium text-[#D97706]">
                        (long ctx)
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Badge
                      variant={verificationVariant(row.sourceVerificationStatus)}
                      className="px-2 py-0.5 text-[10px]"
                    >
                      {SOURCE_VERIFICATION_LABELS[row.sourceVerificationStatus]}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-semibold text-[#172033] tabular-nums">
                    {formatUsd(row.baseMonthlyCost)}
                  </td>
                  <td
                    className={cn(
                      "px-4 py-3 text-right font-mono font-medium tabular-nums",
                      row.deltaFromCurrent !== null && row.deltaFromCurrent < 0
                        ? "text-[#059669]"
                        : row.deltaFromCurrent !== null &&
                            row.deltaFromCurrent > 0
                          ? "text-[#DC2626]"
                          : "text-[#667085]",
                    )}
                  >
                    {formatDelta(row.deltaFromCurrent)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {comparison.limitationNote && comparison.rows.length > 0 && (
        <p className="text-xs leading-relaxed text-[#667085]">
          {comparison.limitationNote}
        </p>
      )}
    </section>
  );
}
