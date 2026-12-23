import { Resend } from "resend";

export interface EmailClientLike {
  emails: {
    send(payload: {
      from: string;
      to: string | string[];
      subject: string;
      html: string;
      text: string;
    }): Promise<{ data: { id: string } | null; error: { message: string } | null }>;
  };
}

export interface EmailSendOutcome {
  /**
   * "accepted" means Resend accepted the message for processing (NOT guaranteed inbox delivery).
   * "skipped" means email credentials/sender are not configured.
   * "failed" means the provider returned an error or threw.
   */
  status: "accepted" | "skipped" | "failed";
  providerMessageId: string | null;
  safeError: string | null;
}

/** Escapes user-provided strings before inserting them into HTML email templates. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getResendConfig(env: Record<string, string | undefined>) {
  const apiKey = env.RESEND_API_KEY?.trim();
  const fromEmail = env.RESEND_FROM_EMAIL?.trim();
  const salesNotifyEmail = env.SALES_NOTIFICATION_EMAIL?.trim() || null;

  if (!apiKey || !fromEmail) {
    return null;
  }

  return { apiKey, fromEmail, salesNotifyEmail };
}

function buildLeadConfirmationContent(params: {
  intent: "sales" | "notify" | "report_email";
  name?: string | null;
  reportUrl?: string | null;
}): { subject: string; html: string; text: string } {
  const greetingName = params.name?.trim()
    ? escapeHtml(params.name.trim())
    : "there";
  const greetingText = params.name?.trim() ? params.name.trim() : "there";

  const safeReportUrl =
    params.reportUrl && /^https?:\/\//i.test(params.reportUrl)
      ? params.reportUrl
      : null;

  if (params.intent === "report_email" && safeReportUrl) {
    const escapedUrl = escapeHtml(safeReportUrl);
    return {
      subject: "Your Meterline LLM cost optimization report link",
      text: [
        `Hi ${greetingText},`,
        "",
        "Here is your anonymized, read-only Meterline optimization report:",
        safeReportUrl,
        "",
        "Note: Pricing and savings figures are estimates until provider rates are verified directly on official pricing pages. This link omits workload names, prompts, and personal information.",
        "",
        "— Meterline",
      ].join("\n"),
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #172033; line-height: 1.6; max-width: 560px; margin: 0 auto;">
          <h2 style="font-size: 18px; margin-bottom: 12px;">Your Meterline optimization report</h2>
          <p>Hi ${greetingName},</p>
          <p>Here is your anonymized, read-only Meterline cost optimization summary:</p>
          <p style="margin: 20px 0;">
            <a href="${escapedUrl}" style="display: inline-block; background: #6366F1; color: #ffffff; text-decoration: none; padding: 10px 16px; border-radius: 8px; font-weight: 600;">
              View Public Report
            </a>
          </p>
          <p style="font-size: 12px; color: #667085;">
            Direct link: <a href="${escapedUrl}" style="color: #4F46E5;">${escapedUrl}</a>
          </p>
          <p style="font-size: 12px; color: #667085; margin-top: 20px;">
            Estimate notice: Catalogued provider rates include unverified entries. Confirm official rate cards before production budgeting. This report excludes workload IDs, prompts, and personal information.
          </p>
        </div>
      `,
    };
  }

  if (params.intent === "sales") {
    const reportLineText = safeReportUrl
      ? `\nAttached sanitized report: ${safeReportUrl}\n`
      : "";
    const reportLineHtml = safeReportUrl
      ? `<p style="font-size: 13px;">Sanitized report link: <a href="${escapeHtml(safeReportUrl)}" style="color: #4F46E5;">${escapeHtml(safeReportUrl)}</a></p>`
      : "";

    return {
      subject: "We received your Meterline optimization review request",
      text: [
        `Hi ${greetingText},`,
        "",
        "Thanks for reaching out about a Meterline LLM optimization review. We recorded your request and will follow up with next steps.",
        reportLineText,
        "Estimate notice: Projected savings are based on catalogued pricing and assignment assumptions until verified against your actual usage and official provider rates.",
        "",
        "— Meterline",
      ].join("\n"),
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #172033; line-height: 1.6; max-width: 560px; margin: 0 auto;">
          <h2 style="font-size: 18px; margin-bottom: 12px;">Optimization review request received</h2>
          <p>Hi ${greetingName},</p>
          <p>Thanks for requesting an LLM optimization review with Meterline. Your request has been saved and our team will follow up.</p>
          ${reportLineHtml}
          <p style="font-size: 12px; color: #667085; margin-top: 20px;">
            Estimate notice: Projected savings include unverified catalog pricing and the 20% committed-capacity assignment assumption.
          </p>
        </div>
      `,
    };
  }

  return {
    subject: "You are subscribed to Meterline pricing drop alerts",
    text: [
      `Hi ${greetingText},`,
      "",
      "You are on the list to be notified when lower-cost models launch or verified pricing updates improve your optimization outlook.",
      "",
      "— Meterline",
    ].join("\n"),
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #172033; line-height: 1.6; max-width: 560px; margin: 0 auto;">
        <h2 style="font-size: 18px; margin-bottom: 12px;">Pricing drop alerts enabled</h2>
        <p>Hi ${greetingName},</p>
        <p>We saved your request to be notified when lower-cost models or verified provider pricing drops unlock better unit economics.</p>
        <p style="font-size: 12px; color: #667085; margin-top: 20px;">— Meterline</p>
      </div>
    `,
  };
}

/**
 * Server-only email sender powered by Resend.
 * Never exposes API keys or raw provider errors to callers.
 */
