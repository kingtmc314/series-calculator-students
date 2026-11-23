import { beforeEach, describe, expect, it, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { invokeLLM } from "./_core/llm";
import { verifyClosedForm } from "./seriesMath";

vi.mock("./_core/llm", () => ({ invokeLLM: vi.fn() }));
const context = {
  user: null,
  req: { protocol: "https", headers: {} },
  res: { clearCookie() {} },
} as TrpcContext;
const caller = () => appRouter.createCaller(context).series;
const candidate = (simplifiedLatex: string) => ({
  id: "test",
  created: 1,
  model: "test",
  choices: [
    {
      index: 0,
      message: {
        role: "assistant" as const,
        content: JSON.stringify({ simplifiedLatex, seriesType: "polynomial" }),
      },
      finish_reason: "stop",
    },
  ],
});
beforeEach(() => {
  vi.mocked(invokeLLM).mockReset();
});

describe("Part 1 exact computation and fail-closed validation", () => {
  it("derives a common formula locally without AI", async () => {
    const result = await caller().compute({
      lower: "1",
      upper: "n",
      term: "r",
    });
    expect(result.isValid).toBe(true);
    expect(result.verification).toBe("deterministic");
    expect(result.errorMsg).toBeUndefined();
    expect(result.verificationNs).toEqual([1, 2, 3, 4, 5, 7, 10, 13]);
    expect(result.sampleValues).toEqual([1, 3, 6, 10, 15, 28, 55, 91]);
    expect(result.derivationSteps?.length).toBeGreaterThan(1);
    expect(invokeLLM).not.toHaveBeenCalled();
  });
  it.each([
    ["1", "n", "r^2", [1, 5, 14, 30, 55, 140, 385, 819]],
    ["0", "n-1", "2^r", [1, 3, 7, 15, 31, 127, 1023, 8191]],
    ["n+1", "2n", "r", [2, 7, 15, 26, 40, 77, 155, 260]],
  ])(
    "returns exact samples for %s..%s of %s",
    async (lower, upper, term, values) => {
      const result = await caller().compute({
        lower: String(lower),
        upper: String(upper),
        term: String(term),
      });
      expect(result.isValid).toBe(true);
      expect(result.sampleValues).toEqual(values);
      expect(
        verifyClosedForm(
          result.simplifiedLatex,
          String(term),
          String(lower),
          String(upper)
        )
      ).toBe(true);
    }
  );
  it("keeps rational samples exact rather than rounding to six decimals", async () => {
    const result = await caller().compute({
      lower: "1",
      upper: "n",
      term: "1/(r*(r+2))",
    });
    expect(result.sampleExactLatex?.slice(0, 3)).toEqual([
      "\\frac{1}{3}",
      "\\frac{11}{24}",
      "\\frac{21}{40}",
    ]);
    expect(result.isValid).toBe(true);
  });
  it("validates constant-bound formulas", async () => {
    const result = await caller().compute({
      lower: "2",
      upper: "4",
      term: "r^2",
    });
    expect(result.simplifiedLatex).toBe("29");
    expect(result.sampleValues).toEqual(Array(8).fill(29));
  });
  it.each([
    ["bad", "n", "r", "invalid_input"],
    ["1.5", "n", "r", "invalid_input"],
    ["0", "n", "1/r", "non_finite_term"],
    ["5", "1", "r", "invalid_range"],
    ["1", "n", "r; r=3", "invalid_input"],
    ["1", "n", "sqrt(2)", "unsupported_exact_result"],
  ])(
    "does not invent bounds or results for invalid inputs",
    async (lower, upper, term, error) => {
      const result = await caller().compute({ lower, upper, term });
      expect(result.isValid).toBe(false);
      expect(result.simplifiedLatex).toBe("");
      expect(result.errorMsg).toBe(error);
      expect(invokeLLM).not.toHaveBeenCalled();
    }
  );
  it("continues to compute common families even if the AI service is unavailable", async () => {
    vi.mocked(invokeLLM).mockRejectedValue(new Error("unavailable"));
    const result = await caller().compute({
      lower: "1",
      upper: "n",
      term: "r^2",
    });
    expect(result.isValid).toBe(true);
    expect(invokeLLM).not.toHaveBeenCalled();
  });
  it("returns a clear failure if an unsupported family needs an unavailable AI route", async () => {
    vi.mocked(invokeLLM).mockRejectedValue(new Error("unavailable"));
    const result = await caller().compute({
      lower: "1",
      upper: "n",
      term: "r^7",
    });
    expect(result.isValid).toBe(false);
    expect(result.errorMsg).toBe("computation_failed");
    expect(result.sampleExactLatex?.[0]).toBe("1");
  });
  it("rejects both the wrong original AI formula and wrong retry", async () => {
    vi.mocked(invokeLLM)
      .mockResolvedValueOnce(candidate("n"))
      .mockResolvedValueOnce(candidate("n^2"));
    const result = await caller().compute({
      lower: "1",
      upper: "n",
      term: "r^7",
    });
    expect(result.isValid).toBe(false);
    expect(result.errorMsg).toBe("formula_verification_failed");
    expect(result.simplifiedLatex).toBe("");
    expect(invokeLLM).toHaveBeenCalledTimes(2);
  });
  it("does not treat samples as a proof for an AI candidate", async () => {
    const roots = [1, 2, 3, 4, 5, 7, 10, 13].map(n => `(n-${n})`).join("*");
    vi.mocked(invokeLLM).mockResolvedValue(candidate(`n+${roots}`));
    const result = await caller().compute({
      lower: "n",
      upper: "n",
      term: "r",
    });
    // Local algebraic path bypasses candidates entirely for supported families.
    expect(result.isValid).toBe(true);
    expect(result.simplifiedLatex).toBe("n");
    expect(invokeLLM).not.toHaveBeenCalled();
  });
});

describe("final walkthrough regressions", () => {
  it("derives, proves and reuses the original partial-fraction example without AI", async () => {
    const term = "1/((2*r-1)*(2*r+1))";
    const result = await caller().compute({ lower: "1", upper: "n", term });
    expect(result.isValid).toBe(true);
    expect(result.simplifiedLatex).toBe("\\frac{n}{2n+1}");
    const proof = await caller().induction({
      lower: "1",
      upper: "n",
      term,
      closedForm: result.simplifiedLatex,
      lang: "zh",
    });
    expect(proof.baseCaseVerified).toBe(true);
    expect(proof.errorMsg).toBeUndefined();
    const numeric = await caller().evaluate({
      lower: 1,
      upper: 10,
      term,
      part1Term: term,
      part1Lower: "1",
      part1Upper: "n",
      simplifiedLatex: result.simplifiedLatex,
    });
    expect(numeric.supported).toBe(true);
    expect(numeric.exactLatex).toBe("\\frac{10}{21}");
    expect(invokeLLM).not.toHaveBeenCalled();
  });
  it("shows substituted factors and numerator expansion before the exact answer", async () => {
    const numeric = await caller().evaluate({
      lower: 6,
      upper: 10,
      term: "r^2",
      part1Lower: "n+1",
      part1Upper: "2n",
      simplifiedLatex: "\\frac{n(2n+1)(7n+1)}{6}",
    });
    const working = numeric.stepsLatex.join(" ");
    expect(working).toContain("5\\cdot 11\\cdot 36");
    expect(working).toContain("1980");
    expect(numeric.exactLatex).toBe("330");
  });
});

describe("Part 2 exact HKDSE induction", () => {
  it("produces a single direct LHS chain for squares", async () => {
    const proof = await caller().induction({
      lower: "1",
      upper: "n",
      term: "r^2",
      closedForm: "\\frac{n(n+1)(2n+1)}{6}",
      lang: "en",
    });
    expect(proof.errorMsg).toBeUndefined();
    expect(proof.baseCaseVerified).toBe(true);
    expect(proof.inductiveStepWorkingLines).toHaveLength(1);
    const block = proof.inductiveStepWorkingLines[0];
    expect(block).toContain("\\begin{aligned}");
    expect(block).toContain("&=");
    expect(block).not.toMatch(/R\.H\.S\.\s*(?:of|=)/);
    expect(invokeLLM).not.toHaveBeenCalled();
  });
  it("correctly updates both moving interval boundaries", async () => {
    const proof = await caller().induction({
      lower: "n+1",
      upper: "2n",
      term: "r^2",
      closedForm: "\\frac{n(2n+1)(7n+1)}{6}",
      lang: "zh",
    });
    expect(proof.baseCaseVerified).toBe(true);
    expect(proof.errorMsg).toBeUndefined();
    expect(proof.inductiveStepWorkingLines[0]).toContain("2k+1");
    expect(proof.inductiveStepWorkingLines[0]).toContain("2k+2");
  });
  it("uses the first valid nonempty base for an offset prefix", async () => {
    const proof = await caller().induction({
      lower: "2",
      upper: "n",
      term: "r",
      closedForm: "\\frac{n(n+1)}{2}-1",
    });
    expect(proof.baseCaseN).toBe(2);
    expect(proof.baseCaseVerified).toBe(true);
  });
  it("refuses false or sample-collision proofs", async () => {
    const roots = [1, 2, 3, 4, 5, 7, 10, 13].map(n => `(n-${n})`).join("*");
    const proof = await caller().induction({
      lower: "1",
      upper: "n",
      term: "r",
      closedForm: `n(n+1)/2+${roots}`,
    });
    expect(proof.baseCaseVerified).toBe(false);
    expect(proof.errorMsg).toBe("proof_verification_failed");
    expect(proof.inductiveStepWorkingLines).toEqual([]);
  });
});

describe("Part 3 uses only verified Part 1 formula blocks", () => {
  it.each([
    [1, 10, "r", "1", "n", "\\frac{n(n+1)}{2}", "55", "direct_substitution"],
    [2, 10, "r", "1", "n", "\\frac{n(n+1)}{2}", "54", "split_sum"],
    [5, 10, "r", "2", "n", "\\frac{n(n+1)}{2}-1", "45", "split_sum"],
    [
      6,
      10,
      "r^2",
      "n+1",
      "2n",
      "\\frac{n(2n+1)(7n+1)}{6}",
      "330",
      "direct_substitution",
    ],
    [2, 4, "2^r", "0", "n-1", "2^n-1", "28", "split_sum"],
  ])(
    "selects a correct reusable interval identity",
    async (
      lower,
      upper,
      term,
      part1Lower,
      part1Upper,
      formula,
      exact,
      method
    ) => {
      const result = await caller().evaluate({
        lower: Number(lower),
        upper: Number(upper),
        term: String(term),
        part1Lower: String(part1Lower),
        part1Upper: String(part1Upper),
        simplifiedLatex: String(formula),
      });
      expect(result.supported).toBe(true);
      expect(result.exactLatex).toBe(exact);
      expect(result.usedClosedForm).toBe(true);
      expect(result.method).toBe(method);
      expect(result.stepsLatex.join(" ")).toContain(String(formula));
      expect(result.decomposition?.length).toBeGreaterThan(0);
      expect(invokeLLM).not.toHaveBeenCalled();
    }
  );
  it("computes rational formula substitutions and totals exactly", async () => {
    const result = await caller().evaluate({
      lower: 2,
      upper: 4,
      term: "1/(r*(r+1))",
      simplifiedLatex: "\\frac{n}{n+1}",
      part1Lower: "1",
      part1Upper: "n",
    });
    expect(result.exactLatex).toBe("\\frac{3}{10}");
    expect(result.decimalValue).toBe(0.3);
    expect(result.stepsLatex.join(" ")).toContain("\\frac{4}{5}");
  });
  it("does not hallucinate a decomposition for an unsupported moving range", async () => {
    const result = await caller().evaluate({
      lower: 1,
      upper: 1,
      term: "r",
      simplifiedLatex: "\\frac{n(3n+1)}{2}",
      part1Lower: "n+1",
      part1Upper: "2n",
    });
    expect(result.supported).toBe(false);
    expect(result.errorMsg).toBe("unsupported_range");
    expect(result.decimalValue).toBeNull();
    expect(result.exactLatex).toBe("");
    expect(result.stepsLatex).toEqual([]);
  });
  it("rejects reusing a formula for a different term", async () => {
    const result = await caller().evaluate({
      lower: 1,
      upper: 4,
      term: "r^2",
      part1Term: "r",
      simplifiedLatex: "\\frac{n(n+1)}{2}",
    });
    expect(result.errorMsg).toBe("formula_mismatch");
  });
  it("rejects wrong formulas instead of mixing the right number with wrong working", async () => {
    const result = await caller().evaluate({
      lower: 1,
      upper: 10,
      term: "r^2",
      simplifiedLatex: "n(n+1)/2",
    });
    expect(result.errorMsg).toBe("formula_verification_failed");
    expect(result.usedClosedForm).toBe(false);
    expect(result.decimalValue).toBeNull();
  });
  it("checks the selected n even if an impostor passed the Part 1 sample set", async () => {
    const roots = [1, 2, 3, 4, 5, 7, 10, 13].map(n => `(n-${n})`).join("*");
    const result = await caller().evaluate({
      lower: 1,
      upper: 6,
      term: "r",
      simplifiedLatex: `n(n+1)/2+${roots}`,
    });
    expect(result.supported).toBe(false);
    expect(result.exactLatex).toBe("");
    expect(result.decimalValue).toBeNull();
  });
  it("does not call AI for independent direct evaluation", async () => {
    const result = await caller().evaluate({ lower: 0, upper: 4, term: "2^r" });
    expect(result.exactLatex).toBe("31");
    expect(result.usedClosedForm).toBe(false);
    expect(result.method).toBe("direct_summation");
    expect(invokeLLM).not.toHaveBeenCalled();
  });
  it.each([
    [0, 4, "1/r", "non_finite_term"],
    [5, 2, "r", "invalid_range"],
    [1, 10001, "r", "resource_limit"],
    [1, 4, "n*r", "term_depends_on_n"],
  ])(
    "rejects invalid numeric ranges and undefined terms",
    async (lower, upper, term, errorMsg) => {
      const result = await caller().evaluate({
        lower: Number(lower),
        upper: Number(upper),
        term: String(term),
      });
      expect(result.supported).toBe(false);
      expect(result.errorMsg).toBe(errorMsg);
      expect(result.decimalValue).toBeNull();
    }
  );
});
