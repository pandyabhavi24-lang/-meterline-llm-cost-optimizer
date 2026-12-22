"use client";

import { ArrowRight, Bell, Mail } from "lucide-react";
import { formatUsd } from "@/lib/calculator/draft";
import type { SmartCtaRecommendation } from "@/lib/dashboard/analytics";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

export interface SmartCtaProps {
  recommendation: SmartCtaRecommendation | null;
}

/**
 * Threshold-driven CTA card (`> $1,000/mo` sales, `< $50/mo` notify-me,
 * `$50–$1,000/mo` neutral review). Deferred backend workflows are explicitly
 * marked "Coming soon" with disabled buttons so nothing pretends to submit.
 */
export function SmartCta({ recommendation }: SmartCtaProps) {
  if (!recommendation) {
    return null;
  }

  const isSales = recommendation.tier === "sales";
  const isNotify = recommendation.tier === "notify";
  const isDeferred = isSales || isNotify;

  function handleReviewClick() {
    const target = document.getElementById("optimization-breakdown-heading");
    if (target && typeof target.scrollIntoView === "function") {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  return (
    <aside
      aria-label="Recommended next step"
      data-cta-tier={recommendation.tier}
      className={cn(
        "rounded-xl border p-5 shadow-xs",
        isSales
          ? "border-[#6366F1]/30 bg-white"
          : "border-[#E5E7EB] bg-white",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={isSales ? "accent" : isNotify ? "neutral" : "accent"}
              className="px-2 py-0.5 text-[10px]"
            >
              {recommendation.eyebrow}
            </Badge>
            {isDeferred && (
              <Badge variant="warning" className="px-2 py-0.5 text-[10px]">
                Coming soon
              </Badge>
            )}
            <span className="font-mono text-xs text-[#667085] tabular-nums">
              {formatUsd(recommendation.monthlySavingsDisplay)}/mo
              {recommendation.isEstimateOnly ? " est." : ""}
            </span>
          </div>
          <h3 className="text-base font-semibold text-[#172033]">
            {recommendation.headline}
          </h3>
          <p className="max-w-3xl text-xs leading-relaxed text-[#667085]">
            {recommendation.description}
          </p>
          {isDeferred && (
            <p className="text-[11px] text-[#98A2B3]">
              {recommendation.placeholderNote}
            </p>
          )}
        </div>

        {isDeferred ? (
          <Button
            type="button"
            variant="secondary"
            size="default"
            disabled
            aria-label={`${recommendation.actionLabel} (coming soon)`}
            className="shrink-0"
          >
            {isSales ? (
              <Mail className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Bell className="h-4 w-4" aria-hidden="true" />
            )}
            {recommendation.actionLabel} — Coming soon
          </Button>
        ) : (
          <Button
            type="button"
            variant="secondary"
            size="default"
            onClick={handleReviewClick}
            className="shrink-0"
          >
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
            {recommendation.actionLabel}
          </Button>
        )}
      </div>
    </aside>
  );
}
