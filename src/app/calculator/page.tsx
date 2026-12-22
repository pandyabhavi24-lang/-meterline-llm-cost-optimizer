import type { Metadata } from "next";
import { Header } from "@/components/landing/header";
import { CalculatorWorkspace } from "@/components/workload/calculator-workspace";

export const metadata: Metadata = {
  title: "Cost Calculator — Meterline",
  description:
    "Configure multiple LLM workloads, persist drafts locally, and estimate deterministic optimization savings with Meterline.",
};

export default function CalculatorPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Header activeRoute="calculator" />
      <main className="flex-1">
        <CalculatorWorkspace />
      </main>
    </div>
  );
}
