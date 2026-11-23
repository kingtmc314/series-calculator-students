import { describe, expect, it } from "vitest";
import {
  MathInputError, MATH_LIMITS, SAMPLE_NS, Rational,
  compileExpression, validateExpression, safeEvaluate, dependsOnN,
  directSum, samples, latexToExpression, expressionToLatex, evalLatex,
  evalLatexExact, sumLatexValues, verifyClosedForm, deterministicClosedForm,
  decomposeRange, verifyRangeCoverage,
} from "./seriesMath";

function throwsCode(fn: () => unknown, code: string): void {
  try { fn(); throw new Error("Expected MathInputError"); }
  catch (e) { expect(e).toBeInstanceOf(MathInputError); expect((e as MathInputError).code).toBe(code); }
}
function requireFormula(term: string, lower = "1", upper = "n") {
  const formula = deterministicClosedForm(term, lower, upper);
  expect(formula).not.toBeNull();
  expect(verifyClosedForm(formula!.simplifiedLatex, term, lower, upper)).toBe(true);
  return formula!;
}

describe("safe expression AST and exact rationals", () => {
  it("accepts arithmetic, implicit multiplication, unary signs, and right-associated powers", () => {
    expect(safeEvaluate("2r+(n+1)(r-1)", { r: 3, n: 2 }).decimal).toBe(12);
    expect(safeEvaluate("-r^2", { r: 3 }).decimal).toBe(-9);
    expect(safeEvaluate("2^3^2").decimal).toBe(512);
    expect(safeEvaluate("2^-3").exactLatex).toBe("\\frac{1}{8}");
    expect(safeEvaluate("2r^2", { r: 3 }).decimal).toBe(18);
  });
  it.each(["r=2", "r;2", "r[0]", "r.foo", "[1,2]", "{r:1}", "r!", "r%2", "r?1:2"])("rejects unsafe syntax %s", input => {
    expect(() => compileExpression(input)).toThrow(MathInputError);
  });
  it.each(["sin(r)", "abs(r)", "random()", "Infinity", "NaN", "constructor", "__proto__", "x", "rn"])("rejects unknown symbol/function %s", input => {
    throwsCode(() => compileExpression(input), "UNKNOWN_SYMBOL");
  });
  it("bounds permit only n and detects term dependence structurally", () => {
    throwsCode(() => compileExpression("r+1", "bound"), "UNKNOWN_SYMBOL");
    expect(dependsOnN("r+n")).toBe(true);
    expect(dependsOnN("sqrt(r)")).toBe(false);
    expect(validateExpression("n+1", "bound").symbols).toEqual(["n"]);
    throwsCode(() => safeEvaluate("n+1"), "MISSING_SYMBOL");
  });
  it("retains exact decimal literals and fractions", () => {
    expect(safeEvaluate("0.1+0.2")).toEqual({ decimal: 0.3, exactLatex: "\\frac{3}{10}" });
    expect(safeEvaluate("1/3+1/6").exactLatex).toBe("\\frac{1}{2}");
    expect(safeEvaluate("1.25e-2").exactLatex).toBe("\\frac{1}{80}");
    expect(directSum("1/r", 1, 3).exactLatex).toBe("\\frac{11}{6}");
    expect(new Rational(BigInt(-2), BigInt(-4)).toLatex()).toBe("\\frac{1}{2}");
  });
  it("validates n, exact powers, square roots, and integer scopes", () => {
    expect(safeEvaluate("sqrt(9/16)").exactLatex).toBe("\\frac{3}{4}");
    throwsCode(() => safeEvaluate("sqrt(2)"), "IRRATIONAL_RESULT");
    throwsCode(() => safeEvaluate("sqrt(-1)"), "DOMAIN_ERROR");
    throwsCode(() => safeEvaluate("2^(1/2)"), "DOMAIN_ERROR");
    throwsCode(() => safeEvaluate("n", { n: -1 }), "DOMAIN_ERROR");
    throwsCode(() => safeEvaluate("r", { r: 1.4 }), "NON_INTEGER");
    throwsCode(() => safeEvaluate("n", { n: Infinity }), "NON_FINITE");
    throwsCode(() => safeEvaluate("0^0"), "DOMAIN_ERROR");
  });
  it("enforces source, nesting, exponent, size, and finite display limits", () => {
    throwsCode(() => compileExpression("1".repeat(MATH_LIMITS.expressionLength + 1)), "RESOURCE_LIMIT");
    throwsCode(() => compileExpression("(".repeat(100) + "1" + ")".repeat(100)), "RESOURCE_LIMIT");
    throwsCode(() => safeEvaluate("2^2001"), "RESOURCE_LIMIT");
    throwsCode(() => safeEvaluate("999^1000"), "RESOURCE_LIMIT");
    throwsCode(() => safeEvaluate("10^309"), "NON_FINITE");
    throwsCode(() => safeEvaluate("10^-1000"), "NON_FINITE");
    // Numerator/denominator may individually exceed Number range while ratio is finite.
    expect(safeEvaluate("(10^400+1)/(10^400+2)").decimal).toBe(1);
  });
});

