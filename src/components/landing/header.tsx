import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils/cn";

export interface HeaderProps {
  activeRoute?: "home" | "calculator";
}

/**
 * Top navigation header establishing the Meterline enterprise brand identity.
 */
export function Header({ activeRoute = "home" }: HeaderProps = {}) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-white"
        >
          <div
            aria-hidden="true"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#6366F1]/20 bg-[#6366F1]/10"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-5 w-5 text-[#6366F1]"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4 17V7l4.5 6L13 7v10" />
              <path d="M16.5 14.5 20 11" />
              <path d="M16.5 17h3.5" />
            </svg>
          </div>
          <div className="flex flex-col leading-tight">
            <span className="text-base font-semibold tracking-tight text-[#172033]">
              Meterline
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#667085]">
              LLM Cost Optimizer
            </span>
          </div>
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-1 sm:gap-2">
          <Link
            href="/"
            className={cn(
              "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]/50",
              activeRoute === "home"
                ? "bg-[#6366F1]/10 text-[#4F46E5]"
                : "text-[#667085] hover:bg-[#F1F3F8] hover:text-[#172033]",
            )}
          >
            Home
          </Link>
          <Link
            href="/calculator"
            className={cn(
              "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]/50",
              activeRoute === "calculator"
                ? "bg-[#6366F1]/10 text-[#4F46E5]"
                : "text-[#667085] hover:bg-[#F1F3F8] hover:text-[#172033]",
            )}
          >
            Calculator
          </Link>
          <Badge variant="neutral" className="ml-2 hidden md:inline-flex">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-[#6366F1]"
            />
            {activeRoute === "calculator"
              ? "Cost Intelligence"
              : "Enterprise Preview"}
          </Badge>
        </nav>
      </div>
    </header>
  );
}
