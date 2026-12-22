import { FileLock2, Lock } from "lucide-react";
import type { CostEngineResult } from "@/lib/cost-engine/types";
import {
  formatPercent,
  formatUsd,
  PORTFOLIO_PRICING_LABELS,
  SAVINGS_CLASSIFICATION_LABELS,
  SOURCE_VERIFICATION_LABELS,
} from "@/lib/calculator/draft";
import { buildSanitizedPublicReportSummary } from "@/lib/dashboard/analytics";
import { Badge } from "@/components/ui/badge";

export interface ReportPreviewProps {
  result: CostEngineResult;
}

/**
 * Privacy-safe read-only preview of what a future shareable public report
 * will contain. Persistent public URLs are intentionally deferred until
 * server-side database storage and unguessable report IDs are configured.
 */
export function ReportPreview({ result }: ReportPreviewProps) {
  const summary = buildSanitizedPublicReportSummary(result);

  return (
    <section
      aria-labelledby="public-report-preview-heading"
      className="space-y-4 rounded-xl border border-[#E5E7EB] bg-[#F1F3F8] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3
            id="public-report-preview-heading"
            className="flex items-center gap-2 text-base font-semibold tracking-tight text-[#172033]"
          >
            <FileLock2
              className="h-4 w-4 text-[#667085]"
              aria-hidden="true"
            />
            Public report sharing — Coming soon
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#667085]">
            Anonymized summary preview only — omits workload names, raw prompt
            descriptions, API keys, and personal information.
          </p>
        </div>
        <Badge variant="neutral" className="bg-white px-2.5 py-0.5 text-[11px]">
          <Lock className="h-3 w-3" aria-hidden="true" />
          Not yet enabled
        </Badge>
      </div>

      <dl className="grid grid-cols-2 gap-4 rounded-xl border border-[#E5E7EB] bg-white p-4 text-xs sm:grid-cols-4">
        <div>
          <dt className="text-[#667085]">Workloads</dt>
          <dd className="mt-1 font-mono font-semibold text-[#172033] tabular-nums">
            {summary.workloadCount}
          </dd>
        </div>
        <div>
          <dt className="text-[#667085]">Current / mo</dt>
          <dd className="mt-1 font-mono font-semibold text-[#172033] tabular-nums">
            {formatUsd(summary.currentMonthlyCost)}
          </dd>
        </div>
        <div>
          <dt className="text-[#667085]">Optimized / mo</dt>
          <dd className="mt-1 font-mono font-semibold text-[#172033] tabular-nums">
            {formatUsd(summary.optimizedMonthlyCost)}
          </dd>
        </div>
        <div>
          <dt className="text-[#667085]">Savings / yr</dt>
          <dd className="mt-1 font-mono font-semibold text-[#059669] tabular-nums">
            {formatUsd(summary.annualSavings)}
          </dd>
        </div>
        <div>
          <dt className="text-[#667085]">Savings %</dt>
          <dd className="mt-1 font-mono font-medium text-[#172033] tabular-nums">
            {summary.savingsPercent !== null
              ? formatPercent(summary.savingsPercent)
              : "N/A"}
          </dd>
        </div>
        <div>
          <dt className="text-[#667085]">Pricing status</dt>
          <dd className="mt-1 font-medium text-[#172033]">
            {PORTFOLIO_PRICING_LABELS[summary.pricingStatus]}
          </dd>
        </div>
        <div>
          <dt className="text-[#667085]">Classification</dt>
          <dd className="mt-1 font-medium text-[#172033]">
            {SAVINGS_CLASSIFICATION_LABELS[summary.savingsClassification]}
          </dd>
        </div>
        <div>
          <dt className="text-[#667085]">Verification</dt>
          <dd className="mt-1 font-medium text-[#172033]">
            {SOURCE_VERIFICATION_LABELS[summary.sourceVerificationStatus]}
          </dd>
        </div>
      </dl>

      <p className="text-xs leading-relaxed text-[#667085]">
        Persistent shareable URLs are intentionally not generated yet because
        this project does not have backend report storage (e.g., Supabase)
        configured. Encoding workload data directly into URL parameters is
        avoided to prevent leaking user data or trusting unvalidated client
        financial values.
      </p>
    </section>
  );
}