describe("direct sums and domain-aware samples", () => {
  it("never rounds or substitutes invalid bounds", () => {
    throwsCode(() => directSum("r", 1.2, 4), "NON_INTEGER");
    throwsCode(() => samples("r", "garbage", "n"), "UNKNOWN_SYMBOL");
    throwsCode(() => samples("r", "1", "n/2"), "NON_INTEGER");
    throwsCode(() => samples("r", "1", "sqrt(n)"), "IRRATIONAL_RESULT");
    throwsCode(() => directSum("r", 1, Infinity), "NON_FINITE");
  });
  it("rejects undefined/nonfinite terms, including reciprocal at r=0", () => {
    throwsCode(() => directSum("1/r", 0, 3), "DOMAIN_ERROR");
    throwsCode(() => samples("1/r", "0", "n"), "DOMAIN_ERROR");
    throwsCode(() => directSum("r+n", 1, 3), "MISSING_SYMBOL");
    expect(directSum("r+n", 1, 3, 2).decimal).toBe(12);
  });
  it("supports exactly one adjacent-empty interval and skips only inverted sample intervals", () => {
    expect(directSum("1/r", 0, -1)).toEqual({ decimal: 0, exactLatex: "0" });
    throwsCode(() => directSum("r", 3, 1), "INVALID_INTERVAL");
    const s = samples("r", "3", "n");
    expect(s.ns).toEqual([2, 3, 4, 5, 7, 10, 13]);
    expect(s.values[0]).toBe(0);
    expect(s.values[1]).toBe(3);
    throwsCode(() => samples("r", "20", "n"), "EMPTY_DOMAIN");
  });
  it("returns exact fractions aligned with all deterministic n values", () => {
    const s = samples("1/(r*(r+1))", "1", "n");
    expect(s.ns).toEqual(SAMPLE_NS);
    expect(s.exactLatex).toEqual(["\\frac{1}{2}", "\\frac{2}{3}", "\\frac{3}{4}", "\\frac{4}{5}", "\\frac{5}{6}", "\\frac{7}{8}", "\\frac{10}{11}", "\\frac{13}{14}"]);
  });
  it("limits loops and absolute bounds", () => {
    throwsCode(() => directSum("r", 0, MATH_LIMITS.sumTerms), "RESOURCE_LIMIT");
    throwsCode(() => directSum("r", MATH_LIMITS.absoluteBound + 1, MATH_LIMITS.absoluteBound + 1), "RESOURCE_LIMIT");
  });
});

