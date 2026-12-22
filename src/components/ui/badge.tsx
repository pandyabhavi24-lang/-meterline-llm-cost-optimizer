import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils/cn";

export type BadgeVariant = "accent" | "neutral" | "warning" | "danger" | "success";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const variantClasses: Record<BadgeVariant, string> = {
  accent: "border-[#6366F1]/25 bg-[#6366F1]/8 text-[#4F46E5]",
  neutral: "border-[#E5E7EB] bg-[#F1F3F8] text-[#667085]",
  warning: "border-[#D97706]/25 bg-[#FFFBEB] text-[#B45309]",
  danger: "border-[#DC2626]/25 bg-[#FEF2F2] text-[#B91C1C]",
  success: "border-[#059669]/25 bg-[#ECFDF5] text-[#047857]",
};

/**
 * Reusable pill badge primitive styled for the Pearl White enterprise theme.
 */
export function Badge({
  className,
  variant = "accent",
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-wide",
        variantClasses[variant],
        className,
      )}
      {...props}
    />
  );
}
