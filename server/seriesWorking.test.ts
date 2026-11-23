import { describe, expect, it } from "vitest";
import { substitutionStages } from "./seriesWorking";
import { evalLatexExact } from "./seriesMath";

describe("exact formula substitution working", () => {
  it("expands factors and then numerator without duplicating the final answer", () => {
    expect(substitutionStages("\\frac{n(2n+1)(7n+1)}{6}", 5)).toEqual([
      "\\frac{5\\cdot 11\\cdot 36}{6}",
      "\\frac{1980}{6}",
    ]);
  });
  it.each([
    ["\\frac{n(n+1)(2n+1)}{6}", 10],
    ["\\frac{n(3n+5)}{4(n+1)(n+2)}", 7],
    ["\\frac{n}{n+1}", 4],
    ["2^n-1", 8],
    ["\\frac{n(n+1)}{2}-1", 6],
    ["\\frac{-n(n+1)}{2}", 3],
    ["\\frac{(1/2)^n-1}{(1/2)-1}", 4],
    ["\\sqrt{n^2}", 4],
  ])("preserves exact arithmetic at every displayed stage", (formula, n) => {
    const expected = evalLatexExact(String(formula), Number(n)).exactLatex;
    for (const stage of substitutionStages(String(formula), Number(n)))
      expect(evalLatexExact(stage, 0).exactLatex).toBe(expected);
  });
  it("fails closed on undefined or unsupported arithmetic", () => {
    expect(() => substitutionStages("1/(n-1)", 1)).toThrow();
    expect(() => substitutionStages("\\sqrt{n}", 2)).toThrow();
    expect(() => substitutionStages("n", 1.5)).toThrow();
  });
});