describe("strict LaTeX evaluation", () => {
  it("handles nested fractions, dfrac, whitespace, and explicit grouping", () => {
    expect(evalLatex("\\dfrac {1+\\frac{1}{2}} {\\frac{3}{4}}", 1)).toBe(2);
    expect(evalLatex("\\frac{n(n+1)}{2}", 5)).toBe(15);
    expect(evalLatex("\\left[n+1\\right]\\cdot 2", 4)).toBe(10);
    expect(evalLatex("2\\,n", 4)).toBe(8);
  });
  it("preserves grouped exponents, negative exponents, and fraction bases", () => {
    expect(evalLatex("n^{2n+1}", 2)).toBe(32);
    expect(evalLatex("2^{-n}", 3)).toBe(0.125);
    expect(evalLatex("\\left(\\frac{-1}{2}\\right)^{n+1}", 2)).toBe(-0.125);
    expect(evalLatex("n^2+n", 2)).toBe(6);
    expect(evalLatex("n^{2+n}", 2)).toBe(16);
  });
  it("supports roots numerically but never calls an irrational decimal exact", () => {
    expect(evalLatex("\\sqrt{2}", 1)).toBeCloseTo(Math.sqrt(2), 14);
    expect(evalLatex("\\sqrt{\\frac{9}{16}}", 1)).toBe(0.75);
    expect(evalLatex("\\sqrt{2}\\cdot\\sqrt{2}", 1)).toBeCloseTo(2, 14);
    throwsCode(() => evalLatexExact("\\sqrt{2}", 1), "IRRATIONAL_RESULT");
    throwsCode(() => evalLatex("\\sqrt{-1}", 1), "DOMAIN_ERROR");
    throwsCode(() => evalLatex("\\sqrt[3]{8}", 1), "INVALID_EXPRESSION");
  });
  it.each(["\\sin{n}", "\\unknown{n}", "\\text{n}", "\\operatorname{sqrt}{n}", "\\infty"])("rejects unknown command %s instead of removing it", input => {
    throwsCode(() => evalLatex(input, 1), "UNKNOWN_COMMAND");
  });
  it.each(["\\frac{1}", "\\frac1{2}", "n^{2n+1", "n^{2}}", "\\left.n\\right.", "n=1", "\\frac{}{2}"])("fails closed on malformed LaTeX %s", input => {
    expect(() => evalLatex(input, 1)).toThrow(MathInputError);
  });
  it("cannot return nonfinite values or accept negative/fractional n", () => {
    throwsCode(() => evalLatex("\\frac{1}{n-1}", 1), "DOMAIN_ERROR");
    throwsCode(() => evalLatex("10^{309}", 1), "NON_FINITE");
    throwsCode(() => evalLatex("n", -1), "DOMAIN_ERROR");
    throwsCode(() => evalLatex("n", 1.5), "NON_INTEGER");
  });
  it("provides strict conversion and exact value combination for integrations", () => {
    expect(safeEvaluate(latexToExpression("n^{2n+1}"), { n: 2 }).decimal).toBe(32);
    const expr = "(n+1)/(2*n-1)+2^(-n)";
    expect(evalLatex(expressionToLatex(expr), 3)).toBe(safeEvaluate(expr, { n: 3 }).decimal);
    expect(evalLatexExact("\\frac{n}{n+1}", 2).exactLatex).toBe("\\frac{2}{3}");
    expect(sumLatexValues(["\\frac{2}{3}", "\\frac{1}{2}"], [1, -1])).toEqual({ decimal: 1 / 6, exactLatex: "\\frac{1}{6}" });
    throwsCode(() => sumLatexValues(["n"], [1]), "MISSING_SYMBOL");
    throwsCode(() => sumLatexValues(["1"], []), "INVALID_EXPRESSION");
  });
});

