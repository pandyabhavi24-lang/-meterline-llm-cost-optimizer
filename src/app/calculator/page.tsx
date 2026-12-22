import type { Metadata } from "next";
import { Header } from "@/components/landing/header";
import { CalculatorWorkspace } from "@/components/workload/calculator-workspace";

export const metadata: Metadata = {
  title: "LLM Cost Optimizer — Meterline",
  description:
    "Understand your AI spending, compare eligible models, and identify opportunities to reduce LLM infrastructure costs.",
};

export default function CalculatorPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#F7F8FC]">
      <Header activeRoute="calculator" />
      <main className="flex-1">
        <CalculatorWorkspace />
      </main>
    </div>
  );
}
