import { describe, expect, it } from "vitest";
import { calculateCosts } from "@/lib/cost-engine/calculator";
import {
  CostEngineValidationError,
  validateModelCatalog,
} from "@/lib/cost-engine/validation";
import type { ModelPricing, Workload } from "@/lib/cost-engine/types";
import { MODEL_CATALOG } from "@/lib/pricing/pricing-data";

/**
 * Controlled deterministic pricing fixtures so every expected dollar value
 * can be verified independently by hand without relying on external APIs.
 */
const FIXTURE_MODELS: readonly ModelPricing[] = [
  {
    id: "fixture-frontier",
    provider: "openai",
    developer: "FixtureAI",
    hostedByThirdParty: false,
    displayName: "Fixture Frontier",
    inputPricePer1M: 10.0,
    outputPricePer1M: 30.0,
    cachedInputPricePer1M: 1.0, // 90% read discount
    hasSeparateCacheWriteFee: false,
    batchInputPricePer1M: 5.0, // 50% batch discount
    batchOutputPricePer1M: 15.0,
    batchDiscountPercent: 50,
    batchStacksWithCaching: true,
    batchAppliesToCachedReads: true,
    contextWindowTokens: 200_000,
    supportedTasks: ["chat", "code_generation", "summarization", "rag_qa", "agentic"],
    qualityTier: "frontier",
    lifecycleStatus: "production",
    evidenceStatus: "evidence_backed",
    capabilities: { promptCaching: true, batchProcessing: true },
    pricingAvailability: "available",
    sourceVerificationStatus: "officially_verified",
    pricingSourceUrl: "https://example.com/pricing",
    dateLastVerified: "2026-12-18",
  },
  {
    id: "fixture-mid",
    provider: "anthropic",
    developer: "FixtureAI",
    hostedByThirdParty: false,
    displayName: "Fixture Mid",
    inputPricePer1M: 4.0,
    outputPricePer1M: 12.0,
    cachedInputPricePer1M: 0.4, // 90% read discount
    hasSeparateCacheWriteFee: true,
    cacheWriteNote: "Explicit write fee applies in production.",
    batchInputPricePer1M: 2.0, // 50% batch discount
    batchOutputPricePer1M: 6.0,
    batchDiscountPercent: 50,
    batchStacksWithCaching: true,
    batchAppliesToCachedReads: true,
    contextWindowTokens: 200_000,
    supportedTasks: ["chat", "code_generation", "summarization", "rag_qa"],
    qualityTier: "mid",
    lifecycleStatus: "production",
    evidenceStatus: "evidence_backed",
    capabilities: { promptCaching: true, batchProcessing: true },
    pricingAvailability: "available",
    sourceVerificationStatus: "officially_verified",
    pricingSourceUrl: "https://example.com/pricing",
    dateLastVerified: "2026-12-18",
  },
  {
    id: "fixture-eco",
    provider: "google",
    developer: "FixtureAI",
    hostedByThirdParty: false,
    displayName: "Fixture Eco",
    inputPricePer1M: 1.0,
    outputPricePer1M: 2.0,
    cachedInputPricePer1M: 0.1, // 90% read discount
    hasSeparateCacheWriteFee: false,
    batchInputPricePer1M: 0.5, // 50% batch discount
    batchOutputPricePer1M: 1.0,
    batchDiscountPercent: 50,
    batchStacksWithCaching: true,
    batchAppliesToCachedReads: true,
    contextWindowTokens: 200_000,
    supportedTasks: ["chat", "summarization", "rag_qa"],
    qualityTier: "economical",
    lifecycleStatus: "production",
    evidenceStatus: "evidence_backed",
    capabilities: { promptCaching: true, batchProcessing: true },
    pricingAvailability: "available",
    sourceVerificationStatus: "officially_verified",
    pricingSourceUrl: "https://example.com/pricing",
    dateLastVerified: "2026-12-18",
  },
  {
    id: "fixture-no-cache-batch",
    provider: "mistral",
    developer: "FixtureAI",
    hostedByThirdParty: false,
    displayName: "Fixture No Cache/Batch",
    inputPricePer1M: 2.0,
    outputPricePer1M: 6.0,
    cachedInputPricePer1M: null,
    hasSeparateCacheWriteFee: false,
    batchInputPricePer1M: null,
    batchOutputPricePer1M: null,
    batchDiscountPercent: null,
    batchStacksWithCaching: false,
    batchAppliesToCachedReads: false,
    contextWindowTokens: 100_000,
    supportedTasks: ["classification_extraction"],
    qualityTier: "frontier",
    lifecycleStatus: "production",
    evidenceStatus: "provisional",
    capabilities: { promptCaching: false, batchProcessing: false },
    pricingAvailability: "partial",
    sourceVerificationStatus: "officially_verified",
    pricingSourceUrl: "https://example.com/pricing",
    dateLastVerified: "2026-12-18",
  },
  {
    id: "fixture-non-stacking",
    provider: "groq",
    developer: "OpenWeights",
    hostedByThirdParty: true,
    displayName: "Fixture Non-Stacking",
    inputPricePer1M: 10.0,
    outputPricePer1M: 0.0,
    cachedInputPricePer1M: 1.0,
    hasSeparateCacheWriteFee: false,
    batchInputPricePer1M: 5.0,
    batchOutputPricePer1M: 0.0,
    batchDiscountPercent: 50,
    batchStacksWithCaching: false,
    batchAppliesToCachedReads: false,
    contextWindowTokens: 100_000,
    supportedTasks: ["classification_extraction"],
    qualityTier: "frontier",
    lifecycleStatus: "production",
    evidenceStatus: "provisional",
    capabilities: { promptCaching: true, batchProcessing: true },
    pricingAvailability: "available",
    sourceVerificationStatus: "conflicting_sources",
    pricingSourceUrl: "https://example.com/pricing",
    dateLastVerified: "2026-12-18",
  },
  {
    id: "fixture-unverified",
    provider: "openai",
    developer: "FixtureAI",
    hostedByThirdParty: false,
    displayName: "Fixture Unverified",
    inputPricePer1M: null,
    outputPricePer1M: null,
    cachedInputPricePer1M: null,
    hasSeparateCacheWriteFee: false,
    batchInputPricePer1M: null,
    batchOutputPricePer1M: null,
    batchDiscountPercent: null,
    batchStacksWithCaching: false,
    batchAppliesToCachedReads: false,
    contextWindowTokens: 100_000,
    supportedTasks: ["chat"],
    qualityTier: "economical",
    lifecycleStatus: "preview",
    evidenceStatus: "provisional",
    capabilities: { promptCaching: false, batchProcessing: false },
    pricingAvailability: "missing",
    sourceVerificationStatus: "unverified",
    pricingSourceUrl: "https://example.com/pricing",
    dateLastVerified: "2026-12-18",
  },
];

