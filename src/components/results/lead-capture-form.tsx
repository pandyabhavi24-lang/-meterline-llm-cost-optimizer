"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, Loader2, X } from "lucide-react";
import type { LeadIntent } from "@/lib/leads/lead-schema";
import { Button } from "@/components/ui/button";

export interface LeadCaptureFormProps {
  intent: LeadIntent;
  reportSlug?: string | null;
  onClose?: () => void;
}

const INTENT_LABELS: Record<LeadIntent, { title: string; submit: string; consent: string }> = {
  sales: {
    title: "Request an optimization review",
    submit: "Submit review request",
    consent:
      "I consent to Meterline storing my contact details solely to follow up on this optimization review request.",
  },
  notify: {
    title: "Notify me of pricing drops",
    submit: "Subscribe to alerts",
    consent:
      "I consent to Meterline storing my email address solely to notify me when lower-cost models or verified pricing updates launch.",
  },
  report_email: {
    title: "Email me this anonymized report",
    submit: "Send report link",
    consent:
      "I consent to Meterline storing my email address to send this read-only public report link.",
  },
};

export function LeadCaptureForm({
  intent,
  reportSlug = null,
  onClose,
}: LeadCaptureFormProps) {
  const copy = INTENT_LABELS[intent];
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState(""); // honeypot
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [feedback, setFeedback] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("submitting");
    setFeedback(null);

    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          name: name || undefined,
          company: company || undefined,
          intent,
          reportSlug: reportSlug || undefined,
          consent,
          website,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
        error?: string;
      } | null;

      if (!response.ok || !payload?.ok) {
        setStatus("error");
        setFeedback(
          payload?.error ?? "Unable to submit your request right now.",
        );
        return;
      }

      setStatus("success");
      setFeedback(payload.message ?? "Your request has been saved.");
    } catch {
      setStatus("error");
      setFeedback("Network error while submitting your request.");
    }
  }

  if (status === "success") {
    return (
      <div className="mt-4 rounded-xl border border-[#059669]/25 bg-[#ECFDF5] p-4 text-xs text-[#065F46]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">Confirmed</p>
              <p className="mt-1 leading-relaxed">{feedback}</p>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close confirmation"
              className="rounded-md p-1 text-[#065F46] hover:bg-white/60"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-4 space-y-3 rounded-xl border border-[#E5E7EB] bg-[#F7F8FC] p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-[#172033]">{copy.title}</h4>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close form"
            className="rounded-md p-1 text-[#667085] hover:bg-white hover:text-[#172033]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Hidden honeypot field — humans never interact with it. */}
      <div className="sr-only" aria-hidden="true">
        <label htmlFor={`website-${intent}`}>Website</label>
        <input
          id={`website-${intent}`}
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-1">
          <label
            htmlFor={`lead-email-${intent}`}
            className="block text-[11px] font-medium text-[#172033]"
          >
            Work email <span className="text-[#DC2626]">*</span>
          </label>
          <input
            id={`lead-email-${intent}`}
            type="email"
            required
            maxLength={320}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            className="mt-1 h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs text-[#172033] outline-none transition focus:border-[#6366F1] focus:ring-2 focus:ring-[#6366F1]/20"
          />
        </div>

        <div>
          <label
            htmlFor={`lead-name-${intent}`}
            className="block text-[11px] font-medium text-[#172033]"
          >
            Name (optional)
          </label>
          <input
            id={`lead-name-${intent}`}
            type="text"
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Alex Rivera"
            className="mt-1 h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs text-[#172033] outline-none transition focus:border-[#6366F1] focus:ring-2 focus:ring-[#6366F1]/20"
          />
        </div>

        <div>
          <label
            htmlFor={`lead-company-${intent}`}
            className="block text-[11px] font-medium text-[#172033]"
          >
            Company (optional)
          </label>
          <input
            id={`lead-company-${intent}`}
            type="text"
            maxLength={160}
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            placeholder="Acme Corp"
            className="mt-1 h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs text-[#172033] outline-none transition focus:border-[#6366F1] focus:ring-2 focus:ring-[#6366F1]/20"
          />
        </div>
      </div>

      <label className="flex items-start gap-2 text-[11px] leading-relaxed text-[#667085]">
        <input
          type="checkbox"
          required
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          className="mt-0.5 h-3.5 w-3.5 rounded border-[#D1D5DB] text-[#6366F1] focus:ring-[#6366F1]"
        />
        <span>{copy.consent}</span>
      </label>

      {status === "error" && feedback && (
        <p
          role="alert"
          className="rounded-lg border border-[#DC2626]/25 bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]"
        >
          {feedback}
        </p>
      )}

      <div className="flex items-center gap-3">
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={status === "submitting"}
        >
          {status === "submitting" && (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          )}
          {status === "submitting" ? "Submitting…" : copy.submit}
        </Button>
      </div>
    </form>
  );
}
