import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { calculateCosts } from "@/lib/cost-engine/calculator";
import type { ModelPricing, Workload } from "@/lib/cost-engine/types";
import { MODEL_CATALOG } from "@/lib/pricing/pricing-data";
import { formatPercent, formatUsd } from "@/lib/calculator/draft";
import {
  buildSanitizedPublicReportSummary,
  buildSavingsChartModel,
  buildWorkloadModelComparison,
  getSmartCta,
  hasValidSavingsPercent,
} from "@/lib/dashboard/analytics";
import { CalculationResults } from "@/components/results/calculation-results";
import {
  formatSharePercent,
  SavingsChart,
} from "@/components/results/savings-chart";
import { SmartCta } from "@/components/results/smart-cta";

const HIGH_SAVINGS_WORKLOAD: Workload = {
  workloadId: "support-chat-prod",
  currentModelId: "gpt-6.3-astra",
  monthlyRequests: 250_000,
  averageInputTokens: 1_500,
  averageOutputTokens: 400,
  taskType: "chat",
  qualityRequirement: "good_enough",
  repeatedInputPercent: 50,
  batchablePercent: 20,
};

const ZERO_USAGE_WORKLOAD: Workload = {
  workloadId: "zero-traffic",
  currentModelId: "gpt-6.3-astra",
  monthlyRequests: 0,
  averageInputTokens: 1000,
  averageOutputTokens: 200,
  taskType: "chat",
  qualityRequirement: "good_enough",
  repeatedInputPercent: 0,
  batchablePercent: 0,
};

const SMALL_SAVINGS_WORKLOAD: Workload = {
  workloadId: "small-job",
  currentModelId: "gpt-6.3-astra",
  monthlyRequests: 500,
  averageInputTokens: 500,
  averageOutputTokens: 200,
  taskType: "chat",
  qualityRequirement: "must_stay_frontier",
  repeatedInputPercent: 0,
  batchablePercent: 0,
};

const MID_SAVINGS_WORKLOAD: Workload = {
  workloadId: "mid-job",
  currentModelId: "gpt-6.3-astra",
  monthlyRequests: 30_000,
  averageInputTokens: 1_000,
  averageOutputTokens: 300,
  taskType: "chat",
  qualityRequirement: "must_stay_frontier",
  repeatedInputPercent: 30,
  batchablePercent: 0,
};

const UNPRICED_CATALOG: ModelPricing[] = [
  {
    id: "unpriced-model",
    provider: "openai",
    developer: "OpenAI",
    hostedByThirdParty: false,
    displayName: "Unpriced Model",
    inputPricePer1M: null,
    outputPricePer1M: null,
    cachedInputPricePer1M: null,
    hasSeparateCacheWriteFee: false,
    batchInputPricePer1M: null,
    batchOutputPricePer1M: null,
    batchDiscountPercent: null,
    batchStacksWithCaching: false,
    batchAppliesToCachedReads: false,
    contextWindowTokens: 128_000,
    supportedTasks: ["chat"],
    qualityTier: "mid",
    lifecycleStatus: "production",
    evidenceStatus: "provisional",
    capabilities: { promptCaching: false, batchProcessing: false },
    pricingAvailability: "missing",
    sourceVerificationStatus: "unverified",
    pricingSourceUrl: "https://example.com/pricing",
    dateLastVerified: null,
  },
  {
    id: "priced-model",
    provider: "openai",
    developer: "OpenAI",
    hostedByThirdParty: false,
    displayName: "Priced Model",
    inputPricePer1M: 2.0,
    outputPricePer1M: 10.0,
    cachedInputPricePer1M: null,
    hasSeparateCacheWriteFee: false,
    batchInputPricePer1M: null,
    batchOutputPricePer1M: null,
    batchDiscountPercent: null,
    batchStacksWithCaching: false,
    batchAppliesToCachedReads: false,
    contextWindowTokens: 128_000,
    supportedTasks: ["chat"],
    qualityTier: "mid",
    lifecycleStatus: "production",
    evidenceStatus: "evidence_backed",
    capabilities: { promptCaching: false, batchProcessing: false },
    pricingAvailability: "available",
    sourceVerificationStatus: "officially_verified",
    pricingSourceUrl: "https://example.com/pricing",
    dateLastVerified: "2026-12-18",
  },
];

