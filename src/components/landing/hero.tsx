"use client";

import { useState } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

/**
 * Day 1 Hero section for Meterline: introduces the product value proposition
 * and provides a placeholder CTA ahead of Day 2 calculator implementation.
 */
export function Hero() {
  const [ctaNoticeVisible, setCtaNoticeVisible] = useState(false);

  return (
    <section className="relative overflow-hidden py-24 sm:py-32">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-40 -z-10 flex justify-center overflow-hidden"
      >
        <div className="h-[26rem] w-[48rem] rounded-full bg-gradient-to-tr from-indigo-600/20 via-violet-600/15 to-transparent blur-3xl" />
      </div>

      <div className="mx-auto max-w-4xl px-6 text-center">
        <div className="mb-6 flex justify-center">
          <Badge variant="accent">
            <Sparkles className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
            Meterline — LLM Cost Optimizer
          </Badge>
        </div>

        <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight text-slate-50 sm:text-5xl lg:text-6xl lg:leading-[1.1]">
          Cut LLM API spend without{" "}
          <span className="bg-gradient-to-r from-indigo-300 via-violet-300 to-indigo-400 bg-clip-text text-transparent">
            guessing on quality.
          </span>
        </h1>

        <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
          Meterline helps developers and engineering teams model real-world
          token pricing across leading AI providers—accounting for prompt
          caching, batch discounts, and context cliffs—so you can match every
          workload to the most cost-effective model.
        </p>

        <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
          <Button
            size="lg"
            onClick={() => setCtaNoticeVisible(true)}
            aria-expanded={ctaNoticeVisible}
          >
            Launch Cost Optimizer
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        {ctaNoticeVisible && (
          <p
            role="status"
            className="mx-auto mt-5 max-w-md rounded-lg border border-indigo-400/25 bg-indigo-950/40 px-4 py-2.5 text-xs text-indigo-200"
          >
            Workload calculator and optimization engine are scheduled for the
            next build milestone. Day 1 establishes the verified pricing
            research and application foundation.
          </p>
        )}
      </div>
    </section>
  );
}
