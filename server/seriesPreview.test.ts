import { describe, expect, it } from "vitest";
import katex from "katex";
import { termToLatexPreview } from "../client/src/lib/seriesTypes";
import { compileExpression, latexToExpression } from "./seriesMath";

// These round trips exercise the actual frontend formatter, not a lookalike.
describe("frontend previews preserve mathematical meaning", () => {
  it("keeps both partial-fraction factors inside the denominator", () => {
    expect(termToLatexPreview("1/((2*r-1)*(2*r+1))")).toBe(
      "\\frac{1}{\\left(\\left(\\left(2\\cdot r\\right)-1\\right)\\cdot \\left(\\left(2\\cdot r\\right)+1\\right)\\right)}"
    );
  });
  it.each([
    "r",
    "r^2",
    "r^3",
    "r*(r+1)",
    "1/(r*(r+1))",
    "1/(r*(r+2))",
    "1/((2*r-1)*(2*r+1))",
    "2^r",
    "(r+1)/(r+2)",
    "-r^2",
    "(-r)^2",
    "2^(r+1)",
    "1/(r+1/(r+2))",
    "(r+1)/(r-1)",
    "2n+1",
    "n+1",
  ])("renders %s with an exact-value-preserving parse tree", expression => {
    const latex = termToLatexPreview(expression);
    expect(() =>
      katex.renderToString(latex, { throwOnError: true })
    ).not.toThrow();
    // Formula parsing restricts variables to n; substitute r by n in both sides.
    const roundTrip = compileExpression(
      latexToExpression(latex.replace(/\br\b/g, "n")),
      "formula"
    );
    const original = compileExpression(expression);
    for (const n of [2, 5, 9]) {
      expect(
        roundTrip
          .evaluateExact({ n })
          .equals(original.evaluateExact({ r: n, n }))
      ).toBe(true);
    }
  });
  it.each([
    "1/(r*(r+",
    "r; r=4",
    "\\href{evil}{r}",
    "unknown(r)",
    "r".repeat(2001),
  ])(
    "does not invent a preview for incomplete or unsupported input %s",
    expression => {
      expect(termToLatexPreview(expression)).toBe("\\text{…}");
    }
  );
  it("keeps an empty input empty", () => {
    expect(termToLatexPreview("")).toBe("");
  });
});
