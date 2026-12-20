/**
 * Domain types for Meterline's deterministic LLM cost calculation engine.
 *
 * This module is pure TypeScript with zero React, DOM, or network dependencies.
 */

/** Supported API hosting / first-party providers documented in PRICING_SOURCES.md. */
export type ProviderId =
  | "openai"
  | "anthropic"
  | "google"
  | "mistral"
  | "deepseek"
  | "groq";

/** Workload task categories aligned with MODEL_TIERS.md. */
export type TaskType =
  | "chat"
  | "classification_extraction"
  | "summarization"
  | "code_generation"
  | "rag_qa"
  | "agentic";

/** Quality tier assigned from public benchmark evidence in MODEL_TIERS.md. */
export type QualityTier = "frontier" | "mid" | "economical";

/** User-declared quality requirement for a workload. */
export type QualityRequirement =
  | "must_stay_frontier"
  | "good_enough"
  | "cheapest_that_works";

/** Lifecycle maturity of an API model endpoint. */
export type ModelLifecycleStatus = "production" | "preview";

/** Whether benchmark tiering is evidence-backed or provisional. */
export type BenchmarkEvidenceStatus = "evidence_backed" | "provisional";

/**
 * Whether the engine has enough numeric rate data to calculate costs.
 * Independent from `SourceVerificationStatus` (available data is NOT automatically
 * officially verified).
 */
export type PricingAvailability = "available" | "partial" | "missing";

/**
 * Whether a model's rates have actually been confirmed against its official provider source.
 * Independent from `PricingAvailability`.
 */
export type SourceVerificationStatus =
  | "officially_verified"
  | "search_summary_only"
  | "conflicting_sources"
  | "unverified";

/** Classification of calculated savings based on source verification completeness. */
export type SavingsClassification =
  | "officially_verified"
  | "estimate"
  | "unavailable";

/** Pricing availability status for a single workload (never conflated with source verification). */
export type WorkloadPricingStatus = "available" | "missing_base_pricing";

/** Pricing completeness status for the aggregate portfolio result. */
export type PortfolioPricingStatus = "complete" | "incomplete";

/** Capability flags reflecting whether a feature has verified, usable pricing. */
export interface ModelCapabilities {
  /** True only when prompt caching is supported AND an exact cached read price is verified. */
  promptCaching: boolean;
  /** True only when batch processing is supported AND exact batch pricing is verified. */
  batchProcessing: boolean;
}

/**
 * Verified pricing and capability metadata for a single LLM API model.
 * Unknown or unconfirmed pricing is ALWAYS represented as `null`, never `0`.
 */
