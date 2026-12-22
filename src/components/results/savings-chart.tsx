"use client";

import { useState } from "react";
import { BarChart3 } from "lucide-react";
import { formatUsd } from "@/lib/calculator/draft";
import type { SavingsChartModel } from "@/lib/dashboard/analytics";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils/cn";

export interface SavingsChartProps {
  model: SavingsChartModel;
}

/**
 * Formats a stage's share of total monthly savings without hiding small
 * non-zero contributions behind whole-number rounding:
 * - Negative or non-finite values -> "Unavailable"
 * - Actual zero -> "0%"
 * - Non-zero below 0.1% -> "<0.1%"
 * - Below 10% -> one decimal place (e.g. "2.4%")
 * - 10% or higher -> whole number (e.g. "76%")
 */
export function formatSharePercent(percent: number): string {
  if (!Number.isFinite(percent) || percent < 0) {
    return "Unavailable";
  }
  if (percent === 0) {
    return "0%";
  }
  if (percent < 0.1) {
    return "<0.1%";
  }
  if (percent < 10) {
    return `${percent.toFixed(1)}%`;
  }
  return `${Math.round(percent)}%`;
}

/**
 * Lightweight, zero-dependency, accessible horizontal bar chart visualizing
 * monthly savings contributed by each sequential optimization stage.
 */
export function SavingsChart({ model }: SavingsChartProps) {
  const [activeStage, setActiveStage] = useState<string | null>(null);

  if (!model.available) {
    return (
      <div
        role="region"
        aria-label="Savings by optimization stage chart"
        className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F7F8FC] p-6 text-center"
      >
        <BarChart3
          className="mx-auto h-5 w-5 text-[#98A2B3]"
          aria-hidden="true"
        />
        <p className="mt-2 text-xs font-medium text-[#172033]">
          Savings visualization unavailable
        </p>
        <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#667085]">
          {model.unavailableReason}
        </p>
      </div>
    );
  }

  const maxSavings = Math.max(
    0,
    ...model.stages.map((stage) => stage.savings),
  );
  const selectedDatum =
    model.stages.find((stage) => stage.stage === activeStage) ?? null;

  return (
    <div
      role="region"
      aria-label="Savings by optimization stage chart"
      className="rounded-xl border border-[#E5E7EB] bg-[#F7F8FC]/60 p-4 sm:p-5"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3
              className="h-4 w-4 text-[#6366F1]"
              aria-hidden="true"
            />
            <h4 className="text-xs font-semibold tracking-wide text-[#172033]">
              Savings by optimization stage
            </h4>
          </div>
          <p className="mt-0.5 text-[11px] text-[#98A2B3]">
            Bar lengths are strictly proportional to monthly dollar savings.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#667085]">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-sm bg-[#6366F1]"
            />
            Optimization stage
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-sm bg-[#D97706]"
            />
            Assignment assumption
          </span>
        </div>
      </div>

      {!model.hasAnySavings ? (
        <p className="rounded-lg border border-[#E5E7EB] bg-white px-4 py-5 text-center text-xs text-[#667085]">
          No incremental monthly savings were produced for these workloads under
          the current model selection and constraints.
        </p>
      ) : (
        <div
          className="space-y-2"
          role="list"
          aria-label="Optimization stage bars"
        >
          {model.stages.map((datum) => {
            const widthPercent =
              maxSavings > 0 && datum.savings > 0
                ? Math.min(100, (datum.savings / maxSavings) * 100)
                : 0;
            const shareLabel = formatSharePercent(
              datum.shareOfTotalSavingsPercent,
            );
            const isActive = activeStage === datum.stage;

            return (
              <div
                key={datum.stage}
                role="listitem"
                tabIndex={0}
                onMouseEnter={() => setActiveStage(datum.stage)}
                onMouseLeave={() => setActiveStage(null)}
                onFocus={() => setActiveStage(datum.stage)}
                onBlur={() => setActiveStage(null)}
                aria-label={`${datum.label}: ${formatUsd(datum.savings)} monthly savings, ${shareLabel} of total savings, cost after stage ${formatUsd(datum.costAfter)}`}
                className={cn(
                  "rounded-lg border px-3 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]/50",
                  isActive
                    ? "border-[#6366F1]/35 bg-white shadow-xs"
                    : "border-transparent bg-transparent hover:border-[#E5E7EB] hover:bg-white",
                )}
              >
                <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-medium text-[#172033]">
                      {datum.shortLabel}
                    </span>
                    {datum.isAssumption && (
                      <Badge
                        variant="warning"
                        className="px-1.5 py-0 text-[10px]"
                      >
                        Assumption
                      </Badge>
                    )}
                    <span className="hidden text-[11px] text-[#98A2B3] sm:inline">
                      ({datum.appliedCount}/{datum.totalWorkloads} applied)
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 font-mono tabular-nums">
                    <span
                      className={cn(
                        "w-12 text-right text-[11px]",
                        datum.savings > 0 ? "text-[#667085]" : "text-[#98A2B3]",
                      )}
                    >
                      {shareLabel}
                    </span>
                    <span
                      className={cn(
                        "w-24 text-right font-semibold",
                        datum.savings > 0 ? "text-[#172033]" : "text-[#98A2B3]",
                      )}
                    >
                      {formatUsd(datum.savings)}
                    </span>
                  </div>
                </div>

                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
                  <div
                    style={{
                      width: `${widthPercent}%`,
                      minWidth: datum.savings > 0 ? "3px" : undefined,
                    }}
                    className={cn(
                      "h-full rounded-full transition-all duration-300",
                      datum.isAssumption ? "bg-[#D97706]" : "bg-[#6366F1]",
                    )}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Accessible hover/focus readout */}
      <div
        aria-live="polite"
        className="mt-4 flex min-h-[2.25rem] flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs text-[#667085]"
      >
        {selectedDatum ? (
          <>
            <span className="truncate">
              <strong className="font-semibold text-[#172033]">
                {selectedDatum.label}
              </strong>
              {" · "}After stage:{" "}
              <span className="font-mono text-[#172033] tabular-nums">
                {formatUsd(selectedDatum.costAfter)}
              </span>
            </span>
            <span className="shrink-0 font-mono font-semibold text-[#059669] tabular-nums">
              −{formatUsd(selectedDatum.savings)}/mo (
              {formatSharePercent(selectedDatum.shareOfTotalSavingsPercent)})
            </span>
          </>
        ) : (
          <span>
            Hover or focus any bar to inspect post-stage spend and share of
            total monthly savings.
          </span>
        )}
      </div>
    </div>
  );
}
