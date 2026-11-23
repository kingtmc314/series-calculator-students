import { describe, expect, it, vi } from "vitest";
import katex from "katex";
import { buildInductionProof, type InductionProofInput } from "./seriesProof";
import { compileExpression, directSum, latexToExpression } from "./seriesMath";

vi.mock("./_core/llm", () => ({
  invokeLLM: vi.fn(() => {
    throw new Error("No LLM is permitted");
  }),
}));

const standard = {
  lower: "1",
  upper: "n",
  term: "r",
  closedForm: "\\frac{n(n+1)}{2}",
  lang: "en",
};
function proof(input: Partial<InductionProofInput> = {}) {
  const result = buildInductionProof({ ...standard, ...input });
  expect(result).not.toBeNull();
  if (!result) throw new Error("Expected a deterministic proof");
  expect(result.baseCaseVerified).toBe(true);
  expect(result.inductiveStepWorkingLines).toHaveLength(1);
  const chain = result.inductiveStepWorkingLines[0];
  expect(chain).toMatch(/^\\begin\{aligned\}/);
  expect(chain).toContain("P(k+1) &= ");
  expect(chain).not.toContain("R.H.S.");
  expect(chain.endsWith(`${result.inductiveStepRHSLatex}\\end{aligned}`)).toBe(
    true
  );
  expect(chain.split("&=").length).toBeGreaterThanOrEqual(6);
  for (const field of [
    result.propositionLatex,
    result.baseCaseLHSLatex,
    result.baseCaseRHSLatex,
    result.hypothesisLatex,
    result.inductiveStepGoalLatex,
    chain,
    result.conclusionLatex,
  ]) {
    expect(() =>
      katex.renderToString(field, { throwOnError: true })
    ).not.toThrow();
    expect(field).not.toMatch(/\d+\.\d/);
    expect(field).not.toContain("\\mathrm");
  }
  // Check every displayed post-hypothesis algebra line by exact rational
  // arithmetic, independently of the builder's symbolic identity certificate.
  const algebra = chain
    .split("&=")
    .slice(3)
    .map(s =>
      s
        .replace(/\s*\\\\\s*$/, "")
        .replace(/\\end\{aligned\}$/, "")
        .trim()
    );
  for (const k of [
    result.baseCaseN,
    result.baseCaseN + 2,
    result.baseCaseN + 7,
  ]) {
    const values = algebra.map(line =>
      compileExpression(
        latexToExpression(line.replace(/k/g, "n")),
        "formula"
      ).evaluateExact({ n: k })
    );
    for (const value of values) expect(value.equals(values[0])).toBe(true);
  }
  return result;
}