export interface ModelPricing {
  /** Exact provider API model ID. */
  id: string;
  /** API provider or hosting cloud serving the endpoint. */
  provider: ProviderId;
  /** Organization that developed the underlying model weights. */
  developer: string;
  /** True when served by a third-party inference cloud (e.g., Groq hosting open weights). */
  hostedByThirdParty: boolean;
  /** Human-readable model name. */
  displayName: string;
  /** Base synchronous input price in USD per 1M tokens (`null` if unavailable). */
  inputPricePer1M: number | null;
  /** Base synchronous output price in USD per 1M tokens (`null` if unavailable). */
  outputPricePer1M: number | null;
  /** Verified cached input read price in USD per 1M tokens (`null` if unavailable/unconfirmed). */
  cachedInputPricePer1M: number | null;
  /**
   * Optional explicit flag allowing a cached read rate higher than standard input pricing
   * when an official provider rate card documents such a case. Defaults to false.
   */
  allowCachedHigherThanInput?: boolean;
  /**
   * True when the provider charges explicit cache write fees (or storage fees)
   * that cannot be computed from repeated input prefix percentage alone.
   */
  hasSeparateCacheWriteFee: boolean;
  /** Human-readable description of cache write / TTL / storage fee rules. */
  cacheWriteNote?: string;
  /** Verified batch input price in USD per 1M tokens (`null` if unsupported/unconfirmed). */
  batchInputPricePer1M: number | null;
  /** Verified batch output price in USD per 1M tokens (`null` if unsupported/unconfirmed). */
  batchOutputPricePer1M: number | null;
  /** Verified batch discount percentage (0-100), if applicable (`null` if unsupported/unconfirmed). */
  batchDiscountPercent: number | null;
  /**
   * True only when the provider explicitly allows combining batch and prompt caching
   * discounts on the same request group.
   */
  batchStacksWithCaching: boolean;
  /**
   * True only when the provider explicitly documents that the batch discount also applies
   * to cached input read rates (e.g., Anthropic Message Batches API).
   */
  batchAppliesToCachedReads: boolean;
  /** Optional input token threshold where long-context pricing kicks in. */
  longContextThresholdTokens?: number;
  /** Long-context input price per 1M tokens above `longContextThresholdTokens`. */
  longContextInputPricePer1M?: number;
  /** Long-context output price per 1M tokens above `longContextThresholdTokens`. */
  longContextOutputPricePer1M?: number;
  /** Long-context cached input read price per 1M tokens above `longContextThresholdTokens`. */
  longContextCachedInputPricePer1M?: number | null;
  /**
   * Explicitly verified long-context batch input price per 1M tokens.
   * Never silently derived from `batchDiscountPercent`; `null` marks it unavailable.
   */
  longContextBatchInputPricePer1M?: number | null;
  /**
   * Explicitly verified long-context batch output price per 1M tokens.
   * Never silently derived from `batchDiscountPercent`; `null` marks it unavailable.
   */
  longContextBatchOutputPricePer1M?: number | null;
  /** Maximum supported context window in tokens. */
  contextWindowTokens: number;
  /** Task categories the model is eligible to serve. */
  supportedTasks: readonly TaskType[];
  /** General quality tier assignment. */
  qualityTier: QualityTier;
  /** Production vs. preview lifecycle status. */
  lifecycleStatus: ModelLifecycleStatus;
  /** Benchmark evidence status per MODEL_TIERS.md. */
  evidenceStatus: BenchmarkEvidenceStatus;
  /** Capability flags gated by available non-null pricing. */
  capabilities: ModelCapabilities;
  /** Whether the engine has complete, partial, or missing numeric price data. */
  pricingAvailability: PricingAvailability;
  /** Whether rates were directly checked against an official provider source. */
  sourceVerificationStatus: SourceVerificationStatus;
  /**
   * Optional ISO date (YYYY-MM-DD) after which documented pricing rules are scheduled
   * to change (e.g., Gemini 4 cache write surcharge starting January 12, 2027).
   * Future changes are NEVER applied prematurely.
   */
  effectiveUntil?: string;
  /** Official provider pricing documentation URL. */
  pricingSourceUrl: string;
  /** ISO date (YYYY-MM-DD) recorded in PRICING_SOURCES.md (`null` if never checked). */
  dateLastVerified: string | null;
  /** Explicit caveats (peak/off-peak, promo expiry, approximate docs, conflicts, modality cliffs). */
  notes?: readonly string[];
}

/** Input definition describing a single monthly LLM workload. */
export interface Workload {
  /** Unique identifier for this workload. */
  workloadId: string;
  /** Exact API model ID currently serving the workload. */
  currentModelId: string;
  /** Total monthly requests (non-negative integer). */
  monthlyRequests: number;
  /** Average input tokens per request (non-negative). */
  averageInputTokens: number;
  /** Average output tokens per request (non-negative). */
  averageOutputTokens: number;
  /** Primary task type for model suitability checks. */
  taskType: TaskType;
  /** Quality constraint restricting downgrades and routing. */
  qualityRequirement: QualityRequirement;
  /** Percentage of input tokens that match a repeated cacheable prefix (0-100). */
  repeatedInputPercent: number;
  /** Percentage of monthly requests that can wait up to 24 hours for batch processing (0-100). */
  batchablePercent: number;
}

/** Optional configuration controlling the deterministic optimization pipeline. */
export interface CostEngineOptions {
  /**
   * Percentage of requests classified as "easy" during Smart Routing (0-100).
   * Defaults to 70% easy / 30% hard.
   */
  easyRequestPercent?: number;
  /**
   * Whether to apply the final Meterline 20% committed-capacity assignment assumption.
   * Defaults to true.
   */
  applyCommittedCapacity?: boolean;
  /**
   * Whether to allow preview or conflicting-source models as automatic downgrade/routing
   * recommendations in explicit estimate mode. Defaults to `false`.
   */
  includeUnverifiedAndPreviewModels?: boolean;
  /**
   * Optional custom model catalog override (used primarily for deterministic unit test fixtures).
   * Defaults to `MODEL_CATALOG` in `src/lib/pricing/pricing-data.ts`.
   */
  models?: readonly ModelPricing[];
}

/** Identifiers for the five sequential optimization stages. */
export type OptimizationStageId =
  | "downgrade"
  | "caching"
  | "batch"
  | "routing"
  | "capacity";

/** Effective pricing rates resolved for a model given prompt length. */
export interface ResolvedModelRates {
  inputPricePer1M: number;
  outputPricePer1M: number;
  cachedInputPricePer1M: number | null;
  batchInputPricePer1M: number | null;
  batchOutputPricePer1M: number | null;
  longContextApplied: boolean;
  /** True when the model supports batch at standard context, but long-context batch rates are unavailable. */
  longContextBatchUnavailable: boolean;
}

