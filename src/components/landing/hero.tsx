import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";

/**
 * Hero section for Meterline: introduces the product value proposition
 * and links directly to the interactive multi-workload cost calculator.
 */
export function Hero() {
  return (
    <section className="relative overflow-hidden py-24 sm:py-32">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 flex justify-center overflow-hidden"
      >
        <div className="h-[22rem] w-[44rem] rounded-full bg-[#6366F1]/8 blur-3xl" />
      </div>

      <div className="mx-auto max-w-4xl px-6 text-center">
        <div className="mb-6 flex justify-center">
          <Badge variant="accent">
            <Sparkles className="h-3.5 w-3.5 text-[#6366F1]" aria-hidden="true" />
            Meterline — LLM Cost Optimizer
          </Badge>
        </div>

        <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight text-[#172033] sm:text-5xl lg:leading-[1.12]">
          Cut LLM API spend without{" "}
          <span className="text-[#6366F1]">guessing on quality.</span>
        </h1>

        <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-[#667085] sm:text-lg">
          Meterline helps developers and engineering teams model real-world
          token pricing across leading AI providers—accounting for prompt
          caching, batch discounts, and context cliffs—so you can match every
          workload to the most cost-effective model.
        </p>

        <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
          <Link href="/calculator" className={buttonVariants({ size: "lg" })}>
            Launch Cost Optimizer
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
