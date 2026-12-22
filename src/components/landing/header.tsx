import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";

export interface HeaderProps {
  activeRoute?: "home" | "calculator";
}

/**
 * Top navigation header establishing the Meterline brand identity.
 */
export function Header({ activeRoute = "home" }: HeaderProps = {}) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/70 bg-[#060b18]/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#060b18]"
        >
          <div
            aria-hidden="true"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-400/30 bg-gradient-to-br from-indigo-500/20 via-violet-500/20 to-slate-900 shadow-inner shadow-indigo-500/20"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-5 w-5 text-indigo-300"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4 17V7l4.5 6L13 7v10" />
              <path d="M16.5 14.5 20 11" />
              <path d="M16.5 17h3.5" />
            </svg>
          </div>
          <div className="flex flex-col">
            <span className="text-base font-semibold tracking-tight text-slate-50">
              Meterline
            </span>
            <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-indigo-300/80">
              LLM Cost Optimizer
            </span>
          </div>
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-3">
          {activeRoute === "calculator" ? (
            <Link
              href="/"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              Home
            </Link>
          ) : (
            <Link
              href="/calculator"
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              Calculator
            </Link>
          )}
          <Badge variant="neutral" className="hidden sm:inline-flex">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-violet-400"
            />
            {activeRoute === "calculator" ? "Cost Calculator" : "Foundation Release"}
          </Badge>
        </nav>
      </div>
    </header>
  );
}