/**
 * Explicit request-group state carried through the pipeline to prevent double counting.
 * Sum of `requestShare` across all groups in a workload always equals 1.
 */
export interface ExecutionSegment {
  label: "primary" | "easy" | "hard";
  model: ModelPricing;
  /** Exact fraction of total workload requests in [0, 1]. */
  requestShare: number;
  /** Exact integer number of monthly requests allocated to this segment. */
  requestCount: number;
  /** Fraction of this segment's input tokens billed at cached read rate in [0, 1]. */
  cachedInputShare: number;
  /** Fraction of this segment's requests billed at batch rates in [0, 1]. */
  batchShare: number;
  /** Whether batch and caching apply simultaneously on the batch portion of this segment. */
  stackCacheOnBatch: boolean;
}

/** Structured explanation emitted by each optimization stage for one workload. */
export interface StageOutcome {
  stage: OptimizationStageId;
  applied: boolean;
  /** Cost immediately before this stage (`null` when base pricing is unknown). */
  costBefore: number | null;
  /** Cost immediately after this stage (`null` when base pricing is unknown). */
  costAfter: number | null;
  /** Incremental saving (`costBefore - costAfter`, or `null` when base pricing is unknown). */
  savings: number | null;
  reason: string;
  warnings: readonly string[];
  /** Present for capacity stage to flag assignment assumption vs. provider discount. */
  isAssumption?: boolean;
}

/** Routing split details when smart routing is applied. */
export interface RoutingSplitSummary {
  easyModelId: string;
  hardModelId: string;
  easyRequestPercent: number;
  hardRequestPercent: number;
  easyRequests: number;
  hardRequests: number;
  easyCost: number;
  hardCost: number;
  /**
   * Portion of Stage D savings attributable purely to switching the easy subset's model
   * under the hard model's existing Stage C cache/batch mode (at standard base rates when
   * that capability is unavailable on the easy model).
   */
  modelSwitchSavings: number;
  /**
   * Additional saving (positive) or lost discount (negative) on the easy subset due to
   * differences in verified caching/batch support between the hard and easy models.
   */
  easyOptimizationDelta: number;
  /** Clear explanation distinguishing model-switch savings from cache/batch differences. */
  attributionNote: string;
}

/** Explicit model recommendation summary (distinguishes single-model vs. routed splits). */
export interface RecommendedModelsSummary {
  mode: "single" | "routed" | "unavailable";
  /** Populated only in `single` mode; `null` when routed across two models or unverified. */
  primaryModelId: string | null;
  /** Populated only in `routed` mode. */
  easyModelId: string | null;
  /** Populated in `single` and `routed` modes. */
  hardModelId: string | null;
}

/** Stage cost snapshot (numeric when verified, `null` when pricing is unavailable). */
export interface StageCosts<T extends number | null = number | null> {
  downgrade: T;
  caching: T;
  batch: T;
  routing: T;
  capacity: T;
}

/** Cost breakdown and optimization trace for a single workload. */
export interface WorkloadCostBreakdown {
  workloadId: string;
  currentModelId: string;
  /** Whether base pricing data is available to calculate this workload (not source verification). */
  pricingStatus: WorkloadPricingStatus;
  /** Numeric pricing data availability for the workload's active model(s). */
  pricingAvailability: PricingAvailability;
  /** Worst source-verification status across the current and selected/routed model(s). */
  sourceVerificationStatus: SourceVerificationStatus;
  /**
   * True when base pricing is missing, any active model is not `officially_verified`,
   * has `pricingAvailability !== "available"` (partial/missing), is in `preview` lifecycle
   * status, or when the 20% committed-capacity assumption stage is applied.
   */
  estimateOnly: boolean;
  /** Explicitly separates officially verified savings from estimate-only or unavailable results. */
  savingsClassification: SavingsClassification;
  /**
   * Single recommended model ID when one model handles all requests; `null` when smart
   * routing splits requests across two models (see `recommendedModels` / `routingSplit`)
   * or when base pricing is unavailable.
   */
  recommendedModelId: string | null;
  /** Structured model selection distinguishing single-model vs. routed easy/hard traffic. */
  recommendedModels: RecommendedModelsSummary;
  taskType: TaskType;
  qualityRequirement: QualityRequirement;
  monthlyRequests: number;
  /** Base monthly input token cost (`null` when base pricing is unknown). */
  baseInputCost: number | null;
  /** Base monthly output token cost (`null` when base pricing is unknown). */
  baseOutputCost: number | null;
  /** Current total monthly cost (`null` when base pricing is unknown). */
  currentMonthlyCost: number | null;
  /** Cost after each sequential optimization stage (`null` when base pricing is unknown). */
  costsAfterStage: StageCosts<number | null>;
  /** Incremental savings attributed to each stage (`null` when base pricing is unknown). */
  savingsByStage: StageCosts<number | null>;
  /** Final optimized monthly spend (`null` when base pricing is unknown). */
  finalMonthlyCost: number | null;
  monthlySavings: number | null;
  annualSavings: number | null;
  savingsPercent: number | null;
  /** Detailed per-stage explanations. */
  stages: {
    downgrade: StageOutcome;
    caching: StageOutcome;
    batch: StageOutcome;
    routing: StageOutcome;
    capacity: StageOutcome;
  };
  /** Populated when smart routing splits requests across two models. */
  routingSplit: RoutingSplitSummary | null;
  /** Warnings for missing pricing, unsupported features, context cliffs, or provisional models. */
  warnings: readonly string[];
}