function makeWorkload(overrides: Partial<Workload> = {}): Workload {
  return {
    workloadId: "wl-1",
    currentModelId: "fixture-frontier",
    monthlyRequests: 1_000,
    averageInputTokens: 1_000,
    averageOutputTokens: 500,
    taskType: "chat",
    qualityRequirement: "must_stay_frontier",
    repeatedInputPercent: 0,
    batchablePercent: 0,
    ...overrides,
  };
}

describe("Meterline Deterministic Cost Engine", () => {
  it("1. calculates base input and output costs accurately", () => {
    // Input:  1,000 * 1,000 / 1,000,000 * $10 = $10.00
    // Output: 1,000 *   500 / 1,000,000 * $30 = $15.00
    // Total:  $25.00
    const result = calculateCosts([makeWorkload()], {
      models: FIXTURE_MODELS,
      applyCommittedCapacity: false,
    });

    const wl = result.workloads[0];
    expect(wl?.pricingStatus).toBe("available");
    expect(wl?.pricingAvailability).toBe("available");
    expect(wl?.sourceVerificationStatus).toBe("officially_verified");
    expect(wl?.estimateOnly).toBe(false);
    expect(wl?.savingsClassification).toBe("officially_verified");
    expect(wl?.baseInputCost).toBe(10);
    expect(wl?.baseOutputCost).toBe(15);
    expect(result.pricingStatus).toBe("complete");
    expect(result.unpricedWorkloadIds).toEqual([]);
    expect(result.currentMonthlyCost).toBe(25);
    expect(result.finalMonthlyCost).toBe(25);
    expect(result.monthlySavings).toBe(0);
    expect(result.display.currentMonthlyCost).toBe(25);
  });

  it("2. downgrades to the cheapest eligible verified model satisfying task and quality", () => {
    const result = calculateCosts(
      [
        makeWorkload({
          taskType: "code_generation", // fixture-eco does NOT support code_generation
          qualityRequirement: "cheapest_that_works",
        }),
      ],
      { models: FIXTURE_MODELS, applyCommittedCapacity: false },
    );

    const wl = result.workloads[0];
    // fixture-frontier: $10 + $15 = $25
    // fixture-mid:      $4  + $6  = $10 (cheapest eligible supporting code_generation)
    expect(wl?.recommendedModelId).toBe("fixture-mid");
    expect(wl?.recommendedModels).toEqual({
      mode: "single",
      primaryModelId: "fixture-mid",
      easyModelId: null,
      hardModelId: "fixture-mid",
    });
    expect(wl?.stages.downgrade.applied).toBe(true);
    expect(result.savingsByStage.downgrade).toBe(15);
    expect(result.costsAfterStage.downgrade).toBe(10);
    expect(result.finalMonthlyCost).toBe(10);
  });

  it("3. never downgrades or routes a workload marked must_stay_frontier", () => {
    const result = calculateCosts(
      [
        makeWorkload({
          currentModelId: "fixture-frontier",
          qualityRequirement: "must_stay_frontier",
        }),
      ],
      { models: FIXTURE_MODELS, applyCommittedCapacity: false },
    );

    const wl = result.workloads[0];
    expect(wl?.recommendedModelId).toBe("fixture-frontier");
    expect(wl?.stages.downgrade.applied).toBe(false);
    expect(wl?.stages.routing.applied).toBe(false);
    expect(result.savingsByStage.downgrade).toBe(0);
    expect(result.savingsByStage.routing).toBe(0);
    expect(result.finalMonthlyCost).toBe(25);
  });

  it("4. calculates prompt caching savings using the verified cached input rate without discounting output", () => {
    // 1,000 req * 1,000 in = 1M input tokens ($10 base).
    // 50% repeated -> 0.5M uncached ($5.00) + 0.5M cached at $1/1M ($0.50) = $5.50 input.
    // Output stays $15.00 (never discounted). Total = $20.50; caching saving = $4.50.
    const result = calculateCosts(
      [
        makeWorkload({
          repeatedInputPercent: 50,
          qualityRequirement: "must_stay_frontier",
        }),
      ],
      { models: FIXTURE_MODELS, applyCommittedCapacity: false },
    );

    expect(result.currentMonthlyCost).toBe(25);
    expect(result.costsAfterStage.caching).toBe(20.5);
    expect(result.savingsByStage.caching).toBe(4.5);
    expect(result.workloads[0]?.stages.caching.applied).toBe(true);
  });

  it("5. applies batch pricing only to the eligible 24-hour request portion", () => {
    // 40% batchable (400 req): $2.00 in + $3.00 out = $5.00
    // 60% sync      (600 req): $6.00 in + $9.00 out = $15.00
    // Total = $20.00; batch saving = $5.00.
    const result = calculateCosts(
      [
        makeWorkload({
          batchablePercent: 40,
          qualityRequirement: "must_stay_frontier",
        }),
      ],
      { models: FIXTURE_MODELS, applyCommittedCapacity: false },
    );

    expect(result.currentMonthlyCost).toBe(25);
    expect(result.costsAfterStage.batch).toBe(20);
    expect(result.savingsByStage.batch).toBe(5);
    expect(result.workloads[0]?.stages.batch.applied).toBe(true);
  });

  it("6. preserves exact total request count during smart routing and reports both easy/hard models", () => {
    // 1,001 req at 70% easy -> floor(700.7) = 700 easy, 301 hard.
    // Easy (700 req on fixture-eco: $1/$2): $0.70 + $0.70 = $1.40
    // Hard (301 req on fixture-mid: $4/$12): $1.204 + $1.806 = $3.01
    // Total after routing = $4.41
    const result = calculateCosts(
      [
        makeWorkload({
          monthlyRequests: 1_001,
          qualityRequirement: "good_enough",
        }),
      ],
      {
        models: FIXTURE_MODELS,
        easyRequestPercent: 70,
        applyCommittedCapacity: false,
      },
    );

    const wl = result.workloads[0];
    const split = wl?.routingSplit;
    expect(split).not.toBeNull();
    expect(split?.easyModelId).toBe("fixture-eco");
    expect(split?.hardModelId).toBe("fixture-mid");
    expect(split?.easyRequests).toBe(700);
    expect(split?.hardRequests).toBe(301);
    expect((split?.easyRequests ?? 0) + (split?.hardRequests ?? 0)).toBe(1_001);
    expect(split?.easyCost).toBe(1.4);
    expect(split?.hardCost).toBe(3.01);
    expect(wl?.recommendedModelId).toBeNull();
    expect(wl?.recommendedModels).toEqual({
      mode: "routed",
      primaryModelId: null,
      easyModelId: "fixture-eco",
      hardModelId: "fixture-mid",
    });
    expect(result.costsAfterStage.routing).toBe(4.41);
  });

  it("7. applies the 20% Meterline committed-capacity discount exactly once as an assumption", () => {
    const result = calculateCosts(
      [
        makeWorkload({
          qualityRequirement: "must_stay_frontier",
        }),
      ],
      { models: FIXTURE_MODELS, applyCommittedCapacity: true },
    );

    // Base: $25.00. 20% of $25.00 = $5.00. Final = $20.00. Annual = $60.00.
    expect(result.currentMonthlyCost).toBe(25);
    expect(result.savingsByStage.capacity).toBe(5);
    expect(result.finalMonthlyCost).toBe(20);
    expect(result.annualSavings).toBe(60);
    expect(result.savingsPercent).toBe(20);
    expect(result.workloads[0]?.stages.capacity.isAssumption).toBe(true);
    expect(result.workloads[0]?.stages.capacity.reason).toMatch(/assumption/i);
  });

  it("8. prevents double counting across all five stages and decomposes routing attribution", () => {
    // 10,000 req, 1,000 in, 500 out, chat, good_enough, 50% repeated, 40% batchable, 70% easy.
    // Base (fixture-frontier): $100 + $150 = $250.00
    // Stage A (fixture-mid):   $40 + $60   = $100.00 (save $150.00)
    // Stage B (50% cache):     $22 + $60   =  $82.00 (save  $18.00)
    // Stage C (40% batch):     $49.20 + $16.40 = $65.60 (save $16.40)
    // Stage D (70% easy eco, 30% hard mid):
    //   hard (3,000 req): $19.68
    //   easy (7,000 req): $6.51 + $2.17 = $8.68
    //   total = $28.36 (save $37.24)
    //   attribution: modelSwitchSavings ($70 - $14 = $56) + easyOptimizationDelta ($5.32 - $24.08 = -$18.76) = $37.24
    // Stage E (20% capacity): 0.2 * $28.36 = $5.672 -> final = $22.688 (display $22.69)
    // Total monthly savings = $250 - $22.688 = $227.312
    const result = calculateCosts(
      [
        makeWorkload({
          monthlyRequests: 10_000,
          qualityRequirement: "good_enough",
          repeatedInputPercent: 50,
          batchablePercent: 40,
        }),
      ],
      {
        models: FIXTURE_MODELS,
        easyRequestPercent: 70,
        applyCommittedCapacity: true,
      },
    );

    expect(result.currentMonthlyCost).toBe(250);
    expect(result.costsAfterStage.downgrade).toBe(100);
    expect(result.costsAfterStage.caching).toBe(82);
    expect(result.costsAfterStage.batch).toBe(65.6);
    expect(result.costsAfterStage.routing).toBe(28.36);
    expect(result.finalMonthlyCost).toBe(22.688);

    expect(result.savingsByStage.downgrade).toBe(150);
    expect(result.savingsByStage.caching).toBe(18);
    expect(result.savingsByStage.batch).toBe(16.4);
    expect(result.savingsByStage.routing).toBe(37.24);
    expect(result.savingsByStage.capacity).toBe(5.672);
    expect(result.monthlySavings).toBe(227.312);
    expect(result.display.finalMonthlyCost).toBe(22.69);

    const split = result.workloads[0]?.routingSplit;
    expect(split?.modelSwitchSavings).toBe(56);
    expect(split?.easyOptimizationDelta).toBe(-18.76);
  });

  it("9. skips caching and batch optimizations when pricing is unavailable and emits warnings", () => {
    const result = calculateCosts(
      [
        makeWorkload({
          currentModelId: "fixture-no-cache-batch",
          taskType: "classification_extraction",
          qualityRequirement: "must_stay_frontier",
          repeatedInputPercent: 80,
          batchablePercent: 60,
        }),
      ],
      { models: FIXTURE_MODELS, applyCommittedCapacity: false },
    );

    const wl = result.workloads[0];
    expect(wl?.stages.caching.applied).toBe(false);
    expect(wl?.stages.batch.applied).toBe(false);
    expect(result.savingsByStage.caching).toBe(0);
    expect(result.savingsByStage.batch).toBe(0);
    expect(result.finalMonthlyCost).toBe(5);
    expect(result.warnings.some((w) => /caching unavailable/i.test(w))).toBe(true);
    expect(result.warnings.some((w) => /batch processing unavailable/i.test(w))).toBe(true);
  });

  it("10. rejects invalid percentages, negative usage, unknown model IDs, NaN, Infinity, and non-integers", () => {
    expect(() =>
      calculateCosts([makeWorkload({ repeatedInputPercent: 101 })], { models: FIXTURE_MODELS }),
    ).toThrow(CostEngineValidationError);
    expect(() =>
      calculateCosts([makeWorkload({ batchablePercent: -5 })], { models: FIXTURE_MODELS }),
    ).toThrow(CostEngineValidationError);
    expect(() =>
      calculateCosts([makeWorkload({ monthlyRequests: -10 })], { models: FIXTURE_MODELS }),
    ).toThrow(CostEngineValidationError);
    expect(() =>
      calculateCosts([makeWorkload({ monthlyRequests: 10.5 })], { models: FIXTURE_MODELS }),
    ).toThrow(CostEngineValidationError);
    expect(() =>
      calculateCosts([makeWorkload({ averageInputTokens: -1 })], { models: FIXTURE_MODELS }),
    ).toThrow(CostEngineValidationError);
    expect(() =>
      calculateCosts([makeWorkload({ averageInputTokens: Number.NaN })], { models: FIXTURE_MODELS }),
    ).toThrow(CostEngineValidationError);
    expect(() =>
      calculateCosts([makeWorkload({ averageOutputTokens: Number.POSITIVE_INFINITY })], {
        models: FIXTURE_MODELS,
      }),
    ).toThrow(CostEngineValidationError);
    expect(() =>
      calculateCosts([makeWorkload({ currentModelId: "does-not-exist" })], { models: FIXTURE_MODELS }),
    ).toThrow(CostEngineValidationError);
    expect(() =>
      calculateCosts(
        [makeWorkload({ workloadId: "dup" }), makeWorkload({ workloadId: "dup" })],
        { models: FIXTURE_MODELS },
      ),
    ).toThrow(CostEngineValidationError);
  });

  it("11. enforces non-stacking batch vs. caching rules and skips batch when caching is already cheaper", () => {
    const result = calculateCosts(
      [
        makeWorkload({
          currentModelId: "fixture-non-stacking",
          taskType: "classification_extraction",
          averageOutputTokens: 0,
          qualityRequirement: "must_stay_frontier",
          repeatedInputPercent: 80,
          batchablePercent: 50,
        }),
      ],
      { models: FIXTURE_MODELS, applyCommittedCapacity: false },
    );

    expect(result.currentMonthlyCost).toBe(10);
    expect(result.costsAfterStage.caching).toBe(2.8);
    expect(result.workloads[0]?.stages.batch.applied).toBe(false);
    expect(result.savingsByStage.batch).toBe(0);
    expect(result.finalMonthlyCost).toBe(2.8);
  });

  it("12. keeps unknown base pricing as null (never $0.00) and marks portfolio incomplete", () => {
    const result = calculateCosts(
      [
        makeWorkload({
          workloadId: "unpriced-wl",
          currentModelId: "fixture-unverified",
          qualityRequirement: "cheapest_that_works",
          repeatedInputPercent: 50,
          batchablePercent: 50,
        }),
      ],
      { models: FIXTURE_MODELS },
    );

    const wl = result.workloads[0];
    expect(wl?.pricingStatus).toBe("missing_base_pricing");
    expect(wl?.baseInputCost).toBeNull();
    expect(wl?.baseOutputCost).toBeNull();
    expect(wl?.currentMonthlyCost).toBeNull();
    expect(wl?.finalMonthlyCost).toBeNull();
    expect(wl?.recommendedModelId).toBeNull();
    expect(wl?.recommendedModels.mode).toBe("unavailable");
    expect(result.pricingStatus).toBe("incomplete");
    expect(result.pricingAvailability).toBe("missing");
    expect(result.savingsClassification).toBe("unavailable");
    expect(result.unpricedWorkloadIds).toEqual(["unpriced-wl"]);
    expect(result.currentMonthlyCost).toBeNull();
    expect(result.finalMonthlyCost).toBeNull();
    expect(result.savingsPercent).toBeNull();
    expect(result.display.currentMonthlyCost).toBeNull();
    expect(result.pricedOnlyTotals.workloadCount).toBe(0);
    expect(result.warnings.some((w) => /unavailable/i.test(w))).toBe(true);
  });

  it("13. triggers long-context cliff rates on OpenAI and skips unverified long-context batch pricing", () => {
    // gpt-6.3-astra above 272K input tokens jumps from $8/$40 to $16/$60.
    // 100 req * 300,000 in = 30M in * $16 = $480.00
    // 100 req *   1,000 out = 0.1M out * $60 = $6.00 -> Total = $486.00
    // Long-context batch (>272K) is explicitly null -> batch MUST be skipped with a warning!
    const result = calculateCosts(
      [
        {
          workloadId: "long-ctx",
          currentModelId: "gpt-6.3-astra",
          monthlyRequests: 100,
          averageInputTokens: 300_000,
          averageOutputTokens: 1_000,
          taskType: "agentic",
          qualityRequirement: "must_stay_frontier",
          repeatedInputPercent: 0,
          batchablePercent: 50,
        },
      ],
      { applyCommittedCapacity: false },
    );

    expect(result.currentMonthlyCost).toBe(486);
    expect(result.workloads[0]?.stages.batch.applied).toBe(false);
    expect(result.savingsByStage.batch).toBe(0);
    expect(result.finalMonthlyCost).toBe(486);
    expect(result.warnings.some((w) => /long-context pricing cliff/i.test(w))).toBe(true);
    expect(result.warnings.some((w) => /long-context batch pricing is unavailable/i.test(w))).toBe(
      true,
    );
  });

  it("14. validates the entire Day 2 MODEL_CATALOG integrity and verification metadata", () => {
    const validated = validateModelCatalog(MODEL_CATALOG);
    expect(validated.length).toBe(17);

    // No entry may claim officially_verified until direct full-page inspection is performed.
    expect(validated.every((m) => m.sourceVerificationStatus !== "officially_verified")).toBe(true);

    const deepseekModels = validated.filter((m) => m.provider === "deepseek");
    expect(deepseekModels.map((m) => m.id)).toEqual(["deepseek-v4-pro", "deepseek-flash"]);
    expect(deepseekModels.every((m) => m.sourceVerificationStatus === "unverified")).toBe(true);

    const mistralSmall = validated.find((m) => m.id === "mistral-small-2603");
    expect(mistralSmall?.capabilities.promptCaching).toBe(false);
    expect(mistralSmall?.cachedInputPricePer1M).toBeNull();
    expect(mistralSmall?.sourceVerificationStatus).toBe("unverified");

    const ministral = validated.find((m) => m.id === "ministral-3b-2512");
    expect(ministral?.capabilities.promptCaching).toBe(false);
    expect(ministral?.capabilities.batchProcessing).toBe(false);
    expect(ministral?.sourceVerificationStatus).toBe("unverified");

    const qwen = validated.find((m) => m.id === "qwen/qwen3.8-27b");
    expect(qwen?.capabilities.promptCaching).toBe(false);
    expect(qwen?.lifecycleStatus).toBe("preview");
    expect(qwen?.sourceVerificationStatus).toBe("unverified");

    const oss120 = validated.find((m) => m.id === "openai/gpt-oss-120b");
    const oss20 = validated.find((m) => m.id === "openai/gpt-oss-20b");
    expect(oss120?.batchStacksWithCaching).toBe(false);
    expect(oss20?.batchStacksWithCaching).toBe(false);
    expect(oss120?.sourceVerificationStatus).toBe("conflicting_sources");
    expect(oss20?.sourceVerificationStatus).toBe("conflicting_sources");

    // Gemini 4 scheduled cache-write change carries effectiveUntil metadata.
    const geminiCarbon = validated.find((m) => m.id === "gemini-4-carbon");
    const geminiHydrogen = validated.find((m) => m.id === "gemini-4-hydrogen");
    expect(geminiCarbon?.effectiveUntil).toBe("2027-01-11");
    expect(geminiHydrogen?.effectiveUntil).toBe("2027-01-11");

    // Long-context batch rates remain explicitly null (never derived silently).
    const astra = validated.find((m) => m.id === "gpt-6.3-astra");
    const haiku = validated.find((m) => m.id === "claude-haiku-5-5");
    expect(astra?.longContextBatchInputPricePer1M).toBeNull();
    expect(haiku?.longContextBatchInputPricePer1M).toBeNull();
  });

  it("15. handles mixed priced and unpriced workloads without corrupting portfolio totals", () => {
    const result = calculateCosts(
      [
        makeWorkload({
          workloadId: "priced-wl",
          currentModelId: "fixture-frontier",
          qualityRequirement: "must_stay_frontier",
        }),
        makeWorkload({
          workloadId: "missing-wl",
          currentModelId: "fixture-unverified",
          qualityRequirement: "cheapest_that_works",
        }),
      ],
      { models: FIXTURE_MODELS, applyCommittedCapacity: true },
    );

    expect(result.pricingStatus).toBe("incomplete");
    expect(result.unpricedWorkloadIds).toEqual(["missing-wl"]);
    // Complete portfolio metrics must stay null rather than summing missing as $0.
    expect(result.currentMonthlyCost).toBeNull();
    expect(result.finalMonthlyCost).toBeNull();
    expect(result.savingsPercent).toBeNull();
    expect(result.display.currentMonthlyCost).toBeNull();
    // Priced-only totals preserve the calculable workload ($25 -> $20 with 20% capacity).
    expect(result.pricedOnlyTotals.workloadCount).toBe(1);
    expect(result.pricedOnlyTotals.currentMonthlyCost).toBe(25);
    expect(result.pricedOnlyTotals.finalMonthlyCost).toBe(20);
    expect(result.pricedOnlyTotals.monthlySavings).toBe(5);
    expect(result.pricedOnlyTotals.savingsPercent).toBe(20);
    expect(result.display.pricedOnly.finalMonthlyCost).toBe(20);
    expect(result.warnings.some((w) => /missing-wl/.test(w))).toBe(true);
  });

  it("16. keeps zero-request and zero-token workloads valid when model pricing is verified", () => {
    const result = calculateCosts(
      [
        makeWorkload({
          workloadId: "zero-req",
          monthlyRequests: 0,
          qualityRequirement: "good_enough",
        }),
        makeWorkload({
          workloadId: "zero-tok",
          monthlyRequests: 500,
          averageInputTokens: 0,
          averageOutputTokens: 0,
          qualityRequirement: "good_enough",
        }),
      ],
      { models: FIXTURE_MODELS, applyCommittedCapacity: true },
    );

    expect(result.pricingStatus).toBe("complete");
    expect(result.currentMonthlyCost).toBe(0);
    expect(result.finalMonthlyCost).toBe(0);
    expect(result.savingsPercent).toBe(0);
  });

  it("17. allocates fractional smart routing accurately for 3 requests at 100/3 percent", () => {
    // 3 req * (100/3)% -> 1 easy (fixture-eco: $1/$2), 2 hard (fixture-mid: $4/$12).
    // Easy (1 req, 1,000 in, 500 out): $0.001 + $0.001 = $0.002
    // Hard (2 req, 1,000 in, 500 out): $0.008 + $0.012 = $0.020
    // Total after routing = $0.022
    const result = calculateCosts(
      [
        makeWorkload({
          monthlyRequests: 3,
          qualityRequirement: "good_enough",
        }),
      ],
      {
        models: FIXTURE_MODELS,
        easyRequestPercent: 100 / 3,
        applyCommittedCapacity: false,
      },
    );

    const split = result.workloads[0]?.routingSplit;
    expect(split).not.toBeNull();
    expect(split?.easyRequests).toBe(1);
    expect(split?.hardRequests).toBe(2);
    expect((split?.easyRequests ?? 0) + (split?.hardRequests ?? 0)).toBe(3);
    expect(split?.easyCost).toBe(0.002);
    expect(split?.hardCost).toBe(0.02);
    expect(result.costsAfterStage.routing).toBe(0.022);
  });

  it("18. skips smart routing at boundary percentages 0% and 100%", () => {
    const r0 = calculateCosts(
      [makeWorkload({ qualityRequirement: "good_enough" })],
      { models: FIXTURE_MODELS, easyRequestPercent: 0, applyCommittedCapacity: false },
    );
    const r100 = calculateCosts(
      [makeWorkload({ qualityRequirement: "good_enough" })],
      { models: FIXTURE_MODELS, easyRequestPercent: 100, applyCommittedCapacity: false },
    );

    expect(r0.workloads[0]?.stages.routing.applied).toBe(false);
    expect(r0.workloads[0]?.routingSplit).toBeNull();
    expect(r0.costsAfterStage.routing).toBe(10);

    expect(r100.workloads[0]?.stages.routing.applied).toBe(false);
    expect(r100.workloads[0]?.routingSplit).toBeNull();
    expect(r100.costsAfterStage.routing).toBe(10);
  });

  it("19. rejects invalid calendar dates and contradictory cache/batch/long-context definitions", () => {
    const validBase: ModelPricing = FIXTURE_MODELS[0]!;

    // Invalid calendar date (leap year / impossible month).
    expect(() =>
      validateModelCatalog([{ ...validBase, id: "bad-date-1", dateLastVerified: "2026-02-29" }]),
    ).toThrow(CostEngineValidationError);
    expect(() =>
      validateModelCatalog([{ ...validBase, id: "bad-date-2", dateLastVerified: "2026-99-99" }]),
    ).toThrow(CostEngineValidationError);

    // Contradictory stacking flags.
    expect(() =>
      validateModelCatalog([
        {
          ...validBase,
          id: "bad-stack-1",
          batchStacksWithCaching: false,
          batchAppliesToCachedReads: true,
        },
      ]),
    ).toThrow(CostEngineValidationError);
    expect(() =>
      validateModelCatalog([
        {
          ...validBase,
          id: "bad-stack-2",
          capabilities: { promptCaching: true, batchProcessing: false },
          batchInputPricePer1M: null,
          batchOutputPricePer1M: null,
          batchDiscountPercent: null,
          batchStacksWithCaching: true,
          batchAppliesToCachedReads: false,
        },
      ]),
    ).toThrow(CostEngineValidationError);

    // Cached input price higher than base input price without explicit flag.
    expect(() =>
      validateModelCatalog([
        { ...validBase, id: "bad-cache-rate", cachedInputPricePer1M: 12.0 },
      ]),
    ).toThrow(CostEngineValidationError);

    // Incomplete long-context pricing definition.
    expect(() =>
      validateModelCatalog([
        {
          ...validBase,
          id: "bad-long-ctx",
          longContextThresholdTokens: 100_000,
        },
      ]),
    ).toThrow(CostEngineValidationError);

    // Half-specified long-context batch rate.
    expect(() =>
      validateModelCatalog([
        {
          ...validBase,
          id: "bad-long-batch",
          longContextThresholdTokens: 100_000,
          longContextInputPricePer1M: 20,
          longContextOutputPricePer1M: 60,
          longContextBatchInputPricePer1M: 10,
          longContextBatchOutputPricePer1M: null,
        },
      ]),
    ).toThrow(CostEngineValidationError);
  });

  it("20. breaks price ties deterministically in favor of verified optimization support (independent of catalog order)", () => {
    // Two mid models with identical base cost ($4/$12), reversed order:
    // "aaa-mid-no-stack" appears FIRST alphabetically AND in the array, but lacks batch+cache stacking.
    // "zzz-mid-with-stack" supports verified batch+cache stacking and MUST win when both > 0!
    const tieCatalog: readonly ModelPricing[] = [
      {
        ...FIXTURE_MODELS[0]!,
        id: "frontier-start",
      },
      {
        ...FIXTURE_MODELS[1]!,
        id: "aaa-mid-no-stack",
        batchStacksWithCaching: true,
        batchAppliesToCachedReads: false,
      },
      {
        ...FIXTURE_MODELS[1]!,
        id: "zzz-mid-with-stack",
        batchStacksWithCaching: true,
        batchAppliesToCachedReads: true,
      },
    ];

    const result = calculateCosts(
      [
        makeWorkload({
          currentModelId: "frontier-start",
          qualityRequirement: "good_enough",
          repeatedInputPercent: 50,
          batchablePercent: 50,
        }),
      ],
      { models: tieCatalog, applyCommittedCapacity: false },
    );

    expect(result.workloads[0]?.recommendedModels.hardModelId).toBe("zzz-mid-with-stack");
  });

  it("21. reconciles aggregate stage costs and savings across multiple verified workloads", () => {
    // Workload A: 1,000 req, 1,000 in, 500 out, must_stay_frontier, 0% cache, 0% batch -> $25 base, $20 final (cap save $5)
    // Workload B: 1,000 req, 1,000 in, 500 out, must_stay_frontier, 50% cache, 40% batch ->
    //   Base = $25.00
    //   Cache = $20.50 (save $4.50)
    //   Batch (40% of $20.50 stacked 50%): 0.6*$20.50 ($12.30) + 0.4*0.5*$20.50 ($4.10) = $16.40 (save $4.10)
    //   Capacity (20% of $16.40) = $13.12 (save $3.28)
    // Aggregate:
    //   Current = $50.00, After A = $50.00, After B = $45.50, After C = $41.40, After D = $41.40, Final = $33.12
    //   Savings: A=$0, B=$4.50, C=$4.10, D=$0, E=$8.28 -> Total=$16.88; Annual=$202.56; Pct=33.76%
    const result = calculateCosts(
      [
        makeWorkload({ workloadId: "wl-a", qualityRequirement: "must_stay_frontier" }),
        makeWorkload({
          workloadId: "wl-b",
          qualityRequirement: "must_stay_frontier",
          repeatedInputPercent: 50,
          batchablePercent: 40,
        }),
      ],
      { models: FIXTURE_MODELS, applyCommittedCapacity: true },
    );

    expect(result.pricingStatus).toBe("complete");
    expect(result.currentMonthlyCost).toBe(50);
    expect(result.costsAfterStage.downgrade).toBe(50);
    expect(result.costsAfterStage.caching).toBe(45.5);
    expect(result.costsAfterStage.batch).toBe(41.4);
    expect(result.costsAfterStage.routing).toBe(41.4);
    expect(result.finalMonthlyCost).toBe(33.12);

    expect(result.savingsByStage.downgrade).toBe(0);
    expect(result.savingsByStage.caching).toBe(4.5);
    expect(result.savingsByStage.batch).toBe(4.1);
    expect(result.savingsByStage.routing).toBe(0);
    expect(result.savingsByStage.capacity).toBe(8.28);
    expect(result.monthlySavings).toBe(16.88);
    expect(result.annualSavings).toBe(202.56);
    expect(result.savingsPercent).toBe(33.76);
  });

  it("22. separates pricingAvailability from sourceVerificationStatus and labels unverified rates as estimates", () => {
    const estimateCatalog: readonly ModelPricing[] = [
      {
        ...FIXTURE_MODELS[0]!,
        id: "summary-only-frontier",
        pricingAvailability: "available",
        sourceVerificationStatus: "search_summary_only",
      },
      {
        ...FIXTURE_MODELS[1]!,
        id: "summary-only-mid",
        pricingAvailability: "available",
        sourceVerificationStatus: "search_summary_only",
      },
    ];

    const result = calculateCosts(
      [
        makeWorkload({
          currentModelId: "summary-only-frontier",
          qualityRequirement: "good_enough",
        }),
      ],
      { models: estimateCatalog, applyCommittedCapacity: false },
    );

    expect(result.pricingStatus).toBe("complete");
    expect(result.pricingAvailability).toBe("available");
    expect(result.sourceVerificationStatus).toBe("search_summary_only");
    expect(result.estimateOnly).toBe(true);
    expect(result.savingsClassification).toBe("estimate");
    expect(result.workloads[0]?.estimateOnly).toBe(true);
    expect(result.workloads[0]?.savingsClassification).toBe("estimate");
    expect(result.warnings.some((w) => /estimate/i.test(w))).toBe(true);
  });

  it("23. excludes conflicting_sources and preview models from default automatic recommendations", () => {
    const gatedCatalog: readonly ModelPricing[] = [
      {
        ...FIXTURE_MODELS[0]!,
        id: "safe-frontier",
      },
      {
        ...FIXTURE_MODELS[2]!,
        id: "cheaper-conflicting",
        inputPricePer1M: 0.05,
        outputPricePer1M: 0.1,
        cachedInputPricePer1M: null,
        batchInputPricePer1M: null,
        batchOutputPricePer1M: null,
        batchDiscountPercent: null,
        batchStacksWithCaching: false,
        batchAppliesToCachedReads: false,
        capabilities: { promptCaching: false, batchProcessing: false },
        pricingAvailability: "partial",
        sourceVerificationStatus: "conflicting_sources",
      },
      {
        ...FIXTURE_MODELS[2]!,
        id: "cheaper-preview",
        inputPricePer1M: 0.06,
        outputPricePer1M: 0.12,
        cachedInputPricePer1M: null,
        batchInputPricePer1M: null,
        batchOutputPricePer1M: null,
        batchDiscountPercent: null,
        batchStacksWithCaching: false,
        batchAppliesToCachedReads: false,
        capabilities: { promptCaching: false, batchProcessing: false },
        lifecycleStatus: "preview",
        pricingAvailability: "partial",
        sourceVerificationStatus: "unverified",
      },
      {
        ...FIXTURE_MODELS[1]!,
        id: "safe-mid",
      },
    ];

    const defaultRun = calculateCosts(
      [
        makeWorkload({
          currentModelId: "safe-frontier",
          qualityRequirement: "cheapest_that_works",
        }),
      ],
      { models: gatedCatalog, applyCommittedCapacity: false },
    );

    // Must ignore cheaper-conflicting and cheaper-preview and pick safe-mid.
    expect(defaultRun.workloads[0]?.recommendedModels).toEqual({
      mode: "single",
      primaryModelId: "safe-mid",
      easyModelId: null,
      hardModelId: "safe-mid",
    });
    expect(defaultRun.workloads[0]?.stages.routing.applied).toBe(false);
    expect(defaultRun.estimateOnly).toBe(false);
    expect(defaultRun.savingsClassification).toBe("officially_verified");
  });

  it("24. allows preview/conflicting models only when explicit estimate mode is enabled", () => {
    const gatedCatalog: readonly ModelPricing[] = [
      {
        ...FIXTURE_MODELS[0]!,
        id: "safe-frontier",
      },
      {
        ...FIXTURE_MODELS[2]!,
        id: "cheaper-preview",
        inputPricePer1M: 0.5,
        outputPricePer1M: 1.0,
        cachedInputPricePer1M: null,
        batchInputPricePer1M: null,
        batchOutputPricePer1M: null,
        batchDiscountPercent: null,
        batchStacksWithCaching: false,
        batchAppliesToCachedReads: false,
        capabilities: { promptCaching: false, batchProcessing: false },
        lifecycleStatus: "preview",
        pricingAvailability: "partial",
        sourceVerificationStatus: "unverified",
      },
    ];

    const estimateRun = calculateCosts(
      [
        makeWorkload({
          currentModelId: "safe-frontier",
          qualityRequirement: "cheapest_that_works",
        }),
      ],
      {
        models: gatedCatalog,
        applyCommittedCapacity: false,
        includeUnverifiedAndPreviewModels: true,
      },
    );

    expect(estimateRun.workloads[0]?.recommendedModelId).toBe("cheaper-preview");
    expect(estimateRun.estimateOnly).toBe(true);
    expect(estimateRun.savingsClassification).toBe("estimate");
    expect(estimateRun.warnings.some((w) => /preview/i.test(w))).toBe(true);
    expect(estimateRun.warnings.some((w) => /estimate/i.test(w))).toBe(true);
  });

  it("25. flags conflicting_sources current models as estimateOnly with explicit conflict warning", () => {
    const result = calculateCosts(
      [
        makeWorkload({
          currentModelId: "fixture-non-stacking",
          taskType: "classification_extraction",
          qualityRequirement: "must_stay_frontier",
        }),
      ],
      { models: FIXTURE_MODELS, applyCommittedCapacity: false },
    );

    expect(result.sourceVerificationStatus).toBe("conflicting_sources");
    expect(result.estimateOnly).toBe(true);
    expect(result.savingsClassification).toBe("estimate");
    expect(result.warnings.some((w) => /conflicting source pricing/i.test(w))).toBe(true);
  });

  it("26. rejects officially_verified without dateLastVerified in Zod validation", () => {
    const validBase: ModelPricing = FIXTURE_MODELS[0]!;
    expect(() =>
      validateModelCatalog([
        {
          ...validBase,
          id: "bad-verified-no-date",
          sourceVerificationStatus: "officially_verified",
          dateLastVerified: null,
        },
      ]),
    ).toThrow(CostEngineValidationError);
  });

  it("27. confirms default MODEL_CATALOG runs exclude Groq conflicting and Qwen preview models from recommendations", () => {
    const result = calculateCosts(
      [
        {
          workloadId: "code-wl",
          currentModelId: "gpt-6.3-astra",
          monthlyRequests: 1_000,
          averageInputTokens: 1_000,
          averageOutputTokens: 500,
          taskType: "code_generation",
          qualityRequirement: "cheapest_that_works",
          repeatedInputPercent: 0,
          batchablePercent: 0,
        },
      ],
      { applyCommittedCapacity: false },
    );

    const rec = result.workloads[0]?.recommendedModels;
    const pickedIds = [rec?.primaryModelId, rec?.easyModelId, rec?.hardModelId].filter(
      (id): id is string => id !== null,
    );
    expect(pickedIds).not.toContain("openai/gpt-oss-120b");
    expect(pickedIds).not.toContain("openai/gpt-oss-20b");
    expect(pickedIds).not.toContain("qwen/qwen3.8-27b");
    expect(result.estimateOnly).toBe(true);
    expect(result.savingsClassification).toBe("estimate");
  });
});
