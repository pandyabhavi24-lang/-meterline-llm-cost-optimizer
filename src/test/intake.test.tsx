import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { handleWorkloadIntakeRequest } from "@/lib/ai/intake-handler";
import {
  estimateMaxRequestCostUsd,
  resetIntakeLimitersForTests,
} from "@/lib/ai/intake-limits";
import {
  MAX_INTAKE_DESCRIPTION_CHARS,
  normalizeAndValidateExtraction,
  type IntakeApiSuccessResponse,
} from "@/lib/ai/intake-schema";
import {
  buildGeminiResponseJsonSchema,
  WORKLOAD_EXTRACTION_SYSTEM_PROMPT,
  type GeminiClientLike,
} from "@/lib/ai/gemini-intake";
import { CalculatorWorkspace } from "@/components/workload/calculator-workspace";

const VALID_EXTRACTION = {
  workload: {
    workloadId: "support-bot",
    currentModelId: "gpt-6.3-astra",
    monthlyRequests: 300000,
    averageInputTokens: 1500,
    averageOutputTokens: 350,
    taskType: "chat",
    qualityRequirement: "good_enough",
    repeatedInputPercent: 60,
    batchablePercent: 0,
  },
  fieldProvenance: {
    workloadId: "explicit",
    currentModelId: "explicit",
    monthlyRequests: "inferred",
    averageInputTokens: "explicit",
    averageOutputTokens: "explicit",
    taskType: "inferred",
    qualityRequirement: "explicit",
    repeatedInputPercent: "explicit",
    batchablePercent: "defaulted",
  },
  missingFields: [],
  clarificationNeeded: false,
  clarificationMessage: null,
  assumptions: [
    "Converted 10,000 requests/day to 300,000 monthly requests using 30 days/month.",
    "Defaulted batchablePercent to 0% because live chat requests cannot wait 24 hours.",
  ],
};