export async function sendLeadEmail(params: {
  to: string;
  intent: "sales" | "notify" | "report_email";
  name?: string | null;
  company?: string | null;
  reportUrl?: string | null;
  monthlySavingsEstimate?: number | null;
  env?: Record<string, string | undefined>;
  clientFactory?: (apiKey: string) => EmailClientLike;
}): Promise<EmailSendOutcome> {
  if (typeof window !== "undefined") {
    throw new Error("Resend email helper cannot be used in browser code.");
  }

  const env = params.env ?? process.env;
  const config = getResendConfig(env);
  if (!config) {
    return {
      status: "skipped",
      providerMessageId: null,
      safeError:
        "Email delivery is not configured (missing RESEND_API_KEY or RESEND_FROM_EMAIL).",
    };
  }

  const client =
    params.clientFactory?.(config.apiKey) ?? new Resend(config.apiKey);

  const template = buildLeadConfirmationContent({
    intent: params.intent,
    name: params.name,
    reportUrl: params.reportUrl,
  });

  try {
    const result = await client.emails.send({
      from: config.fromEmail,
      to: params.to,
      subject: template.subject,
      html: template.html,
      text: template.text,
    });

    if (result.error || !result.data?.id) {
      return {
        status: "failed",
        providerMessageId: null,
        safeError: "Email provider could not accept the message right now.",
      };
    }

    // Optional internal notification for high-value sales leads (best-effort, non-blocking).
    if (params.intent === "sales" && config.salesNotifyEmail) {
      const safeName = escapeHtml(params.name?.trim() || "Not provided");
      const safeCompany = escapeHtml(params.company?.trim() || "Not provided");
      const safeSavings =
        params.monthlySavingsEstimate !== null &&
        params.monthlySavingsEstimate !== undefined
          ? `$${params.monthlySavingsEstimate.toFixed(2)}/mo`
          : "Not linked to a report";
      const safeUrl =
        params.reportUrl && /^https?:\/\//i.test(params.reportUrl)
          ? params.reportUrl
          : "None";

      await client.emails
        .send({
          from: config.fromEmail,
          to: config.salesNotifyEmail,
          subject: "New high-value Meterline sales lead",
          text: [
            `New sales optimization review request:`,
            `Email: ${params.to}`,
            `Name: ${params.name?.trim() || "Not provided"}`,
            `Company: ${params.company?.trim() || "Not provided"}`,
            `Server-verified savings estimate: ${safeSavings}`,
            `Public report: ${safeUrl}`,
          ].join("\n"),
          html: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #172033; line-height: 1.6;">
              <h2 style="font-size: 16px;">New high-value Meterline sales lead</h2>
              <p><strong>Email:</strong> ${escapeHtml(params.to)}</p>
              <p><strong>Name:</strong> ${safeName}</p>
              <p><strong>Company:</strong> ${safeCompany}</p>
              <p><strong>Server-verified savings estimate:</strong> ${escapeHtml(safeSavings)}</p>
              <p><strong>Public report:</strong> ${escapeHtml(safeUrl)}</p>
            </div>
          `,
        })
        .catch(() => {
          // Best-effort internal alert; never fail the user's saved lead.
        });
    }

    return {
      status: "accepted",
      providerMessageId: result.data.id,
      safeError: null,
    };
  } catch {
    return {
      status: "failed",
      providerMessageId: null,
      safeError: "Email provider is temporarily unavailable.",
    };
  }
}
