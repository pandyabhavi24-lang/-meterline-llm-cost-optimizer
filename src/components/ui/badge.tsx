import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils/cn";

export type BadgeVariant = "accent" | "neutral" | "warning" | "danger" | "success";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const variantClasses: Record<BadgeVariant, string> = {
  accent:
    "border-indigo-400/30 bg-indigo-500/10 text-indigo-200",
  neutral:
    "border-slate-700/80 bg-slate-900/80 text-slate-300",
  warning:
    "border-amber-400/35 bg-amber-500/10 text-amber-200",
  danger:
    "border-rose-400/35 bg-rose-500/10 text-rose-200",
  success:
    "border-emerald-400/35 bg-emerald-500/10 text-emerald-200",
};

/**
 * Reusable shadcn/ui-compatible pill badge primitive.
 */
export function Badge({
  className,
  variant = "accent",
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium tracking-wide",
        variantClasses[variant],
        className,
      )}
      {...props}
    />
  );
}
