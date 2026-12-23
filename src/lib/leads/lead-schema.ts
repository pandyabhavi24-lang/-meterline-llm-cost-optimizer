import { z } from "zod";
import { PUBLIC_REPORT_SLUG_PATTERN } from "@/lib/reports/report-service";

export const leadIntentSchema = z.enum(["sales", "notify", "report_email"]);
export type LeadIntent = z.infer<typeof leadIntentSchema>;

export const leadSubmissionSchema = z.object({
  email: z
    .string({ message: "Please enter a valid email address." })
    .trim()
    .toLowerCase()
    .min(3, { message: "Please enter a valid email address." })
    .max(320, { message: "Email address must be 320 characters or fewer." })
    .email({ message: "Please enter a valid email address." }),
  name: z
    .string()
    .trim()
    .max(120, { message: "Name must be 120 characters or fewer." })
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  company: z
    .string()
    .trim()
    .max(160, { message: "Company must be 160 characters or fewer." })
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  intent: leadIntentSchema,
  reportSlug: z
    .string()
    .trim()
    .regex(PUBLIC_REPORT_SLUG_PATTERN, {
      message: "Invalid report reference.",
    })
    .optional()
    .or(z.literal(""))
    .transform((v) => (v && v.length > 0 ? v : null)),
  consent: z.literal(true, {
    message: "Please confirm consent before submitting your request.",
  }),
  /** Honeypot field — must stay empty for real human submissions. */
  website: z.string().max(200).optional(),
});

export type LeadSubmissionInput = z.infer<typeof leadSubmissionSchema>;
