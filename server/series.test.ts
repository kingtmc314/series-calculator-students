// ============================================================
// series.test.ts — Unit tests for seriesRouter
// Tests schema validation and error handling without calling LLM
// ============================================================

import { describe, expect, it, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

// Mock invokeLLM to avoid real API calls in tests
vi.mock("./_core/llm", () => ({
  invokeLLM: vi.fn().mockResolvedValue({
    id: "test",
    created: Date.now(),
    model: "test",
    choices: [
      {
        index: 0,
        message: {
          role: "assistant",
          content: JSON.stringify({
            sumLatex: "\\sum_{r=1}^{n} r",
            closedFormLatex: "\\frac{n(n+1)}{2}",
            simplifiedLatex: "\\frac{n(n+1)}{2}",
            seriesType: "linear",
            isValid: true,
            sampleValues: [1, 3, 6, 10, 15],
          }),
        },
        finish_reason: "stop",
      },
    ],
  }),
}));

function createPublicContext(): TrpcContext {
  return {
    user: null,
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: () => {},
    } as TrpcContext["res"],
  };
}

describe("series.compute", () => {
  it("returns a valid series result for a simple linear series", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.series.compute({
      lower: "1",
      upper: "n",
      term: "r",
      lang: "en",
    });

    expect(result.isValid).toBe(true);
    expect(result.seriesType).toBe("linear");
    expect(result.simplifiedLatex).toBeTruthy();
    expect(result.sumLatex).toBeTruthy();
  });

  it("returns isValid: false when LLM returns computation_failed", async () => {
    const { invokeLLM } = await import("./_core/llm");
    vi.mocked(invokeLLM).mockRejectedValueOnce(new Error("LLM unavailable"));

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.series.compute({
      lower: "1",
      upper: "n",
      term: "r",
      lang: "en",
    });

    expect(result.isValid).toBe(false);
    expect(result.errorMsg).toBe("computation_failed");
  });
});

describe("series.evaluate", () => {
  it("accepts integer lower/upper bounds and returns a result", async () => {
    const { invokeLLM } = await import("./_core/llm");
    vi.mocked(invokeLLM).mockResolvedValueOnce({
      id: "test",
      created: Date.now(),
      model: "test",
      choices: [
        {
          index: 0,
          message: {
            role: "assistant",
            content: JSON.stringify({
              sumLatex: "\\sum_{r=1}^{10} r",
              exactLatex: "55",
              decimalValue: 55,
              usedClosedForm: true,
              stepsLatex: ["= \\frac{10 \\cdot 11}{2} = 55"],
            }),
          },
          finish_reason: "stop",
        },
      ],
    });

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.series.evaluate({
      lower: 1,
      upper: 10,
      term: "r",
      simplifiedLatex: "\\frac{n(n+1)}{2}",
      lang: "en",
    });

    expect(result.exactLatex).toBeTruthy();
    expect(result.usedClosedForm).toBe(true);
    expect(result.stepsLatex).toBeInstanceOf(Array);
  });
});