describe("fail-closed deterministic verification", () => {
  it("checks constant bounds as well as lower/upper depending on n", () => {
    expect(verifyClosedForm("6", "r", "1", "3")).toBe(true);
    expect(verifyClosedForm("100", "r", "1", "3")).toBe(false);
    expect(verifyClosedForm("\\frac{n(3n+1)}{2}", "r", "n+1", "2n")).toBe(true);
    expect(verifyClosedForm("\\frac{n(n+1)}{2}", "r", "n+1", "2n")).toBe(false);
    expect(verifyClosedForm("n+1", "r", "n", "n+1")).toBe(false);
    expect(verifyClosedForm("2n+1", "r", "n", "n+1")).toBe(true);
  });
  it("checks nonconsecutive ns and does not ignore NaN/domain/unknown inputs", () => {
    expect(verifyClosedForm("\\frac{n(n+1)}{2}+(n-1)(n-2)(n-3)(n-4)(n-5)", "r", "1", "n")).toBe(false);
    for (const formula of ["NaN", "\\frac{0}{0}", "\\sqrt{-1}", "10^{309}", "\\unknown{n}"])
      expect(verifyClosedForm(formula, "r", "1", "n")).toBe(false);
    expect(verifyClosedForm("0", "1/r", "0", "n")).toBe(false);
    expect(verifyClosedForm("0", "r", "n/2", "n")).toBe(false);
    expect(verifyClosedForm("0", "r", "20", "n")).toBe(false);
  });
  it("rejects small exact mismatches even if they fit a floating tolerance", () => {
    expect(verifyClosedForm("\\frac{n(n+1)}{2}+10^{-20}", "r", "1", "n")).toBe(false);
  });
});

describe("algebraically generated closed forms without fitted sampling", () => {
  it.each(["r", "r^2", "r^3", "r^4", "r^5", "r^6", "(r+1)^6", "r*(r+1)", "(3*r^4-2*r+1)/7", "1/3"])("generates exact polynomial form for %s", term => {
    const formula = requireFormula(term);
    const actual = evalLatexExact(formula.simplifiedLatex, 17);
    expect(actual.exactLatex).toBe(directSum(term, 1, 17).exactLatex);
    expect(formula.closedFormLatex).toBe(formula.simplifiedLatex);
    expect(formula.derivationSteps.length).toBeGreaterThanOrEqual(2);
  });
  it("combines integer-affine bounds into an exact factored polynomial", () => {
    expect(requireFormula("r", "n+1", "2n").simplifiedLatex).toBe("\\frac{n(3n+1)}{2}");
    expect(requireFormula("r^2", "n+1", "2n").simplifiedLatex).toBe("\\frac{n(2n+1)(7n+1)}{6}");
    const formula = requireFormula("r^6-2*r+1/7", "2n-3", "3n+1");
    expect(evalLatexExact(formula.simplifiedLatex, 17).exactLatex).toBe(directSum("r^6-2*r+1/7", 31, 52).exactLatex);
    expect(requireFormula("r", "2", "n").simplifiedLatex).toBe("\\frac{(n-1)(n+2)}{2}");
    expect(requireFormula("r", "-3", "-1").simplifiedLatex).toBe("-6");
  });
  it.each(["2^r", "(1/2)^r", "(-2)^r", "(-1/2)^r", "1^r"])("generates rational geometric form for %s with shifted bounds", term => {
    const formula = requireFormula(term, "0", "n-1");
    expect(formula.seriesType).toBe("geometric");
    expect(evalLatexExact(formula.simplifiedLatex, 17).exactLatex).toBe(directSum(term, 0, 16).exactLatex);
    const symbolic = requireFormula(term, "n+1", "2n");
    expect(evalLatexExact(symbolic.simplifiedLatex, 6).exactLatex).toBe(directSum(term, 7, 12).exactLatex);
  });
  it("handles unit/zero bases only on their legitimate domains", () => {
    expect(requireFormula("1^r", "n+1", "2n").simplifiedLatex).toBe("n");
    expect(requireFormula("0^r", "1", "n").simplifiedLatex).toBe("0");
    throwsCode(() => deterministicClosedForm("0^r", "0", "n-1"), "DOMAIN_ERROR");
  });
  it.each([1, 2, 3, 4, 5])("telescopes 1/(r(r+%i)) with exact rational simplification", c => {
    const term = `1/(r*(r+${c}))`, formula = requireFormula(term);
    expect(formula.seriesType).toBe("telescoping");
    expect(evalLatexExact(formula.simplifiedLatex, 17).exactLatex).toBe(directSum(term, 1, 17).exactLatex);
    const shifted = requireFormula(term, "n+1", "2n");
    expect(evalLatexExact(shifted.simplifiedLatex, 8).exactLatex).toBe(directSum(term, 9, 16).exactLatex);
  });
  it("does not invent forms for unsupported families or invalid domains", () => {
    for (const term of ["r^7", "1/r", "n*r", "1/(r*(r+6))", "sqrt(r)", "2^(r^2)"]) {
      if (term === "sqrt(r)") throwsCode(() => deterministicClosedForm(term, "1", "n"), "IRRATIONAL_RESULT");
      else expect(deterministicClosedForm(term, "1", "n")).toBeNull();
    }
    expect(deterministicClosedForm("r", "1", "n^2")).toBeNull();
    expect(deterministicClosedForm("r", "1", "n/2")).toBeNull();
    throwsCode(() => deterministicClosedForm("1/(r*(r+1))", "0", "n"), "DOMAIN_ERROR");
  });
});