function makeRequest(body: unknown, ip = "203.0.113.10"): Request {
  return new Request("http://localhost:3000/api/workload-intake", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function makeMockClient(
  response: {
    text?: string;
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      thoughtsTokenCount?: number;
    };
  },
  errorToThrow?: Error,
): (apiKey: string) => GeminiClientLike {
  return () => ({
    models: {
      async generateContent() {
        if (errorToThrow) {
          throw errorToThrow;
        }
        return response;
      },
    },
  });
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe("Plain-English Workload Intake — API & Guardrails", () => {
  beforeEach(() => {
    resetIntakeLimitersForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uses lowercase standard JSON Schema types for Gemini responseJsonSchema", () => {
    const schema = buildGeminiResponseJsonSchema();
    expect(schema.type).toBe("object");
    const workload = (schema.properties as Record<string, { type: string; properties: Record<string, { type: unknown }> }>).workload;
    expect(workload?.type).toBe("object");
    expect(workload?.properties.currentModelId?.type).toEqual(["string", "null"]);
    expect(workload?.properties.monthlyRequests?.type).toEqual(["number", "null"]);
  });

  it("returns validated structured extraction and reconciles token usage against budget", async () => {
    const res = await handleWorkloadIntakeRequest(
      makeRequest({
        description:
          "support-bot on gpt-6.3-astra handling 10,000 requests/day with 1500 in and 350 out tokens",
      }),
      {
        env: { LLM_API_KEY: "test-server-only-key", AI_DAILY_BUDGET_USD: "1.00" },
        clientFactory: makeMockClient({
          text: JSON.stringify(VALID_EXTRACTION),
          usageMetadata: {
            promptTokenCount: 600,
            candidatesTokenCount: 200,
            thoughtsTokenCount: 50,
          },
        }),
      },
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as IntakeApiSuccessResponse;
    expect(data.status).toBe("ready");
    expect(data.workload.currentModelId).toBe("gpt-6.3-astra");
    expect(data.workload.monthlyRequests).toBe(300000);
    expect(data.fieldProvenance.monthlyRequests).toBe("inferred");
    expect(data.fieldProvenance.batchablePercent).toBe("defaulted");
    expect(data.metadata.budget.accountingMode).toBe("process_local");
    expect(data.metadata.budget.isGloballyEnforced).toBe(false);
    expect(data.metadata.budget.dailyLimitUsd).toBe(1);
    expect(data.metadata.budget.reservedOrSpentUsd).toBeLessThan(
      data.metadata.estimatedRequestCostUsd,
    );
    expect(JSON.stringify(data)).not.toContain("test-server-only-key");
  });

  it("returns needs_clarification when required fields are missing instead of inventing values", async () => {
    const partial = {
      workload: {
        workloadId: "ticket-summarizer",
        currentModelId: null,
        monthlyRequests: null,
        averageInputTokens: 1800,
        averageOutputTokens: 300,
        taskType: "summarization",
        qualityRequirement: "good_enough",
        repeatedInputPercent: 0,
        batchablePercent: 100,
      },
      fieldProvenance: {
        workloadId: "defaulted",
        currentModelId: "missing",
        monthlyRequests: "missing",
        averageInputTokens: "explicit",
        averageOutputTokens: "explicit",
        taskType: "explicit",
        qualityRequirement: "inferred",
        repeatedInputPercent: "defaulted",
        batchablePercent: "inferred",
      },
      missingFields: ["currentModelId", "monthlyRequests"],
      clarificationNeeded: true,
      clarificationMessage:
        "Please specify which AI model you currently use and your monthly request count.",
      assumptions: ["Defaulted repeatedInputPercent to 0%."],
    };

    const res = await handleWorkloadIntakeRequest(
      makeRequest({ description: "We summarize tickets overnight with 1800 in and 300 out." }),
      {
        env: { LLM_API_KEY: "test-key" },
        clientFactory: makeMockClient({ text: JSON.stringify(partial) }),
      },
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as IntakeApiSuccessResponse;
    expect(data.status).toBe("needs_clarification");
    expect(data.workload.currentModelId).toBeNull();
    expect(data.workload.monthlyRequests).toBeNull();
    expect(data.missingFields).toEqual(["currentModelId", "monthlyRequests"]);
    expect(data.fieldProvenance.currentModelId).toBe("missing");
  });

  it("ignores non-null valid fields in Gemini missingFields and keeps null fields missing", () => {
    const contradictory = {
      ...VALID_EXTRACTION,
      workload: {
        ...VALID_EXTRACTION.workload,
        monthlyRequests: null,
      },
      fieldProvenance: {
        ...VALID_EXTRACTION.fieldProvenance,
        currentModelId: "missing",
        monthlyRequests: "explicit",
      },
      // Contradictory: lists valid non-null currentModelId & taskType as missing
      missingFields: ["currentModelId", "taskType"],
      clarificationNeeded: false,
      clarificationMessage: null,
    };

    const normalized = normalizeAndValidateExtraction(contradictory);
    expect(normalized.ok).toBe(true);
    if (!normalized.ok) return;

    expect(normalized.status).toBe("needs_clarification");
    expect(normalized.missingFields).toEqual(["monthlyRequests"]);
    expect(normalized.fieldProvenance.currentModelId).toBe("inferred");
    expect(normalized.fieldProvenance.monthlyRequests).toBe("missing");
    expect(normalized.clarificationMessage).toContain("monthlyRequests");
    expect(normalized.clarificationMessage).not.toContain("currentModelId");
  });

  it("uses a general ambiguity fallback message when clarificationNeeded is true with no missing fields", () => {
    const ambiguous = {
      ...VALID_EXTRACTION,
      missingFields: [],
      clarificationNeeded: true,
      clarificationMessage: null,
    };

    const normalized = normalizeAndValidateExtraction(ambiguous);
    expect(normalized.ok).toBe(true);
    if (!normalized.ok) return;

    expect(normalized.status).toBe("needs_clarification");
    expect(normalized.missingFields).toEqual([]);
    expect(normalized.clarificationMessage).toMatch(
      /review the extracted workload values/i,
    );
    expect(normalized.clarificationMessage).not.toMatch(/:\s*\.$/);
  });

  it("rejects invalid JSON returned by Gemini with fallbackToManual", async () => {
    const res = await handleWorkloadIntakeRequest(
      makeRequest({ description: "Valid description" }),
      {
        env: { LLM_API_KEY: "test-key" },
        clientFactory: makeMockClient({ text: "{not valid json" }),
      },
    );

    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.code).toBe("MALFORMED_OUTPUT");
    expect(body.fallbackToManual).toBe(true);
  });

  it("rejects invalid model IDs not present in MODEL_CATALOG", async () => {
    const badModel = {
      ...VALID_EXTRACTION,
      workload: {
        ...VALID_EXTRACTION.workload,
        currentModelId: "imaginary-model-9000",
      },
    };

    const normalized = normalizeAndValidateExtraction(badModel);
    expect(normalized.ok).toBe(false);

    const res = await handleWorkloadIntakeRequest(
      makeRequest({ description: "Using imaginary-model-9000" }),
      {
        env: { LLM_API_KEY: "test-key" },
        clientFactory: makeMockClient({ text: JSON.stringify(badModel) }),
      },
    );
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.code).toBe("VALIDATION_FAILED");
    expect(body.fallbackToManual).toBe(true);
  });

  it("rejects invalid enum values for taskType and qualityRequirement", () => {
    const badEnum = {
      ...VALID_EXTRACTION,
      workload: {
        ...VALID_EXTRACTION.workload,
        taskType: "video_editing",
        qualityRequirement: "ultra_cheap",
      },
    };
    const normalized = normalizeAndValidateExtraction(badEnum);
    expect(normalized.ok).toBe(false);
  });

  it("rejects empty input and excessively long input", async () => {
    const emptyRes = await handleWorkloadIntakeRequest(
      makeRequest({ description: "   " }),
      { env: { LLM_API_KEY: "test-key" } },
    );
    expect(emptyRes.status).toBe(400);
    expect((await emptyRes.json()).code).toBe("INVALID_REQUEST");

    const tooLongRes = await handleWorkloadIntakeRequest(
      makeRequest({ description: "a".repeat(MAX_INTAKE_DESCRIPTION_CHARS + 1) }),
      { env: { LLM_API_KEY: "test-key" } },
    );
    expect(tooLongRes.status).toBe(400);
    expect((await tooLongRes.json()).code).toBe("INVALID_REQUEST");
  });

  it("fails gracefully when LLM_API_KEY is missing", async () => {
    const res = await handleWorkloadIntakeRequest(
      makeRequest({ description: "100k chat requests on gpt-6.3-astra" }),
      { env: {} },
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.code).toBe("AI_NOT_CONFIGURED");
    expect(body.fallbackToManual).toBe(true);
  });

  it("handles provider timeout and provider errors without leaking secrets", async () => {
    const abortErr = new Error("Request aborted");
    abortErr.name = "AbortError";

    const timeoutRes = await handleWorkloadIntakeRequest(
      makeRequest({ description: "Timeout test" }, "198.51.100.1"),
      {
        env: { LLM_API_KEY: "secret-key-abc" },
        clientFactory: makeMockClient({}, abortErr),
      },
    );
    expect(timeoutRes.status).toBe(504);
    const timeoutBody = await timeoutRes.json();
    expect(timeoutBody.code).toBe("PROVIDER_TIMEOUT");
    expect(timeoutBody.fallbackToManual).toBe(true);

    const failureRes = await handleWorkloadIntakeRequest(
      makeRequest({ description: "Failure test" }, "198.51.100.2"),
      {
        env: { LLM_API_KEY: "secret-key-abc" },
        clientFactory: makeMockClient(
          {},
          new Error("Internal SDK error with secret-key-abc"),
        ),
      },
    );
    expect(failureRes.status).toBe(502);
    const failureText = JSON.stringify(await failureRes.json());
    expect(failureText).toContain("PROVIDER_ERROR");
    expect(failureText).not.toContain("secret-key-abc");
  });

  it("enforces server-side rate limiting with Retry-After", async () => {
    const env = {
      LLM_API_KEY: "test-key",
      AI_RATE_LIMIT_MAX_REQUESTS: "2",
      AI_RATE_LIMIT_WINDOW_MS: "60000",
    };
    const factory = makeMockClient({ text: JSON.stringify(VALID_EXTRACTION) });

    const r1 = await handleWorkloadIntakeRequest(
      makeRequest({ description: "Call 1" }, "192.0.2.5"),
      { env, clientFactory: factory, nowMs: 1_000_000 },
    );
    const r2 = await handleWorkloadIntakeRequest(
      makeRequest({ description: "Call 2" }, "192.0.2.5"),
      { env, clientFactory: factory, nowMs: 1_001_000 },
    );
    const r3 = await handleWorkloadIntakeRequest(
      makeRequest({ description: "Call 3" }, "192.0.2.5"),
      { env, clientFactory: factory, nowMs: 1_002_000 },
    );

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    expect(r3.headers.get("Retry-After")).not.toBeNull();
    expect((await r3.json()).code).toBe("RATE_LIMITED");
  });

  it("fails closed for invalid daily budgets >= $5 and rejects requests exceeding remaining budget", async () => {
    const invalidBudgetRes = await handleWorkloadIntakeRequest(
      makeRequest({ description: "Invalid budget" }),
      { env: { LLM_API_KEY: "test-key", AI_DAILY_BUDGET_USD: "5.00" } },
    );
    expect(invalidBudgetRes.status).toBe(503);
    expect((await invalidBudgetRes.json()).code).toBe("INVALID_BUDGET_CONFIG");

    const est = estimateMaxRequestCostUsd({
      systemPrompt: WORKLOAD_EXTRACTION_SYSTEM_PROMPT,
      userPrompt: "test",
    });
    expect(est.ok).toBe(true);
    const tinyBudget = est.ok ? (est.maxCostUsd * 0.5).toFixed(6) : "0.0001";

    const exceededRes = await handleWorkloadIntakeRequest(
      makeRequest({ description: "Over budget" }),
      {
        env: { LLM_API_KEY: "test-key", AI_DAILY_BUDGET_USD: tinyBudget },
        clientFactory: makeMockClient({ text: JSON.stringify(VALID_EXTRACTION) }),
      },
    );
    expect(exceededRes.status).toBe(429);
    const exceededBody = await exceededRes.json();
    expect(exceededBody.code).toBe("BUDGET_EXCEEDED");
    expect(exceededBody.fallbackToManual).toBe(true);
  });
});

describe("Plain-English Workload Intake — Frontend Review & Fallback", () => {
  beforeEach(() => {
    const storage = createMemoryStorage();
    Object.defineProperty(window, "localStorage", {
      value: storage,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "localStorage", {
      value: storage,
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("requires review & editing before adding extracted workload and displays provenance badges", async () => {
    const apiPayload: IntakeApiSuccessResponse = {
      status: "ready",
      workload: VALID_EXTRACTION.workload as IntakeApiSuccessResponse["workload"],
      fieldProvenance:
        VALID_EXTRACTION.fieldProvenance as IntakeApiSuccessResponse["fieldProvenance"],
      missingFields: [],
      clarificationMessage: null,
      assumptions: VALID_EXTRACTION.assumptions,
      metadata: {
        model: "gemini-3.1-flash-lite",
        pricingVerificationStatus: "search_summary_only",
        pricingSourceUrl: "https://ai.google.dev/gemini-api/docs/pricing",
        estimatedRequestCostUsd: 0.0025,
        budget: {
          dailyLimitUsd: 1,
          reservedOrSpentUsd: 0.0005,
          remainingUsd: 0.9995,
          accountingMode: "process_local",
          isGloballyEnforced: false,
        },
      },
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(apiPayload), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    render(<CalculatorWorkspace />);

    fireEvent.click(
      screen.getByRole("button", { name: /use example description/i }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /analyse description/i }),
    );

    await waitFor(() => {
      expect(
        screen.getByRole("heading", {
          name: /review extracted workload before adding/i,
        }),
      ).toBeDefined();
    });

    // Must NOT auto-add before confirmation.
    expect(screen.getByText(/no workloads added yet/i)).toBeDefined();
    expect(screen.getAllByText("Explicit").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Inferred").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Defaulted").length).toBeGreaterThan(0);

    // Edit extracted value before confirming.
    const reqInput = screen.getByLabelText(
      /monthly request count/i,
      { selector: "#review-monthly-requests" },
    );
    fireEvent.change(reqInput, { target: { value: "250000" } });

    fireEvent.click(
      screen.getByRole("button", { name: /confirm & add workload/i }),
    );

    const list = screen.getByRole("list", { name: /configured workloads/i });
    expect(within(list).getByText("support-bot")).toBeDefined();
    expect(within(list).getByText("250,000")).toBeDefined();
  });

  it("keeps the manual workload form usable when AI intake fails or is unconfigured", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: "Plain-English AI intake is not configured on this server.",
            code: "AI_NOT_CONFIGURED",
            fallbackToManual: true,
          }),
          {
            status: 503,
            headers: { "Content-Type": "application/json" },
          },
        ),
      ),
    );

    render(<CalculatorWorkspace />);

    fireEvent.change(screen.getByLabelText(/describe your workload/i), {
      target: { value: "50k requests on gpt-6.3-astra" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /analyse description/i }),
    );

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(
        /manual entry below remains fully available/i,
      );
    });

    // Manual form still works cleanly.
    fireEvent.change(screen.getByLabelText(/workload id/i), {
      target: { value: "manual-fallback-job" },
    });
    fireEvent.change(screen.getByLabelText(/monthly request count/i), {
      target: { value: "10000" },
    });
    fireEvent.change(screen.getByLabelText(/avg input tokens/i), {
      target: { value: "800" },
    });
    fireEvent.change(screen.getByLabelText(/avg output tokens/i), {
      target: { value: "200" },
    });
    fireEvent.click(screen.getByRole("button", { name: /add workload/i }));

    const list = screen.getByRole("list", { name: /configured workloads/i });
    expect(within(list).getByText("manual-fallback-job")).toBeDefined();
  });

  it("updates review status and provenance when missing fields are supplied without breaking confirmation", async () => {
    const partialPayload: IntakeApiSuccessResponse = {
      status: "needs_clarification",
      workload: {
        workloadId: "clarify-job",
        currentModelId: null,
        monthlyRequests: null,
        averageInputTokens: 1200,
        averageOutputTokens: 300,
        taskType: "summarization",
        qualityRequirement: "good_enough",
        repeatedInputPercent: 0,
        batchablePercent: 50,
      },
      fieldProvenance: {
        workloadId: "defaulted",
        currentModelId: "missing",
        monthlyRequests: "missing",
        averageInputTokens: "explicit",
        averageOutputTokens: "explicit",
        taskType: "explicit",
        qualityRequirement: "inferred",
        repeatedInputPercent: "defaulted",
        batchablePercent: "explicit",
      },
      missingFields: ["currentModelId", "monthlyRequests"],
      clarificationMessage:
        "Please review and supply missing or ambiguous field(s): currentModelId, monthlyRequests.",
      assumptions: ["Defaulted repeatedInputPercent to 0%."],
      metadata: {
        model: "gemini-3.1-flash-lite",
        pricingVerificationStatus: "search_summary_only",
        pricingSourceUrl: "https://ai.google.dev/gemini-api/docs/pricing",
        estimatedRequestCostUsd: 0.0025,
        budget: {
          dailyLimitUsd: 1,
          reservedOrSpentUsd: 0.0005,
          remainingUsd: 0.9995,
          accountingMode: "process_local",
          isGloballyEnforced: false,
        },
      },
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(partialPayload), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    render(<CalculatorWorkspace />);

    fireEvent.change(screen.getByLabelText(/describe your workload/i), {
      target: { value: "Summarize 1200 in / 300 out tokens" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /analyse description/i }),
    );

    await waitFor(() => {
      expect(screen.getByText(/needs clarification/i)).toBeDefined();
    });

    // Supply first missing field -> still needs clarification for monthlyRequests
    fireEvent.change(
      screen.getByLabelText(/current ai model/i, {
        selector: "#review-model-id",
      }),
      { target: { value: "gpt-6.3-astra" } },
    );
    expect(screen.getByText(/needs clarification/i)).toBeDefined();

    // Supply second missing field -> status updates to Ready to confirm
    fireEvent.change(
      screen.getByLabelText(/monthly request count/i, {
        selector: "#review-monthly-requests",
      }),
      { target: { value: "45000" } },
    );
    expect(screen.getByText(/ready to confirm/i)).toBeDefined();

    // Confirm & add workload validates via validateWorkloads and adds to list
    fireEvent.click(
      screen.getByRole("button", { name: /confirm & add workload/i }),
    );

    const list = screen.getByRole("list", { name: /configured workloads/i });
    expect(within(list).getByText("clarify-job")).toBeDefined();
    expect(within(list).getByText("45,000")).toBeDefined();
  });

  it("does not dismiss ambiguity clarification when no missing fields exist", async () => {
    const ambiguousPayload: IntakeApiSuccessResponse = {
      status: "needs_clarification",
      workload: VALID_EXTRACTION.workload as IntakeApiSuccessResponse["workload"],
      fieldProvenance:
        VALID_EXTRACTION.fieldProvenance as IntakeApiSuccessResponse["fieldProvenance"],
      missingFields: [],
      clarificationMessage:
        "Please confirm whether 10,000 requests/day applies to all 30 days.",
      assumptions: VALID_EXTRACTION.assumptions,
      metadata: {
        model: "gemini-3.1-flash-lite",
        pricingVerificationStatus: "search_summary_only",
        pricingSourceUrl: "https://ai.google.dev/gemini-api/docs/pricing",
        estimatedRequestCostUsd: 0.0025,
        budget: {
          dailyLimitUsd: 1,
          reservedOrSpentUsd: 0.0005,
          remainingUsd: 0.9995,
          accountingMode: "process_local",
          isGloballyEnforced: false,
        },
      },
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(ambiguousPayload), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    render(<CalculatorWorkspace />);

    fireEvent.change(screen.getByLabelText(/describe your workload/i), {
      target: { value: "10,000 requests/day on gpt-6.3-astra" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /analyse description/i }),
    );

    await waitFor(() => {
      expect(screen.getByText(/needs clarification/i)).toBeDefined();
    });

    fireEvent.change(
      screen.getByLabelText(/repeated prefix/i, {
        selector: "#review-repeated-input",
      }),
      { target: { value: "50" } },
    );

    expect(screen.getByText(/needs clarification/i)).toBeDefined();
    expect(
      screen.getByText(
        /please confirm whether 10,000 requests\/day applies to all 30 days\./i,
      ),
    ).toBeDefined();
  });
});
