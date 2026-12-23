"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, FileLock2, Loader2, Mail, Share2 } from "lucide-react";
import type { CostEngineResult, Workload } from "@/lib/cost-engine/types";
import {
  formatPercent,
  formatUsd,
  PORTFOLIO_PRICING_LABELS,
  SAVINGS_CLASSIFICATION_LABELS,
  SOURCE_VERIFICATION_LABELS,
} from "@/lib/calculator/draft";
import { buildSanitizedPublicReportSummary } from "@/lib/dashboard/analytics";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { LeadCaptureForm } from "@/components/results/lead-capture-form";

export interface ReportPreviewProps {
  result: CostEngineResult;
  workloads?: readonly Workload[];
  onReportCreated?: (slug: string, url: string) => void;
}

/**
 * Privacy-safe preview and shareable link generator for anonymized public reports.
 * Sends raw workloads to `POST /api/reports` where the server recalculates totals
 * using the deterministic cost engine and stores only the sanitized summary.
 */
export function ReportPreview({
  result,
  workloads = [],
  onReportCreated,
}: ReportPreviewProps) {
  const summary = buildSanitizedPublicReportSummary(result);
  const [status, setStatus] = useState<"idle" | "creating" | "created" | "error">("idle");
  const [shareSlug, setShareSlug] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [sharePath, setSharePath] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [emailFormOpen, setEmailFormOpen] = useState(false);

  const canCreate = workloads.length > 0;

  async function handleCreateShareLink() {
    if (!canCreate || status === "creating") return;
    setStatus("creating");
    setErrorMsg(null);
    setCopied(false);

    try {
      const response = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workloads }),
      });

      const payload = (await response.json().catch(() => null)) as {
        slug?: string;
        path?: string;
        url?: string;
        expiresAt?: string;
        error?: string;
      } | null;

      if (!response.ok || !payload?.slug || !payload?.url || !payload?.path) {
        setStatus("error");
        setErrorMsg(
          payload?.error ?? "Unable to create shareable report right now.",
        );
        return;
      }

      setShareSlug(payload.slug);
      setShareUrl(payload.url);
      setSharePath(payload.path);
      setExpiresAt(payload.expiresAt ?? null);
      setStatus("created");
      onReportCreated?.(payload.slug, payload.url);
    } catch {
      setStatus("error");
      setErrorMsg("Network error while creating shareable report link.");
    }
  }

  async function handleCopy() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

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
            Shareable public report
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#667085]">
            Anonymized read-only summary — omits workload names, raw prompt
            descriptions, emails, IP addresses, and API keys.
          </p>
        </div>
        <Badge variant="neutral" className="bg-white px-2.5 py-0.5 text-[11px]">
          {status === "created" ? "Link ready" : "Privacy-safe summary"}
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

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="primary"
          size="sm"
          disabled={!canCreate || status === "creating"}
          onClick={handleCreateShareLink}
        >
          {status === "creating" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {status === "creating" ? "Creating link…" : "Create shareable link"}
        </Button>

        {shareUrl && sharePath && (
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleCopy}
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#059669]" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {copied ? "Copied" : "Copy link"}
            </Button>
            <a
              href={sharePath}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Open report
            </a>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setEmailFormOpen((prev) => !prev)}
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              Email report link
            </Button>
          </>
        )}
      </div>

      {shareSlug && emailFormOpen && (
        <LeadCaptureForm
          intent="report_email"
          reportSlug={shareSlug}
          onClose={() => setEmailFormOpen(false)}
        />
      )}

      {status === "created" && shareUrl && (
        <div className="rounded-lg border border-[#059669]/25 bg-white p-3 text-xs text-[#172033]">
          <p className="font-medium text-[#059669]">
            Public report link created (server-verified &amp; anonymized)
          </p>
          <p className="mt-1 break-all font-mono text-[11px] text-[#667085]">
            {shareUrl}
          </p>
          {expiresAt && (
            <p className="mt-1 text-[11px] text-[#667085]">
              Expires {new Date(expiresAt).toLocaleDateString("en-US", {
                year: "numeric",
                month: "short",
                day: "numeric",
                timeZone: "UTC",
              })}{" "}
              (UTC).
            </p>
          )}
        </div>
      )}

      {status === "error" && errorMsg && (
        <p
          role="alert"
          className="rounded-lg border border-[#DC2626]/25 bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]"
        >
          {errorMsg}
        </p>
      )}
    </section>
  );
}