describe("local UI examples and rational quadratic telescoping", () => {
  it.each([
    ["r", "1", "n"],
    ["r^2", "1", "n"],
    ["r^3", "1", "n"],
    ["1/(r*(r+1))", "1", "n"],
    ["2^r", "0", "n-1"],
    ["r*(r+1)", "1", "n"],
    ["3^r", "1", "n"],
    ["1/((2*r-1)*(2*r+1))", "1", "n"],
    ["1/(r*(r+2))", "1", "n"],
    ["r", "1", "2n"],
  ])("computes UI example %s on %s..%s without AI", (term, lower, upper) => {
    const formula = requireFormula(term, lower, upper);
    for (const n of [0, 6, 17, 29]) {
      const lo = safeEvaluate(lower, { n }).decimal, hi = safeEvaluate(upper, { n }).decimal;
      expect(evalLatexExact(formula.simplifiedLatex, n).exactLatex).toBe(directSum(term, lo, hi).exactLatex);
    }
  });
  it("canonically simplifies the odd-linear-factor staple and displays exact decomposition", () => {
    const formula = requireFormula("1/((2*r-1)*(2*r+1))");
    expect(formula.simplifiedLatex).toBe("\\frac{n}{2n+1}");
    expect(formula.seriesType).toBe("telescoping");
    expect(formula.derivationSteps[0]).toContain("\\left(4\\right)");
    expect(formula.derivationSteps[0]).toContain("=\\frac{1}{4}\\left(");
    expect(formula.derivationSteps[0]).toContain("r-\\frac{1}{2}");
    expect(formula.derivationSteps[0]).toContain("r+\\frac{1}{2}");
    expect(formula.derivationSteps.join(" ")).toContain("original pole exclusions");
  });
  it.each([
    "3/(r*(r+1))",
    "(2/3)/((2*r-1)*(2*r+1))",
    "(-7/3)/((2*r-1)*(2*r+1))",
    "1/(-4*r^2+1)",
    "(3/5)/((-3/2)*(r+1/3)*(r+10/3))",
    "1/((r+2)*(r+4))",
    "0.25/(0.5*r^2+1.5*r+1)",
    "1/((r-1/2)*(r+9/2))",
    "1/((r+9007199254740993/2)*(r+9007199254740995/2))",
    "0/((r+1)*(r+3))",
  ])("telescopes exact rational coefficients and shifts for %s", term => {
    for (const [lower, upper] of [["1", "n"], ["n+1", "2n"], ["2n-1", "3n+2"]]) {
      const formula = requireFormula(term, lower, upper);
      expect(formula.seriesType).toBe("telescoping");
      for (const n of [6, 17, 29]) {
        const lo = safeEvaluate(lower, { n }).decimal, hi = safeEvaluate(upper, { n }).decimal;
        expect(evalLatexExact(formula.simplifiedLatex, n).exactLatex).toBe(directSum(term, lo, hi).exactLatex);
      }
    }
  });
  it("keeps negative scaling exact in the decomposition and final form", () => {
    const formula = requireFormula("1/(-4*r^2+1)");
    expect(formula.simplifiedLatex).toBe("-\\frac{n}{2n+1}");
    expect(formula.derivationSteps[0]).toContain("\\left(-4\\right)");
    expect(formula.derivationSteps[0]).toContain("=-\\frac{1}{4}\\left(");
  });
  it.each([
    "1/(r^2+1)", "1/(r^2-2)", "1/((r+1)^2)",
    "1/(r*(r+1/2))", "1/((2*r-1)*(2*r+2))", "1/(r*(r+6))",
    "1/(2*r+1)", "r/((r+1)*(r+2))",
  ])("returns null rather than throwing or fitting unsupported valid %s", term => {
    expect(deterministicClosedForm(term, "1", "n")).toBeNull();
  });
  it("cancels matching boundaries for short and adjacent-empty safe intervals", () => {
    expect(requireFormula("1/((r-1)*(r+1))", "0", "0").simplifiedLatex).toBe("-1");
    expect(requireFormula("1/((r-1)*(r+1))", "0", "-1").simplifiedLatex).toBe("0");
    expect(requireFormula("1/((r-1)*(r+1))", "n", "n-1").simplifiedLatex).toBe("0");
    const formula = requireFormula("(2/3)/((r+1/2)*(r+5/2))", "n", "n");
    expect(evalLatexExact(formula.simplifiedLatex, 17).exactLatex).toBe(directSum("(2/3)/((r+1/2)*(r+5/2))", 17, 17).exactLatex);
  });
  it("rejects sampled poles even with a zero numerator or a removable-looking final form", () => {
    for (const term of ["1/((r-1)*(r+1))", "0/((r-1)*(r+1))", "1/(-4*r^2+4)"]) {
      throwsCode(() => deterministicClosedForm(term, "1", "n"), "DOMAIN_ERROR");
    }
  });
  it("does not mistake sampled safety or rational cancellation for a universal domain proof", () => {
    const term = "1/((r-30)*(r-31))", formula = requireFormula(term);
    expect(formula.derivationSteps.join(" ")).toContain("original pole exclusions");
    expect(formula.derivationSteps.join(" ")).toContain("r-30\\ne0");
    expect(formula.derivationSteps.join(" ")).toContain("r-31\\ne0");
    expect(evalLatexExact(formula.simplifiedLatex, 17).exactLatex).toBe(directSum(term, 1, 17).exactLatex);
    // A simplified boundary expression may be finite beyond an original pole;
    // callers must retain exclusions and Part 2 must prove the domain separately.
    expect(Number.isFinite(evalLatexExact(formula.simplifiedLatex, 32).decimal)).toBe(true);
    throwsCode(() => directSum(term, 1, 32), "DOMAIN_ERROR");
  });
});