describe("Day 4 Dashboard — Analytics Helpers & UI", () => {
  it("renders empty state when no workloads have been calculated", () => {
    render(<CalculationResults result={null} workloads={[]} />);
    expect(
      screen.getByRole("heading", { name: /cost optimization dashboard/i }),
    ).toBeDefined();
    expect(
      screen.getByText(/add at least one valid workload/i),
    ).toBeDefined();
  });

  it("displays exact display financial metrics, valid savings %, and 5-stage chart", () => {
    const result = calculateCosts([HIGH_SAVINGS_WORKLOAD]);
    expect(hasValidSavingsPercent(result)).toBe(true);

    render(
      <CalculationResults result={result} workloads={[HIGH_SAVINGS_WORKLOAD]} />,
    );

    expect(screen.getByTestId("current-monthly-cost").textContent).toBe(
      formatUsd(result.display.currentMonthlyCost),
    );
    expect(screen.getByTestId("optimized-monthly-cost").textContent).toBe(
      formatUsd(result.display.finalMonthlyCost),
    );
    expect(screen.getByTestId("monthly-savings").textContent).toBe(
      formatUsd(result.display.monthlySavings),
    );
    expect(screen.getByTestId("annual-savings").textContent).toBe(
      formatUsd(result.display.annualSavings),
    );
    expect(screen.getByTestId("savings-percent").textContent).toContain(
      formatPercent(result.display.savingsPercent),
    );

    const chart = screen.getByRole("region", {
      name: /savings by optimization stage chart/i,
    });
    const bars = within(chart).getAllByRole("listitem");
    expect(bars).toHaveLength(5);

    // Focus Stage E bar to verify tooltip readout updates
    const capacityBar = bars[4];
    expect(capacityBar).toBeDefined();
    fireEvent.focus(capacityBar!);
    expect(chart.textContent).toMatch(/committed capacity \(20% assumption\)/i);
  });

  it("hides savings percentage when baseline spend is zero", () => {
    const result = calculateCosts([ZERO_USAGE_WORKLOAD]);
    expect(hasValidSavingsPercent(result)).toBe(false);

    render(
      <CalculationResults result={result} workloads={[ZERO_USAGE_WORKLOAD]} />,
    );
    expect(screen.getByTestId("savings-percent").textContent).toMatch(
      /percentage n\/a/i,
    );
    expect(
      screen.getByText(/no incremental monthly savings were produced/i),
    ).toBeDefined();
  });

  it("handles incomplete pricing safely without misleading charts or CTAs", () => {
    const mixedWorkloads: Workload[] = [
      {
        workloadId: "missing-job",
        currentModelId: "unpriced-model",
        monthlyRequests: 10_000,
        averageInputTokens: 1000,
        averageOutputTokens: 200,
        taskType: "chat",
        qualityRequirement: "good_enough",
        repeatedInputPercent: 0,
        batchablePercent: 0,
      },
      {
        workloadId: "priced-job",
        currentModelId: "priced-model",
        monthlyRequests: 10_000,
        averageInputTokens: 1000,
        averageOutputTokens: 200,
        taskType: "chat",
        qualityRequirement: "good_enough",
        repeatedInputPercent: 0,
        batchablePercent: 0,
      },
    ];

    const result = calculateCosts(mixedWorkloads, { models: UNPRICED_CATALOG });
    expect(result.pricingStatus).toBe("incomplete");
    expect(getSmartCta(result)).toBeNull();
    expect(buildSavingsChartModel(result).available).toBe(false);

    render(<CalculationResults result={result} workloads={mixedWorkloads} />);

    expect(screen.getByTestId("current-monthly-cost").textContent).toBe(
      "Unavailable",
    );
    expect(screen.getByTestId("savings-percent").textContent).toMatch(
      /percentage unavailable/i,
    );
    expect(
      screen.getByText(/savings visualization unavailable/i),
    ).toBeDefined();
    expect(
      screen.getByText(/calculable subset only \(1 priced workload/i),
    ).toBeDefined();
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("selects the right Smart CTA tier for < $50, $50–$1,000, and > $1,000 monthly savings", () => {
    const smallResult = calculateCosts([SMALL_SAVINGS_WORKLOAD]);
    expect(smallResult.display.monthlySavings).not.toBeNull();
    expect(smallResult.display.monthlySavings!).toBeLessThan(50);
    const smallCta = getSmartCta(smallResult);
    expect(smallCta?.tier).toBe("notify");

    const midResult = calculateCosts([MID_SAVINGS_WORKLOAD]);
    expect(midResult.display.monthlySavings).not.toBeNull();
    expect(midResult.display.monthlySavings!).toBeGreaterThanOrEqual(50);
    expect(midResult.display.monthlySavings!).toBeLessThanOrEqual(1000);
    const midCta = getSmartCta(midResult);
    expect(midCta?.tier).toBe("standard");

    const highResult = calculateCosts([HIGH_SAVINGS_WORKLOAD]);
    expect(highResult.display.monthlySavings).not.toBeNull();
    expect(highResult.display.monthlySavings!).toBeGreaterThan(1000);
    const highCta = getSmartCta(highResult);
    expect(highCta?.tier).toBe("sales");

    render(<SmartCta recommendation={highCta} />);
    expect(screen.getByText(/talk to engineering sales/i)).toBeDefined();
    const salesButton = screen.getByRole("button", {
      name: /request optimization review/i,
    }) as HTMLButtonElement;
    expect(salesButton.disabled).toBe(false);
    fireEvent.click(salesButton);
    expect(screen.getByLabelText(/work email/i)).toBeDefined();
  });

  it("respects quality requirements and excludes preview/conflicting models in top-3 comparison", () => {
    const frontierWorkload: Workload = {
      ...HIGH_SAVINGS_WORKLOAD,
      qualityRequirement: "must_stay_frontier",
    };
    const frontierResult = calculateCosts([frontierWorkload]);
    const frontierComp = buildWorkloadModelComparison(
      frontierWorkload,
      frontierResult.workloads[0]!,
      MODEL_CATALOG,
    );
    expect(frontierComp.rows.length).toBeGreaterThan(0);
    expect(frontierComp.rows.length).toBeLessThanOrEqual(3);
    expect(
      frontierComp.rows.every((row) => row.qualityTier === "frontier"),
    ).toBe(true);

    const cheapestCodeWorkload: Workload = {
      workloadId: "code-job",
      currentModelId: "gpt-6.3-astra",
      monthlyRequests: 100_000,
      averageInputTokens: 1_000,
      averageOutputTokens: 400,
      taskType: "code_generation",
      qualityRequirement: "cheapest_that_works",
      repeatedInputPercent: 0,
      batchablePercent: 0,
    };
    const codeResult = calculateCosts([cheapestCodeWorkload]);
    const codeComp = buildWorkloadModelComparison(
      cheapestCodeWorkload,
      codeResult.workloads[0]!,
      MODEL_CATALOG,
    );
    expect(codeComp.excludedPreviewOrConflictingCount).toBeGreaterThan(0);
    const returnedIds = codeComp.rows.map((row) => row.modelId);
    expect(returnedIds).not.toContain("qwen/qwen3.8-27b");
    expect(returnedIds).not.toContain("openai/gpt-oss-120b");
    expect(returnedIds).not.toContain("openai/gpt-oss-20b");
  });

  it("sanitizes public report summary without workload IDs, prompts, or fake share links", () => {
    const result = calculateCosts([HIGH_SAVINGS_WORKLOAD]);
    const sanitized = buildSanitizedPublicReportSummary(result);
    const serialized = JSON.stringify(sanitized);

    expect(serialized).not.toContain("support-chat-prod");
    expect(sanitized.workloadCount).toBe(1);
    expect(sanitized.annualSavings).toBe(result.display.annualSavings);
    expect(sanitized.committedCapacityAssumptionPercent).toBe(20);

    render(
      <CalculationResults result={result} workloads={[HIGH_SAVINGS_WORKLOAD]} />,
    );
    expect(
      screen.getByRole("heading", { name: /shareable public report/i }),
    ).toBeDefined();
    expect(
      screen.getByRole("button", { name: /create shareable link/i }),
    ).toBeDefined();
    expect(
      screen.queryByRole("link", { name: /open report/i }),
    ).toBeNull();
  });

  it("formats stage share percentages accurately and preserves exact savings amounts", () => {
    expect(formatSharePercent(-1)).toBe("Unavailable");
    expect(formatSharePercent(Number.NaN)).toBe("Unavailable");
    expect(formatSharePercent(Number.POSITIVE_INFINITY)).toBe("Unavailable");
    expect(formatSharePercent(0)).toBe("0%");
    expect(formatSharePercent(0.04)).toBe("<0.1%");
    expect(formatSharePercent(0.099)).toBe("<0.1%");
    expect(formatSharePercent(0.1)).toBe("0.1%");
    expect(formatSharePercent(2.44)).toBe("2.4%");
    expect(formatSharePercent(9.9)).toBe("9.9%");
    expect(formatSharePercent(10)).toBe("10%");
    expect(formatSharePercent(76.4)).toBe("76%");

    render(
      <SavingsChart
        model={{
          available: true,
          totalMonthlySavings: 1000,
          hasAnySavings: true,
          unavailableReason: null,
          stages: [
            {
              stage: "downgrade",
              shortLabel: "Downgrade",
              label: "Stage A: Model downgrade",
              costAfter: 100,
              savings: 900,
              shareOfTotalSavingsPercent: 90,
              isAssumption: false,
              appliedCount: 1,
              totalWorkloads: 1,
            },
            {
              stage: "caching",
              shortLabel: "Caching",
              label: "Stage B: Prompt caching",
              costAfter: 99.5,
              savings: 0.5,
              shareOfTotalSavingsPercent: 0.05,
              isAssumption: false,
              appliedCount: 1,
              totalWorkloads: 1,
            },
            {
              stage: "batch",
              shortLabel: "Batch",
              label: "Stage C: Batch processing",
              costAfter: 99.5,
              savings: 0,
              shareOfTotalSavingsPercent: 0,
              isAssumption: false,
              appliedCount: 0,
              totalWorkloads: 1,
            },
            {
              stage: "routing",
              shortLabel: "Routing",
              label: "Stage D: Smart routing",
              costAfter: 50,
              savings: 49.5,
              shareOfTotalSavingsPercent: 4.95,
              isAssumption: false,
              appliedCount: 1,
              totalWorkloads: 1,
            },
            {
              stage: "capacity",
              shortLabel: "Capacity",
              label: "Stage E: Committed capacity (20% assumption)",
              costAfter: 0,
              savings: 50,
              shareOfTotalSavingsPercent: 5,
              isAssumption: true,
              appliedCount: 1,
              totalWorkloads: 1,
            },
          ],
        }}
      />,
    );

    const bars = screen.getAllByRole("listitem");
    expect(bars[0]?.textContent).toContain("90%");
    expect(bars[0]?.textContent).toContain("$900.00");
    expect(bars[1]?.textContent).toContain("<0.1%");
    expect(bars[1]?.textContent).toContain("$0.50");
    expect(bars[2]?.textContent).toContain("0%");
    expect(bars[2]?.textContent).toContain("$0.00");
    expect(bars[3]?.textContent).toContain("5.0%");
    expect(bars[3]?.textContent).toContain("$49.50");
    expect(bars[4]?.textContent).toContain("5.0%");
    expect(bars[4]?.textContent).toContain("$50.00");

    // Hover/focus readout uses the same precision rule
    fireEvent.focus(bars[1]!);
    expect(screen.getByText(/−\$0\.50\/mo \(<0\.1%\)/)).toBeDefined();
  });
});
