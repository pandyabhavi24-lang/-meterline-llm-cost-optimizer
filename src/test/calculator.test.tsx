import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import CalculatorPage from "@/app/calculator/page";
import { CalculatorWorkspace } from "@/components/workload/calculator-workspace";
import { CalculationResults } from "@/components/results/calculation-results";
import { calculateCosts } from "@/lib/cost-engine/calculator";
import type { ModelPricing, Workload } from "@/lib/cost-engine/types";
import { MODEL_CATALOG } from "@/lib/pricing/pricing-data";
import {
  formatUsd,
  loadWorkloadsFromStorage,
  WORKLOAD_STORAGE_KEY,
} from "@/lib/calculator/draft";

function fillForm({
  workloadId,
  modelId = "gpt-6.3-astra",
  monthlyRequests = "100000",
  averageInputTokens = "1000",
  averageOutputTokens = "500",
  taskType = "chat",
  qualityRequirement = "good_enough",
  repeatedInputPercent = "40",
  batchablePercent = "20",
}: {
  workloadId?: string;
  modelId?: string;
  monthlyRequests?: string;
  averageInputTokens?: string;
  averageOutputTokens?: string;
  taskType?: string;
  qualityRequirement?: string;
  repeatedInputPercent?: string;
  batchablePercent?: string;
} = {}) {
  if (workloadId !== undefined) {
    fireEvent.change(screen.getByLabelText(/workload id/i), {
      target: { value: workloadId },
    });
  }
  fireEvent.change(screen.getByLabelText(/current ai model/i), {
    target: { value: modelId },
  });
  fireEvent.change(screen.getByLabelText(/monthly request count/i), {
    target: { value: monthlyRequests },
  });
  fireEvent.change(screen.getByLabelText(/avg input tokens/i), {
    target: { value: averageInputTokens },
  });
  fireEvent.change(screen.getByLabelText(/avg output tokens/i), {
    target: { value: averageOutputTokens },
  });
  fireEvent.change(screen.getByLabelText(/task type/i), {
    target: { value: taskType },
  });
  fireEvent.change(screen.getByLabelText(/quality requirement/i), {
    target: { value: qualityRequirement },
  });
  fireEvent.change(screen.getByLabelText(/repeated input prefix/i), {
    target: { value: repeatedInputPercent },
  });
  fireEvent.change(screen.getByLabelText(/batchable request/i), {
    target: { value: batchablePercent },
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

describe("Meterline Day 3 Calculator", () => {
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

  it("renders the workload form with all required fields and catalog models", () => {
    render(<CalculatorPage />);

    expect(
      screen.getByRole("heading", { level: 1, name: /llm cost calculator/i }),
    ).toBeDefined();
    expect(screen.getByLabelText(/workload id/i)).toBeDefined();
    const modelSelect = screen.getByLabelText(
      /current ai model/i,
    ) as HTMLSelectElement;
    expect(modelSelect.options.length).toBe(MODEL_CATALOG.length);
    expect(screen.getByLabelText(/monthly request count/i)).toBeDefined();
    expect(screen.getByLabelText(/avg input tokens/i)).toBeDefined();
    expect(screen.getByLabelText(/avg output tokens/i)).toBeDefined();
    expect(screen.getByLabelText(/task type/i)).toBeDefined();
    expect(screen.getByLabelText(/quality requirement/i)).toBeDefined();
    expect(screen.getByLabelText(/repeated input prefix/i)).toBeDefined();
    expect(screen.getByLabelText(/batchable request/i)).toBeDefined();
  });

  it("adds multiple workloads and renders deterministic engine results from display values", () => {
    render(<CalculatorWorkspace />);

    const workloadOne: Workload = {
      workloadId: "support-chat",
      currentModelId: "gpt-6.3-astra",
      monthlyRequests: 100000,
      averageInputTokens: 1000,
      averageOutputTokens: 500,
      taskType: "chat",
      qualityRequirement: "good_enough",
      repeatedInputPercent: 40,
      batchablePercent: 20,
    };

    const workloadTwo: Workload = {
      workloadId: "nightly-summary",
      currentModelId: "claude-fable-5-2",
      monthlyRequests: 50000,
      averageInputTokens: 2000,
      averageOutputTokens: 300,
      taskType: "summarization",
      qualityRequirement: "cheapest_that_works",
      repeatedInputPercent: 0,
      batchablePercent: 80,
    };

    fillForm({
      workloadId: workloadOne.workloadId,
      modelId: workloadOne.currentModelId,
      monthlyRequests: String(workloadOne.monthlyRequests),
      averageInputTokens: String(workloadOne.averageInputTokens),
      averageOutputTokens: String(workloadOne.averageOutputTokens),
      taskType: workloadOne.taskType,
      qualityRequirement: workloadOne.qualityRequirement,
      repeatedInputPercent: String(workloadOne.repeatedInputPercent),
      batchablePercent: String(workloadOne.batchablePercent),
    });
    fireEvent.click(screen.getByRole("button", { name: /add workload/i }));

    fillForm({
      workloadId: workloadTwo.workloadId,
      modelId: workloadTwo.currentModelId,
      monthlyRequests: String(workloadTwo.monthlyRequests),
      averageInputTokens: String(workloadTwo.averageInputTokens),
      averageOutputTokens: String(workloadTwo.averageOutputTokens),
      taskType: workloadTwo.taskType,
      qualityRequirement: workloadTwo.qualityRequirement,
      repeatedInputPercent: String(workloadTwo.repeatedInputPercent),
      batchablePercent: String(workloadTwo.batchablePercent),
    });
    fireEvent.click(screen.getByRole("button", { name: /add workload/i }));

    const list = screen.getByRole("list", { name: /configured workloads/i });
    expect(within(list).getByText("support-chat")).toBeDefined();
    expect(within(list).getByText("nightly-summary")).toBeDefined();

    const expected = calculateCosts([workloadOne, workloadTwo]);
    expect(screen.getByTestId("current-monthly-cost").textContent).toBe(
      formatUsd(expected.display.currentMonthlyCost),
    );
    expect(screen.getByTestId("optimized-monthly-cost").textContent).toBe(
      formatUsd(expected.display.finalMonthlyCost),
    );
    expect(screen.getByTestId("monthly-savings").textContent).toBe(
      formatUsd(expected.display.monthlySavings),
    );
    expect(screen.getByTestId("annual-savings").textContent).toBe(
      formatUsd(expected.display.annualSavings),
    );

    expect(
      screen.getByText(/estimate only — not officially verified savings/i),
    ).toBeDefined();
    expect(
      screen.getByText(/^20% committed-capacity assignment assumption$/i),
    ).toBeDefined();
    expect(screen.getByText(/pricing: complete/i)).toBeDefined();
    expect(
      screen.getAllByText(/search summary only \(unverified\)/i).length,
    ).toBeGreaterThan(0);

    const warningsList = screen.getByRole("list", { name: /engine warnings/i });
    expect(warningsList.querySelectorAll("li").length).toBe(
      expected.warnings.length,
    );
  });

  it("supports editing, removing, and clearing workloads with confirmation", () => {
    render(<CalculatorWorkspace />);

    fillForm({
      workloadId: "alpha",
      monthlyRequests: "10000",
      averageInputTokens: "500",
      averageOutputTokens: "200",
    });
    fireEvent.click(screen.getByRole("button", { name: /add workload/i }));

    fillForm({
      workloadId: "beta",
      monthlyRequests: "20000",
      averageInputTokens: "800",
      averageOutputTokens: "400",
    });
    fireEvent.click(screen.getByRole("button", { name: /add workload/i }));

    // Edit alpha
    fireEvent.click(
      screen.getByRole("button", { name: /edit workload alpha/i }),
    );
    fireEvent.change(screen.getByLabelText(/monthly request count/i), {
      target: { value: "25000" },
    });
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    const list = screen.getByRole("list", { name: /configured workloads/i });
    expect(within(list).getByText("25,000")).toBeDefined();

    // Remove beta
    fireEvent.click(
      screen.getByRole("button", { name: /remove workload beta/i }),
    );
    expect(within(list).queryByText("beta")).toBeNull();
    expect(within(list).getByText("alpha")).toBeDefined();

    // Clear all -> cancel first
    fireEvent.click(screen.getByRole("button", { name: /clear all/i }));
    expect(screen.getByRole("alertdialog")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(within(list).getByText("alpha")).toBeDefined();

    // Clear all -> confirm
    fireEvent.click(screen.getByRole("button", { name: /clear all/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm clear all/i }));
    expect(screen.getByText(/no workloads added yet/i)).toBeDefined();
    expect(window.localStorage.getItem(WORKLOAD_STORAGE_KEY)).toBeNull();
  });

  it("displays clear validation errors via validateWorkloads", () => {
    render(<CalculatorWorkspace />);

    // Decimal requests, negative tokens, out-of-range percentages
    fillForm({
      workloadId: "invalid-case",
      monthlyRequests: "12.5",
      averageInputTokens: "-100",
      averageOutputTokens: "-50",
      repeatedInputPercent: "150",
      batchablePercent: "-5",
    });
    fireEvent.click(screen.getByRole("button", { name: /add workload/i }));

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toMatch(/whole integer/i);
    expect(alert.textContent).toMatch(/non-negative/i);
    expect(alert.textContent).toMatch(/between 0 and 100/i);
    expect(screen.getByText(/no workloads added yet/i)).toBeDefined();

    // Blank numeric field rejected instead of coerced to 0
    fillForm({
      workloadId: "blank-case",
      monthlyRequests: "",
      averageInputTokens: "100",
      averageOutputTokens: "100",
      repeatedInputPercent: "0",
      batchablePercent: "0",
    });
    fireEvent.click(screen.getByRole("button", { name: /add workload/i }));
    expect(screen.getByRole("alert").textContent).toMatch(/valid number/i);

    // Valid workload followed by duplicate workload ID
    fillForm({
      workloadId: "dup-id",
      monthlyRequests: "1000",
      averageInputTokens: "200",
      averageOutputTokens: "100",
      repeatedInputPercent: "0",
      batchablePercent: "0",
    });
    fireEvent.click(screen.getByRole("button", { name: /add workload/i }));

    fillForm({
      workloadId: "dup-id",
      monthlyRequests: "2000",
      averageInputTokens: "200",
      averageOutputTokens: "100",
      repeatedInputPercent: "0",
      batchablePercent: "0",
    });
    fireEvent.click(screen.getByRole("button", { name: /add workload/i }));

    expect(screen.getByRole("alert").textContent).toMatch(
      /duplicate workload id "dup-id"/i,
    );
  });

  it("persists workloads in localStorage and restores them across remounts", () => {
    const { unmount } = render(<CalculatorWorkspace />);

    fillForm({
      workloadId: "persisted-job",
      modelId: "gemini-4-carbon",
      monthlyRequests: "30000",
      averageInputTokens: "1200",
      averageOutputTokens: "300",
      taskType: "rag_qa",
      qualityRequirement: "good_enough",
      repeatedInputPercent: "50",
      batchablePercent: "25",
    });
    fireEvent.click(screen.getByRole("button", { name: /add workload/i }));

    const savedRaw = window.localStorage.getItem(WORKLOAD_STORAGE_KEY);
    expect(savedRaw).not.toBeNull();
    const parsed = JSON.parse(savedRaw as string) as Workload[];
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.workloadId).toBe("persisted-job");

    unmount();

    render(<CalculatorWorkspace />);
    const list = screen.getByRole("list", { name: /configured workloads/i });
    expect(within(list).getByText("persisted-job")).toBeDefined();
    expect(screen.getByTestId("current-monthly-cost").textContent).not.toBe(
      "Unavailable",
    );
  });

  it("handles corrupted and schema-invalid localStorage data safely", () => {
    window.localStorage.setItem(WORKLOAD_STORAGE_KEY, "{not valid json");
    const corrupted = loadWorkloadsFromStorage();
    expect(corrupted.workloads).toEqual([]);
    expect(corrupted.warning).toMatch(/corrupted/i);

    const { unmount } = render(<CalculatorWorkspace />);
    expect(screen.getByRole("status").textContent).toMatch(/corrupted/i);
    unmount();

    window.localStorage.setItem(
      WORKLOAD_STORAGE_KEY,
      JSON.stringify([
        {
          workloadId: "bad-model",
          currentModelId: "non-existent-model",
          monthlyRequests: 1000,
          averageInputTokens: 100,
          averageOutputTokens: 100,
          taskType: "chat",
          qualityRequirement: "good_enough",
          repeatedInputPercent: 0,
          batchablePercent: 0,
        },
      ]),
    );
    render(<CalculatorWorkspace />);
    expect(screen.getByRole("status").textContent).toMatch(/failed validation/i);
    expect(screen.getByText(/no workloads added yet/i)).toBeDefined();
  });

  it("renders safely on the server without accessing localStorage", () => {
    const html = renderToString(<CalculatorPage />);
    expect(html).toContain("LLM Cost Calculator");
    expect(html).toContain("No workloads added yet");
  });

  it("renders missing pricing as Unavailable rather than $0.00", () => {
    const fixtureCatalog: ModelPricing[] = [
      {
        id: "unpriced-test-model",
        provider: "openai",
        developer: "OpenAI",
        hostedByThirdParty: false,
        displayName: "Unpriced Test Model",
        inputPricePer1M: null,
        outputPricePer1M: null,
        cachedInputPricePer1M: null,
        hasSeparateCacheWriteFee: false,
        batchInputPricePer1M: null,
        batchOutputPricePer1M: null,
        batchDiscountPercent: null,
        batchStacksWithCaching: false,
        batchAppliesToCachedReads: false,
        contextWindowTokens: 128000,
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
    ];

    const result = calculateCosts(
      [
        {
          workloadId: "missing-cost-job",
          currentModelId: "unpriced-test-model",
          monthlyRequests: 10000,
          averageInputTokens: 1000,
          averageOutputTokens: 500,
          taskType: "chat",
          qualityRequirement: "good_enough",
          repeatedInputPercent: 0,
          batchablePercent: 0,
        },
      ],
      { models: fixtureCatalog },
    );

    render(<CalculationResults result={result} />);

    expect(screen.getByTestId("current-monthly-cost").textContent).toBe(
      "Unavailable",
    );
    expect(screen.getByTestId("optimized-monthly-cost").textContent).toBe(
      "Unavailable",
    );
    expect(screen.getByTestId("monthly-savings").textContent).toBe(
      "Unavailable",
    );
    expect(screen.getByTestId("annual-savings").textContent).toBe(
      "Unavailable",
    );
    expect(
      screen.getByText(/missing prices are never treated as \$0\.00/i),
    ).toBeDefined();
    expect(screen.getByText(/pricing: incomplete/i)).toBeDefined();
  });

  it("keeps added workloads in memory with a warning when localStorage is unavailable", () => {
    const unavailableStorage: Storage = {
      get length() {
        return 0;
      },
      clear() {
        throw new Error("localStorage unavailable");
      },
      getItem() {
        throw new Error("localStorage unavailable");
      },
      key() {
        throw new Error("localStorage unavailable");
      },
      removeItem() {
        throw new Error("localStorage unavailable");
      },
      setItem() {
        throw new Error("localStorage unavailable");
      },
    };
    Object.defineProperty(window, "localStorage", {
      value: unavailableStorage,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "localStorage", {
      value: unavailableStorage,
      configurable: true,
      writable: true,
    });

    const { rerender } = render(<CalculatorWorkspace />);
    expect(screen.getByRole("status").textContent).toMatch(
      /browser storage is unavailable/i,
    );

    fillForm({
      workloadId: "in-memory-job",
      modelId: "gpt-6.3-astra",
      monthlyRequests: "10000",
      averageInputTokens: "1000",
      averageOutputTokens: "500",
      taskType: "chat",
      qualityRequirement: "good_enough",
      repeatedInputPercent: "20",
      batchablePercent: "10",
    });
    fireEvent.click(screen.getByRole("button", { name: /add workload/i }));

    rerender(<CalculatorWorkspace />);

    const list = screen.getByRole("list", { name: /configured workloads/i });
    expect(within(list).getByText("in-memory-job")).toBeDefined();
    expect(screen.getByRole("status").textContent).toMatch(
      /could not save workload drafts to browser storage/i,
    );
    expect(screen.getByTestId("current-monthly-cost").textContent).not.toBe(
      "Unavailable",
    );
  });
});