describe("Part 3 interval-block decomposition, not standard formulas", () => {
  it("solves symbolic n+1..2n direct 6..10 at n=5", () => {
    expect(decomposeRange("n+1", "2n", 6, 10)).toEqual({ method: "direct_substitution", blocks: [{ n: 5, coefficient: 1, lower: 6, upper: 10 }] });
  });
  it("reports a bounded search for unrepresentable 1..1 instead of pretending a prefix", () => {
    const d = decomposeRange("n+1", "2n", 1, 1);
    expect(d.method).toBe("unsupported");
    if (d.method === "unsupported") expect(d.reason.toLowerCase()).toContain("no decomposition found within supported search");
  });
  it("handles offset constant-lower 2..n by prefix differences", () => {
    const d = decomposeRange("2", "n", 5, 10);
    expect(d).toEqual({ method: "split_sum", blocks: [{ n: 10, coefficient: 1, lower: 2, upper: 10 }, { n: 4, coefficient: -1, lower: 2, upper: 4 }] });
    expect(decomposeRange("2", "n", 2, 10)).toEqual({ method: "direct_substitution", blocks: [{ n: 10, coefficient: 1, lower: 2, upper: 10 }] });
    expect(decomposeRange("2", "n", 1, 1).method).toBe("unsupported");
  });
  it("correctly shifts the parameter for geometric 0..n-1 blocks", () => {
    expect(decomposeRange("0", "n-1", 0, 4)).toEqual({ method: "direct_substitution", blocks: [{ n: 5, coefficient: 1, lower: 0, upper: 4 }] });
    const d = decomposeRange("0", "n-1", 3, 6);
    expect(d).toEqual({ method: "split_sum", blocks: [{ n: 7, coefficient: 1, lower: 0, upper: 6 }, { n: 3, coefficient: -1, lower: 0, upper: 2 }] });
  });
  it("finds boundary graph cancellation for overlapping symbolic intervals", () => {
    // G(5)=[5,10], G(2)=[8,10]; G(5)-G(2) covers exactly [5,7].
    // Constant upper, symbolic lower: this uses the graph, not prefix handling.
    const d = decomposeRange("10-n", "10", 5, 7);
    expect(d.method).toBe("split_sum");
    if (d.method !== "unsupported") {
      expect(verifyRangeCoverage(d.blocks, 5, 7)).toBe(true);
      expect(d.blocks.some(b => b.coefficient === -1)).toBe(true);
      expect(d.blocks.every(b => Number.isInteger(b.n) && b.n > 0)).toBe(true);
      const formula = requireFormula("r^2", "10-n", "10");
      const values = d.blocks.map(b => evalLatexExact(formula.simplifiedLatex, b.n).exactLatex);
      expect(sumLatexValues(values, d.blocks.map(b => b.coefficient)).exactLatex).toBe(directSum("r^2", 5, 7).exactLatex);
    }
  });
  it("verifies coefficient coverage outside the target and rejects false overlap", () => {
    expect(verifyRangeCoverage([{ n: 1, coefficient: 1, lower: 1, upper: 5 }, { n: 2, coefficient: -1, lower: 1, upper: 2 }], 3, 5)).toBe(true);
    expect(verifyRangeCoverage([{ n: 1, coefficient: 1, lower: 1, upper: 5 }], 3, 5)).toBe(false);
    expect(verifyRangeCoverage([{ n: 1, coefficient: 1, lower: 3, upper: 5 }, { n: 2, coefficient: 1, lower: 4, upper: 6 }], 3, 6)).toBe(false);
    expect(verifyRangeCoverage([{ n: 0, coefficient: 1, lower: 1, upper: 1 }], 1, 1)).toBe(false);
  });
  it("never emits an unverified n=0 block and omits adjacent empty blocks", () => {
    const d = decomposeRange("1", "n", 1, 3);
    expect(d).toEqual({ method: "direct_substitution", blocks: [{ n: 3, coefficient: 1, lower: 1, upper: 3 }] });
    expect(decomposeRange("1", "n", 1, 0)).toEqual({ method: "direct_substitution", blocks: [] });
    expect(decomposeRange("1", "n", 0, 0).method).toBe("unsupported");
  });
  it("handles constant bounds and rejects nonaffine/noninteger/oversize targets", () => {
    expect(decomposeRange("3", "5", 3, 5)).toEqual({ method: "direct_substitution", blocks: [{ n: 1, coefficient: 1, lower: 3, upper: 5 }] });
    expect(decomposeRange("1", "n^2", 1, 4).method).toBe("unsupported");
    expect(decomposeRange("1", "n/2", 1, 4).method).toBe("unsupported");
    throwsCode(() => decomposeRange("1", "n", 1.5, 4), "NON_INTEGER");
    throwsCode(() => decomposeRange("1", "n", 1, 10001), "RESOURCE_LIMIT");
    throwsCode(() => decomposeRange("1", "n", 1, NaN), "NON_FINITE");
  });
  it("can solve direct affine substitution beyond the graph cutoff but caps search failure", () => {
    expect(decomposeRange("n+1", "2n", 3001, 6000)).toEqual({ method: "direct_substitution", blocks: [{ n: 3000, coefficient: 1, lower: 3001, upper: 6000 }] });
    const d = decomposeRange("n+1", "2n", 3001, 6001);
    expect(d.method).toBe("unsupported");
  });
});