describe("deterministic HKDSE M2 induction proof", () => {
  it.each([
    ["r", "\\frac{n(n+1)}{2}"],
    ["r^2", "\\frac{n(n+1)(2n+1)}{6}"],
    ["r^3", "\\frac{n^2(n+1)^2}{4}"],
    ["r*(r+1)", "\\frac{n(n+1)(n+2)}{3}"],
    ["(1/3)*r^2+(1/2)*r", "\\frac{n(n+1)(4n+11)}{36}"],
  ])(
    "proves %s with exact common-denominator and numerator steps",
    (term, closedForm) => {
      const p = proof({ term, closedForm });
      expect(p.baseCaseN).toBe(1);
      expect(p.hypothesisLatex).toContain("P(k)");
      expect(p.inductiveStepWorkingLines[0]).toContain("\\frac{");
    }
  );

  it("proves a rational geometric series from 0 to n-1", () => {
    const p = proof({
      lower: "0",
      upper: "n-1",
      term: "2^r",
      closedForm: "2^n-1",
    });
    expect(p.baseCaseLHSLatex).toContain("=1");
    expect(p.inductiveStepWorkingLines[0]).toContain("^{k}");
  });
  it("proves geometric series with a fully simplified rational base", () => {
    proof({
      lower: "0",
      upper: "n-1",
      term: "(1/2)^r",
      closedForm: "2*(1-(1/2)^n)",
    });
  });
  it("proves geometric affine moving bounds", () => {
    proof({
      lower: "n+1",
      upper: "2n",
      term: "3^r",
      closedForm: "(3^(2n+1)-3^(n+1))/2",
    });
  });
  it("proves telescoping 1/(r(r+1)) with denominator cancellation", () => {
    const p = proof({ term: "1/(r*(r+1))", closedForm: "\\frac{n}{n+1}" });
    expect(p.baseCaseRHSLatex).toContain("\\frac{1}{2}");
    expect(p.inductiveStepWorkingLines[0]).toContain("k+2");
  });
  it("proves shifted telescoping 1/(r(r+2))", () => {
    proof({ term: "1/(r*(r+2))", closedForm: "\\frac{n(3n+5)}{4(n+1)(n+2)}" });
  });
  it.each([
    ["r", "n(3n+1)/2"],
    ["r^2", "n(2n+1)(7n+1)/6"],
    ["r^3", "n^2(3n+1)(5n+3)/4"],
  ])(
    "updates both moving boundaries for %s from n+1 to 2n",
    (term, closedForm) => {
      const p = proof({ lower: "n+1", upper: "2n", term, closedForm });
      const split = p.inductiveStepWorkingLines[0].split("&=")[2];
      expect(split).toContain("2k+1");
      expect(split).toContain("2k+2");
      expect(split).toContain("- ");
      expect(split).toContain("k+1");
    }
  );
  it("handles negative bound shifts exactly", () => {
    proof({
      lower: "n-2",
      upper: "3n-1",
      term: "r",
      closedForm: "(2n+2)(4n-3)/2",
    });
  });
  it("handles a fixed negative lower bound", () => {
    proof({ lower: "-2", upper: "n-1", term: "r", closedForm: "n(n-1)/2-3" });
  });
  it("enumerates three new upper terms and two removed lower terms", () => {
    const p = proof({
      lower: "2n-1",
      upper: "3n+1",
      term: "r",
      closedForm: "5n(n+3)/2",
    });
    const split = p.inductiveStepWorkingLines[0].split("&=")[2];
    for (const at of ["3k+2", "3k+3", "3k+4", "2k-1", "2k"])
      expect(split).toContain(at);
    expect(split.match(/ - /g)).toHaveLength(2);
  });
  it("accepts a globally safe rational term with an exact telescoping recurrence", () => {
    proof({ term: "1/(r+1)-1/(r+2)", closedForm: "1/2-1/(n+2)" });
  });
  it("starts at n=2 for the nonempty domain of 2..n", () => {
    const p = proof({ lower: "2", closedForm: "n(n+1)/2-1" });
    expect(p.baseCaseN).toBe(2);
    expect(p.baseCaseLHSLatex).toContain("n=2");
    expect(p.hypothesisLatex).toContain("k\\ge 2");
    expect(p.conclusionLatex).toContain("n\\ge 2");
  });
  it("starts at n=3 for 1..n-2", () => {
    const p = proof({ upper: "n-2", closedForm: "(n-2)(n-1)/2" });
    expect(p.baseCaseN).toBe(3);
  });
  it("uses an actual exact rational base case", () => {
    const p = proof({
      lower: "2",
      term: "1/(r*(r+1))",
      closedForm: "1/2-1/(n+1)",
    });
    expect(p.baseCaseN).toBe(2);
    expect(p.baseCaseLHSLatex).toContain("\\frac{1}{6}");
    expect(p.baseCaseRHSLatex).toContain("\\frac{1}{6}");
    expect(directSum("1/(r*(r+1))", 2, 2).exactLatex).toBe("\\frac{1}{6}");
  });
  it("localizes explanatory statements without changing identities", () => {
    const p = proof({ lang: "zh" });
    expect(p.hypothesisLatex).toContain("假設");
    expect(p.conclusionLatex).toContain("數學歸納法");
  });

  it.each([
    { closedForm: "n^2" },
    { term: "r^2", closedForm: "n(n+1)/2" },
    { closedForm: "n(n+1)/2+0.00000000000000001" },
    // Passes all sample points but is not an exact recurrence identity.
    {
      closedForm:
        "n(n+1)/2+n*(n-1)*(n-2)*(n-3)*(n-4)*(n-5)*(n-7)*(n-10)*(n-13)",
    },
    { lower: "n^2", upper: "n^2+1", closedForm: "2n^2+1" },
    { lower: "-n", upper: "n", closedForm: "0" },
    { lower: "2n", upper: "n+10", closedForm: "0" },
    { lower: "n/2", closedForm: "n" },
    { term: "r+n", closedForm: "n(n+1)/2+n^2" },
    { term: "sin(r)", closedForm: "n" },
    { term: "(-2)^r", closedForm: "((-2)^(n+1)+2)/(-3)" },
    { closedForm: "\\unknown{n}" },
    // Removable singularity still invalid at n=6 (outside sample set).
    { closedForm: "n(n+1)/2*(n-6)/(n-6)" },
    { lower: "0", term: "1/(r*(r+1))", closedForm: "n/(n+1)" },
    { upper: "n", term: "r", closedForm: "n(n+1)/2+1/(n-6)" },
    { term: "r*(r-6)/(r-6)", closedForm: "n(n+1)/2" },
    { lower: "n", upper: "7n", closedForm: "24n^2+4n" },
  ])("fails closed for false, unsafe, or unsupported input: %j", input => {
    expect(buildInductionProof({ ...standard, ...input })).toBeNull();
  });
});