/** Exact (unrounded) aggregate totals computed strictly across verified-pricing workloads. */
export interface VerifiedPortfolioTotals {
  workloadCount: number;
  currentMonthlyCost: number;
  costsAfterStage: StageCosts<number>;
  savingsByStage: StageCosts<number>;
  finalMonthlyCost: number;
  monthlySavings: number;
  annualSavings: number;
  savingsPercent: number;
}

/** Monetary values rounded to 2 decimal places strictly for display output. */
export interface DisplaySummaryValues {
  currentMonthlyCost: number;
  costAfterDowngrade: number;
  costAfterCaching: number;
  costAfterBatch: number;
  costAfterRouting: number;
  finalMonthlyCost: number;
  savingsDowngrade: number;
  savingsCaching: number;
  savingsBatch: number;
  savingsRouting: number;
  savingsCapacity: number;
  monthlySavings: number;
  annualSavings: number;
  savingsPercent: number;
}

/** Display summary exposing `null` for incomplete portfolios plus separate verified-only totals. */
export interface DisplaySummary {
  currentMonthlyCost: number | null;
  costAfterDowngrade: number | null;
  costAfterCaching: number | null;
  costAfterBatch: number | null;
  costAfterRouting: number | null;
  finalMonthlyCost: number | null;
  savingsDowngrade: number | null;
  savingsCaching: number | null;
  savingsBatch: number | null;
  savingsRouting: number | null;
  savingsCapacity: number | null;
  monthlySavings: number | null;
  annualSavings: number | null;
  savingsPercent: number | null;
  /** Separate 2-decimal rounded summary strictly for workloads with calculable base pricing. */
  pricedOnly: DisplaySummaryValues;
}

/** Aggregate result returned by the deterministic cost engine. */
export interface CostEngineResult {
  currency: "USD";
  /** `incomplete` when one or more workloads lack base pricing data. */
  pricingStatus: PortfolioPricingStatus;
  /** Aggregate numeric pricing availability across evaluated workloads. */
  pricingAvailability: PricingAvailability;
  /** Worst source-verification status across all active models in the run. */
  sourceVerificationStatus: SourceVerificationStatus;
  /**
   * True when the portfolio is incomplete (missing base pricing) or any workload is
   * `estimateOnly` (non-`officially_verified`, partial/missing availability, `preview`
   * model, or committed-capacity assumption stage applied).
   */
  estimateOnly: boolean;
  /** Explicitly distinguishes officially verified savings from estimates or unavailable results. */
  savingsClassification: SavingsClassification;
  /** IDs of workloads whose base pricing is missing. */
  unpricedWorkloadIds: readonly string[];
  /**
   * Complete portfolio monthly cost (`null` when `pricingStatus === "incomplete"` so
   * unknown pricing is never silently summed as `$0.00`).
   */
  currentMonthlyCost: number | null;
  /** Unrounded costs after each stage (`null` when `pricingStatus === "incomplete"`). */
  costsAfterStage: StageCosts<number | null>;
  /** Unrounded incremental savings by stage (`null` when `pricingStatus === "incomplete"`). */
  savingsByStage: StageCosts<number | null>;
  finalMonthlyCost: number | null;
  monthlySavings: number | null;
  annualSavings: number | null;
  savingsPercent: number | null;
  /** Separately calculated totals covering only workloads with calculable base pricing. */
  pricedOnlyTotals: VerifiedPortfolioTotals;
  /** 2-decimal rounded summary intended for UI/report display only. */
  display: DisplaySummary;
  /** Configuration snapshot used for this deterministic run. */
  config: {
    easyRequestPercent: number;
    committedCapacityDiscountPercent: number;
    applyCommittedCapacity: boolean;
    includeUnverifiedAndPreviewModels: boolean;
  };
  /** Per-workload breakdowns and stage explanations. */
  workloads: readonly WorkloadCostBreakdown[];
  /** Deduplicated warnings across all workloads. */
  warnings: readonly string[];
}