describe("bounded exact canonical factor formatting", () => {
  it.each([
    ["r", "1", "n", "\\frac{n(n+1)}{2}"],
    ["r^2", "1", "n", "\\frac{n(n+1)(2n+1)}{6}"],
    ["r^3", "1", "n", "\\frac{n^{2}(n+1)^{2}}{4}"],
    ["r^2", "n+1", "2n", "\\frac{n(2n+1)(7n+1)}{6}"],
    ["1/(r*(r+2))", "1", "n", "\\frac{n(3n+5)}{4(n+1)(n+2)}"],
  ])("renders and exactly evaluates HKDSE %s on %s..%s", (term, lower, upper, canonical) => {
    const formula = requireFormula(term, lower, upper);
    expect(formula.simplifiedLatex).toBe(canonical);
    for (const n of [0, 1, 2, 6, 17, 31]) {
      const lo = safeEvaluate(lower, { n }).decimal, hi = safeEvaluate(upper, { n }).decimal;
      expect(evalLatexExact(formula.simplifiedLatex, n).exactLatex).toBe(directSum(term, lo, hi).exactLatex);
      expect(evalLatexExact(canonical, n).exactLatex).toBe(directSum(term, lo, hi).exactLatex);
    }
  });
  it.each([
    ["r^4-(r-1)^4", "n^{4}"],
    ["r*(2*r-1)^2-(r-1)*(2*r-3)^2", "n(2n-1)^{2}"],
    ["(r*(3*r-2)^2*(2*r+1)-(r-1)*(3*r-5)^2*(2*r-1))/15", "\\frac{n(2n+1)(3n-2)^{2}}{15}"],
    ["r*(r^2+1)-(r-1)*((r-1)^2+1)", "n(n^{2}+1)"],
    ["r*(r^2-2)-(r-1)*((r-1)^2-2)", "n(n^{2}-2)"],
    ["-(r*(r+1)-(r-1)*r)/6", "-\\frac{n(n+1)}{6}"],
    ["(6*r*(r+1)-6*(r-1)*r)/12", "\\frac{n(n+1)}{2}"],
  ])("preserves repeated, rational and irreducible factors for %s", (term, canonical) => {
    const formula = requireFormula(term);
    expect(formula.simplifiedLatex).toBe(canonical);
    for (const n of [0, 1, 2, 7, 23]) {
      expect(evalLatexExact(formula.simplifiedLatex, n).exactLatex).toBe(directSum(term, 1, n).exactLatex);
    }
  });
  it("retains a large unresolved factor without scanning huge divisors or rounding", () => {
    const term = "r*(r^2+1000003*r+1000033)-(r-1)*((r-1)^2+1000003*(r-1)+1000033)";
    const formula = requireFormula(term);
    expect(formula.simplifiedLatex).toBe("n(n^{2}+1000003n+1000033)");
    expect(evalLatexExact(formula.simplifiedLatex, 29).exactLatex).toBe(directSum(term, 1, 29).exactLatex);
    const huge = "r*(r-9007199254740993)-(r-1)*(r-1-9007199254740993)";
    const exact = requireFormula(huge);
    expect(exact.simplifiedLatex).toBe("n(n-9007199254740993)");
    expect(evalLatexExact(exact.simplifiedLatex, 17).exactLatex).toBe(directSum(huge, 1, 17).exactLatex);
  });
  it("keeps zero/constants canonical and reciprocal domain validation unchanged", () => {
    expect(requireFormula("0").simplifiedLatex).toBe("0");
    expect(requireFormula("-1/3", "1", "2").simplifiedLatex).toBe("-\\frac{2}{3}");
    expect(requireFormula("1/(r*(r+2))", "n+1", "n").simplifiedLatex).toBe("0");
    throwsCode(() => deterministicClosedForm("1/(r*(r+2))", "0", "n"), "DOMAIN_ERROR");
  });
});
