/**
 * Deterministic, untrusted-input-safe series mathematics. No mathjs evaluation,
 * dynamic code, LLM, numeric fitting, bound rounding, or fallback bounds.
 *
 * Plain expressions accept arithmetic, parentheses, implicit multiplication,
 * r/n (term) or n (bound/formula), and sqrt(...). Powers are right-associative;
 * -r^2 means -(r^2). Exact evaluation requires integer powers and rational square
 * roots. evalLatex additionally supports real irrational square roots numerically.
 * Unknown LaTeX commands are errors, not text to strip.
 *
 * Domain: n is a nonnegative safe integer; r/bounds are safe integers. An empty
 * interval is exactly [L,L-1], with sum zero. More inverted sample intervals are
 * skipped (ns records which samples survived); all other invalid inputs throw.
 * Verification is deterministic sample checking, NOT a proof for arbitrary LLM
 * formulas. Generated polynomial/geometric/telescoping identities are algebraic.
 * Part 3 uses only positive n blocks: callers must verify the Part 1 formula and
 * reject terms depending on n before interpreting blocks as values of G(n).
 */

export type MathErrorCode =
  | "INVALID_EXPRESSION" | "UNKNOWN_SYMBOL" | "UNKNOWN_COMMAND"
  | "MISSING_SYMBOL" | "NON_INTEGER" | "DOMAIN_ERROR" | "NON_FINITE"
  | "IRRATIONAL_RESULT" | "INVALID_INTERVAL" | "EMPTY_DOMAIN"
  | "RESOURCE_LIMIT";

export class MathInputError extends Error {
  constructor(public readonly code: MathErrorCode, message: string) {
    super(message);
    this.name = "MathInputError";
  }
}
function fail(code: MathErrorCode, message: string): never {
  throw new MathInputError(code, message);
}
export const MATH_LIMITS = Object.freeze({
  expressionLength: 2000, nodes: 512, depth: 80, rationalBits: 4096,
  exponent: 2000, sumTerms: 10000, absoluteBound: 1000000,
  searchN: 2000, polynomialDegree: 6,
});
export const SAMPLE_NS = Object.freeze([1, 2, 3, 4, 5, 7, 10, 13]);

const abs = (v: bigint) => v < BigInt(0) ? -v : v;
function gcd(a: bigint, b: bigint): bigint {
  a = abs(a); b = abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}
function bits(a: bigint): number { return abs(a).toString(2).length; }

/** Immutable, reduced BigInt rational. decimal is only a display approximation. */
export class Rational {
  readonly numerator: bigint;
  readonly denominator: bigint;
  constructor(p: bigint, q: bigint = BigInt(1)) {
    if (!q) fail("DOMAIN_ERROR", "Division by zero");
    if (bits(p) > MATH_LIMITS.rationalBits * 2 || bits(q) > MATH_LIMITS.rationalBits * 2)
      fail("RESOURCE_LIMIT", "Rational arithmetic exceeds the size limit");
    if (q < BigInt(0)) { p = -p; q = -q; }
    const g = gcd(p, q);
    this.numerator = p / g; this.denominator = q / g;
    if (bits(this.numerator) > MATH_LIMITS.rationalBits || bits(this.denominator) > MATH_LIMITS.rationalBits)
      fail("RESOURCE_LIMIT", "Rational value exceeds the size limit");
    Object.freeze(this);
  }
  add(b: Rational): Rational {
    return new Rational(this.numerator * b.denominator + b.numerator * this.denominator, this.denominator * b.denominator);
  }
  neg(): Rational { return new Rational(-this.numerator, this.denominator); }
  sub(b: Rational): Rational { return this.add(b.neg()); }
  mul(b: Rational): Rational { return new Rational(this.numerator * b.numerator, this.denominator * b.denominator); }
  div(b: Rational): Rational { return new Rational(this.numerator * b.denominator, this.denominator * b.numerator); }
  equals(b: Rational): boolean { return this.numerator === b.numerator && this.denominator === b.denominator; }
  isZero(): boolean { return this.numerator === BigInt(0); }
  pow(exponent: Rational): Rational {
    if (exponent.denominator !== BigInt(1)) fail("DOMAIN_ERROR", "Exact powers require an integer exponent");
    const e = exponent.numerator;
    if (abs(e) > BigInt(MATH_LIMITS.exponent)) fail("RESOURCE_LIMIT", "Exponent exceeds the limit");
    if (this.isZero() && e <= BigInt(0)) fail("DOMAIN_ERROR", "Zero to a nonpositive power is undefined");
    if (BigInt(Math.max(bits(this.numerator) - 1, bits(this.denominator) - 1)) * abs(e) > BigInt(MATH_LIMITS.rationalBits))
      fail("RESOURCE_LIMIT", "Power exceeds rational size limit");
    return e < BigInt(0)
      ? new Rational(bigintPow(this.denominator, -e), bigintPow(this.numerator, -e))
      : new Rational(bigintPow(this.numerator, e), bigintPow(this.denominator, e));
  }
  sqrt(): Rational {
    if (this.numerator < BigInt(0)) fail("DOMAIN_ERROR", "Square root of a negative number");
    const p = integerSqrt(this.numerator), q = integerSqrt(this.denominator);
    if (p * p !== this.numerator || q * q !== this.denominator)
      fail("IRRATIONAL_RESULT", "Exact rational evaluation requires a rational square root");
    return new Rational(p, q);
  }
  toNumber(): number {
    if (this.isZero()) return 0;
    const p = abs(this.numerator), q = this.denominator;
    const ps = Math.max(0, bits(p) - 54), qs = Math.max(0, bits(q) - 54);
    const ratio = Number(p >> BigInt(ps)) / Number(q >> BigInt(qs));
    const shift = ps - qs;
    // Split the scale to avoid an overflowing 2^1024 when the ratio is < 1.
    const half = Math.trunc(shift / 2);
    const value = ratio * 2 ** half * 2 ** (shift - half) * (this.numerator < BigInt(0) ? -1 : 1);
    if (!Number.isFinite(value) || value === 0)
      fail("NON_FINITE", "Exact result is outside the nonzero finite Number range");
    return value;
  }
  toLatex(): string {
    if (this.denominator === BigInt(1)) return this.numerator.toString();
    return `${this.numerator < BigInt(0) ? "-" : ""}\\frac{${abs(this.numerator)}}{${this.denominator}}`;
  }
}
function bigintPow(base: bigint, exponent: bigint): bigint {
  let result = BigInt(1);
  while (exponent > BigInt(0)) {
    if (exponent % BigInt(2)) result *= base;
    exponent /= BigInt(2);
    if (exponent) base *= base;
  }
  return result;
}
function integerSqrt(v: bigint): bigint {
  if (v < BigInt(2)) return v;
  let x = BigInt(1) << BigInt(Math.ceil(bits(v) / 2));
  for (;;) { const y = (x + v / x) / BigInt(2); if (y >= x) return x; x = y; }
}
const ZERO = new Rational(BigInt(0)), ONE = new Rational(BigInt(1));
const rat = (v: number) => new Rational(BigInt(v));
function literal(text: string): Rational {
  const [mantissa, expText] = text.toLowerCase().split("e");
  const exp = expText ? Number(expText) : 0;
  if (!Number.isSafeInteger(exp) || Math.abs(exp) > 1000) fail("RESOURCE_LIMIT", "Numeric literal exponent exceeds the limit");
  const [whole, fraction = ""] = mantissa.split(".");
  const digits = (whole || "0") + fraction;
  if (digits.length > 1200) fail("RESOURCE_LIMIT", "Numeric literal is too long");
  const scale = fraction.length - exp;
  return scale >= 0
    ? new Rational(BigInt(digits), bigintPow(BigInt(10), BigInt(scale)))
    : new Rational(BigInt(digits) * bigintPow(BigInt(10), BigInt(-scale)));
}

export type ExpressionNode =
  | { readonly type: "number"; readonly value: Rational }
  | { readonly type: "symbol"; readonly name: "r" | "n" }
  | { readonly type: "unary"; readonly op: "+" | "-"; readonly arg: ExpressionNode }
  | { readonly type: "binary"; readonly op: "+" | "-" | "*" | "/" | "^"; readonly left: ExpressionNode; readonly right: ExpressionNode }
  | { readonly type: "sqrt"; readonly arg: ExpressionNode };
export type ExpressionKind = "term" | "bound" | "formula";
export interface ExactValue { decimal: number; exactLatex: string }
export interface CompiledExpression {
  readonly ast: ExpressionNode;
  readonly symbols: readonly ("r" | "n")[];
  evaluateExact(scope?: { r?: number; n?: number }): Rational;
  evaluate(scope?: { r?: number; n?: number }): ExactValue;
}

class Parser {
  private tokens: string[] = [];
  private i = 0;
  private count = 0;
  constructor(text: string, private readonly kind: ExpressionKind) {
    if (typeof text !== "string" || !text.trim()) fail("INVALID_EXPRESSION", "Expression is empty");
    if (text.length > MATH_LIMITS.expressionLength) fail("RESOURCE_LIMIT", "Expression is too long");
    const token = /\s+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_]+|[()+\-*/^]/g;
    let pos = 0;
    while (pos < text.length) {
      token.lastIndex = pos;
      const m = token.exec(text);
      if (!m || m.index !== pos) fail("INVALID_EXPRESSION", `Unexpected character at position ${pos}`);
      pos = token.lastIndex;
      if (!/^\s+$/.test(m[0])) this.tokens.push(m[0]);
    }
    if (this.tokens.length > MATH_LIMITS.nodes * 2) fail("RESOURCE_LIMIT", "Too many tokens");
  }
  private node<T extends ExpressionNode>(node: T): T {
    if (++this.count > MATH_LIMITS.nodes) fail("RESOURCE_LIMIT", "Too many AST nodes");
    return Object.freeze(node);
  }
  private peek(): string { return this.tokens[this.i] || ""; }
  private take(): string { return this.tokens[this.i++] || ""; }
  private expect(v: string): void { if (this.take() !== v) fail("INVALID_EXPRESSION", `Expected '${v}'`); }
  parse(): ExpressionNode {
    const node = this.expression(0, 0);
    if (this.peek()) fail("INVALID_EXPRESSION", `Unexpected token '${this.peek()}'`);
    return node;
  }
  private expression(min: number, depth: number): ExpressionNode {
    if (depth > MATH_LIMITS.depth) fail("RESOURCE_LIMIT", "Expression nesting is too deep");
    const t = this.take();
    let left: ExpressionNode;
    if (t === "+" || t === "-") left = this.node({ type: "unary", op: t, arg: this.expression(25, depth + 1) });
    else if (t === "(") { left = this.expression(0, depth + 1); this.expect(")"); }
    else if (/^(?:\d|\.)/.test(t)) left = this.node({ type: "number", value: literal(t) });
    else if (t === "sqrt") {
      this.expect("("); const arg = this.expression(0, depth + 1); this.expect(")");
      left = this.node({ type: "sqrt", arg });
    } else if (t === "n" || (t === "r" && this.kind === "term")) left = this.node({ type: "symbol", name: t });
    else if (/^[A-Za-z_]/.test(t)) fail("UNKNOWN_SYMBOL", `Symbol/function '${t}' is not allowed`);
    else fail("INVALID_EXPRESSION", `Expected an operand, found '${t}'`);
    for (;;) {
      const next = this.peek();
      const implicit = next === "(" || /^(?:\d|\.|[A-Za-z_])/.test(next);
      const op = implicit ? "*" : next;
      const precedence = op === "+" || op === "-" ? 10 : op === "*" || op === "/" ? 20 : op === "^" ? 30 : -1;
      if (precedence < min) break;
      if (!implicit) this.take();
      const right = this.expression(op === "^" ? precedence : precedence + 1, depth + 1);
      left = this.node({ type: "binary", op: op as "+" | "-" | "*" | "/" | "^", left, right });
    }
    return left;
  }
}
function collectSymbols(node: ExpressionNode, out = new Set<"r" | "n">()): Set<"r" | "n"> {
  if (node.type === "symbol") out.add(node.name);
  else if (node.type === "binary") { collectSymbols(node.left, out); collectSymbols(node.right, out); }
  else if (node.type === "unary" || node.type === "sqrt") collectSymbols(node.arg, out);
  return out;
}
function integer(v: number, label: string, nonnegative = false): number {
  if (!Number.isFinite(v)) fail("NON_FINITE", `${label} must be finite`);
  if (!Number.isSafeInteger(v)) fail("NON_INTEGER", `${label} must be a safe integer (no rounding)`);
  if (nonnegative && v < 0) fail("DOMAIN_ERROR", `${label} must be nonnegative`);
  if (Math.abs(v) > MATH_LIMITS.absoluteBound) fail("RESOURCE_LIMIT", `${label} exceeds the absolute bound limit`);
  return v;
}
function scopeValue(scope: { r?: number; n?: number }, name: "r" | "n"): Rational {
  const v = scope[name];
  if (v === undefined) fail("MISSING_SYMBOL", `Missing value for '${name}'`);
  return rat(integer(v, name, name === "n"));
}
function evaluateNode(node: ExpressionNode, scope: { r?: number; n?: number }): Rational {
  switch (node.type) {
    case "number": return node.value;
    case "symbol": return scopeValue(scope, node.name);
    case "unary": { const v = evaluateNode(node.arg, scope); return node.op === "-" ? v.neg() : v; }
    case "sqrt": return evaluateNode(node.arg, scope).sqrt();
    case "binary": {
      const a = evaluateNode(node.left, scope), b = evaluateNode(node.right, scope);
      switch (node.op) {
        case "+": return a.add(b); case "-": return a.sub(b); case "*": return a.mul(b);
        case "/": return a.div(b); case "^": return a.pow(b);
      }
    }
  }
}
function output(value: Rational): ExactValue { return { decimal: value.toNumber(), exactLatex: value.toLatex() }; }
/** Compile and validate once. evaluateExact preserves exact BigInt rationals. */
export function compileExpression(expression: string, kind: ExpressionKind = "term"): CompiledExpression {
  if (!["term", "bound", "formula"].includes(kind)) fail("INVALID_EXPRESSION", "Invalid expression context");
  const ast = new Parser(expression, kind).parse();
  const symbols = Object.freeze(Array.from(collectSymbols(ast)));
  return Object.freeze({ ast, symbols,
    evaluateExact: (scope: { r?: number; n?: number } = {}) => {
      if (scope.n !== undefined) integer(scope.n, "n", true);
      if (scope.r !== undefined) integer(scope.r, "r");
      return evaluateNode(ast, scope);
    },
    evaluate: (scope: { r?: number; n?: number } = {}) => {
      if (scope.n !== undefined) integer(scope.n, "n", true);
      if (scope.r !== undefined) integer(scope.r, "r");
      return output(evaluateNode(ast, scope));
    },
  });
}
export const validateExpression = compileExpression;
function resolveBound(expression: CompiledExpression, n: number): number {
  const value = expression.evaluateExact({ n });
  if (value.denominator !== BigInt(1)) fail("NON_INTEGER", "Summation bounds must evaluate to exact integers");
  return integer(Number(value.numerator), "Bound");
}
function checkInterval(lower: number, upper: number): void {
  integer(lower, "Lower bound"); integer(upper, "Upper bound");
  if (upper < lower - 1) fail("INVALID_INTERVAL", "Only upper = lower - 1 is a supported empty interval");
  if (upper - lower + 1 > MATH_LIMITS.sumTerms) fail("RESOURCE_LIMIT", "Too many terms to sum");
}
function sumExact(term: CompiledExpression, lower: number, upper: number, n?: number): Rational {
  checkInterval(lower, upper);
  if (n !== undefined) integer(n, "n", true);
  if (term.symbols.includes("n") && n === undefined) fail("MISSING_SYMBOL", "Term depends on n; provide n");
  let result = ZERO;
  for (let r = lower; r <= upper; r++) result = result.add(term.evaluateExact({ r, n }));
  return result;
}
/** Numeric bounds must already be integers; an empty [L,L-1] returns exact 0. */
export function directSum(term: string, lower: number, upper: number, n?: number): ExactValue {
  return output(sumExact(compileExpression(term), lower, upper, n));
}
export interface SeriesSamples { values: number[]; exactLatex: string[]; ns: number[] }
/** Skip only more-inverted sample intervals; invalid bounds/terms never disappear. */
export function samples(term: string, lowerExpr: string, upperExpr: string): SeriesSamples {
  const t = compileExpression(term), l = compileExpression(lowerExpr, "bound"), u = compileExpression(upperExpr, "bound");
  const result: SeriesSamples = { values: [], exactLatex: [], ns: [] };
  for (const n of SAMPLE_NS) {
    const lower = resolveBound(l, n), upper = resolveBound(u, n);
    if (upper < lower - 1) continue;
    const value = output(sumExact(t, lower, upper, n));
    result.ns.push(n); result.values.push(value.decimal); result.exactLatex.push(value.exactLatex);
  }
  if (!result.ns.length) fail("EMPTY_DOMAIN", "No supported sample n has a non-inverted interval");
  return result;
}

/** Strict recursive LaTeX-to-expression parser. Braces always remain grouping. */
function latexExpression(latex: string): string {
  if (typeof latex !== "string" || !latex.trim()) fail("INVALID_EXPRESSION", "LaTeX is empty");
  if (latex.length > MATH_LIMITS.expressionLength) fail("RESOURCE_LIMIT", "LaTeX is too long");
  let i = 0;
  function spaces(): void { while (/\s/.test(latex[i] || "") && i < latex.length) i++; }
  function group(depth: number): string {
    spaces();
    if (latex[i++] !== "{") fail("INVALID_EXPRESSION", "Command requires a braced argument");
    return sequence(depth + 1, true);
  }
  function sequence(depth: number, braced: boolean): string {
    if (depth > MATH_LIMITS.depth) fail("RESOURCE_LIMIT", "LaTeX nesting is too deep");
    let result = "";
    while (i < latex.length) {
      const c = latex[i++];
      if (c === "}") { if (!braced) fail("INVALID_EXPRESSION", "Unmatched closing brace"); return result; }
      if (c === "{") { result += `(${sequence(depth + 1, true)})`; continue; }
      if (c !== "\\") {
        if (c === "[" || c === "]") result += c === "[" ? "(" : ")";
        else result += c;
        continue;
      }
      const commandMatch = /^[a-zA-Z]+/.exec(latex.slice(i));
      if (!commandMatch) {
        const spacing = latex[i++];
        if ([",", "!", ";", ":", " "].includes(spacing)) { result += " "; continue; }
        fail("UNKNOWN_COMMAND", `Unsupported LaTeX command \\${spacing || ""}`);
      }
      const command = commandMatch[0]; i += command.length;
      if (command === "frac" || command === "dfrac" || command === "tfrac") {
        const numerator = group(depth), denominator = group(depth);
        result += `((${numerator})/(${denominator}))`;
      } else if (command === "sqrt") result += `sqrt(${group(depth)})`;
      else if (command === "cdot" || command === "times") result += "*";
      else if (command === "left" || command === "right") {
        spaces(); const delimiter = latex[i++];
        const valid = command === "left" ? ["(", "["] : [")", "]"];
        if (!valid.includes(delimiter)) fail("INVALID_EXPRESSION", "Unsupported left/right delimiter");
        result += delimiter === "[" ? "(" : delimiter === "]" ? ")" : delimiter;
      } else fail("UNKNOWN_COMMAND", `Unsupported LaTeX command \\${command}`);
    }
    if (braced) fail("INVALID_EXPRESSION", "Unclosed LaTeX brace");
    return result;
  }
  return sequence(0, false);
}
/** Validate the supported LaTeX expression and preserve all exponent grouping. */
export function latexToExpression(latex: string): string {
  const expression = latexExpression(latex);
  compileExpression(expression, "formula");
  return expression;
}
function nodeLatex(node: ExpressionNode): string {
  switch (node.type) {
    case "number": return node.value.toLatex();
    case "symbol": return node.name;
    case "sqrt": return `\\sqrt{${nodeLatex(node.arg)}}`;
    case "unary": return `${node.op}\\left(${nodeLatex(node.arg)}\\right)`;
    case "binary": {
      const a = nodeLatex(node.left), b = nodeLatex(node.right);
      if (node.op === "/") return `\\frac{${a}}{${b}}`;
      if (node.op === "^") return `\\left(${a}\\right)^{${b}}`;
      const op = node.op === "*" ? "\\cdot " : node.op;
      return `\\left(${a}${op}${b}\\right)`;
    }
  }
}
/** Safe AST rendering, including explicit grouping; accepts term symbols r,n. */
export function expressionToLatex(expression: string): string {
  return nodeLatex(compileExpression(expression).ast);
}
/** Exact rational evaluation of a plain expression; irrational roots throw. */
export function safeEvaluate(expression: string, scope: { r?: number; n?: number } = {}): ExactValue {
  return compileExpression(expression).evaluate(scope);
}
export function dependsOnN(expression: string): boolean {
  return compileExpression(expression).symbols.includes("n");
}
/** Exact rational closed-form value for a supplied nonnegative integer n. */
export function evalLatexExact(latex: string, n: number): ExactValue {
  integer(n, "n", true);
  return compileExpression(latexExpression(latex), "formula").evaluate({ n });
}
/** Combine constant LaTeX values exactly; coefficients must be safe integers. */
export function sumLatexValues(latexExpressions: readonly string[], coefficients: readonly number[]): ExactValue {
  if (latexExpressions.length !== coefficients.length) fail("INVALID_EXPRESSION", "Value/coefficient lengths differ");
  if (latexExpressions.length > MATH_LIMITS.searchN * 2) fail("RESOURCE_LIMIT", "Too many formula values to combine");
  let total = ZERO;
  for (let i = 0; i < latexExpressions.length; i++) {
    const coefficient = integer(coefficients[i], "Coefficient");
    const value = compileExpression(latexExpression(latexExpressions[i]), "formula").evaluateExact();
    total = total.add(value.mul(rat(coefficient)));
  }
  return output(total);
}
function finite(value: number): number {
  if (!Number.isFinite(value)) fail("NON_FINITE", "Evaluation is not finite");
  return value;
}
function evaluateReal(node: ExpressionNode, n: number): number {
  // Preserve exact rational arithmetic until an irrational square root is needed.
  try { return evaluateNode(node, { n }).toNumber(); }
  catch (error) {
    if (!(error instanceof MathInputError) || error.code !== "IRRATIONAL_RESULT") throw error;
  }
  switch (node.type) {
    case "number": return node.value.toNumber();
    case "symbol": return scopeValue({ n }, node.name).toNumber();
    case "sqrt": {
      const a = evaluateReal(node.arg, n);
      if (a < 0) fail("DOMAIN_ERROR", "Square root of a negative number");
      return finite(Math.sqrt(a));
    }
    case "unary": return finite((node.op === "-" ? -1 : 1) * evaluateReal(node.arg, n));
    case "binary": {
      const a = evaluateReal(node.left, n), b = evaluateReal(node.right, n);
      if (node.op === "/" && b === 0) fail("DOMAIN_ERROR", "Division by zero");
      if (node.op === "^") {
        if (!Number.isSafeInteger(b)) fail("DOMAIN_ERROR", "Powers require integer exponents");
        if (Math.abs(b) > MATH_LIMITS.exponent) fail("RESOURCE_LIMIT", "Exponent exceeds the limit");
        if (a === 0 && b <= 0) fail("DOMAIN_ERROR", "Zero to a nonpositive power");
      }
      return finite(node.op === "+" ? a + b : node.op === "-" ? a - b : node.op === "*" ? a * b : node.op === "/" ? a / b : a ** b);
    }
  }
}
/** Returns a finite Number or throws MathInputError; never returns null/NaN. */
export function evalLatex(latex: string, n: number): number {
  integer(n, "n", true);
  return evaluateReal(compileExpression(latexExpression(latex), "formula").ast, n);
}
/** Exact equality on the deterministic sample set, including constant bounds.
 * Fails closed on malformed/domain/resource/nonfinite/irrational exact results.
 */
export function verifyClosedForm(latex: string, term: string, lowerExpr: string, upperExpr: string): boolean {
  try {
    const formula = compileExpression(latexExpression(latex), "formula");
    const t = compileExpression(term), l = compileExpression(lowerExpr, "bound"), u = compileExpression(upperExpr, "bound");
    let checked = 0;
    for (const n of SAMPLE_NS) {
      const lower = resolveBound(l, n), upper = resolveBound(u, n);
      if (upper < lower - 1) continue;
      const expected = sumExact(t, lower, upper, n), actual = formula.evaluateExact({ n });
      expected.toNumber(); actual.toNumber();
      if (!expected.equals(actual)) return false;
      checked++;
    }
    return checked > 0;
  } catch { return false; }
}

// Polynomial coefficients are low degree first. All operations remain rational.
type Poly = Rational[];
function trim(p: Poly): Poly { while (p.length > 1 && p[p.length - 1].isZero()) p.pop(); return p; }
function padd(a: Poly, b: Poly): Poly {
  return trim(Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] || ZERO).add(b[i] || ZERO)));
}
function pscale(a: Poly, c: Rational): Poly { return trim(a.map(v => v.mul(c))); }
function psub(a: Poly, b: Poly): Poly { return padd(a, pscale(b, ONE.neg())); }
function pmul(a: Poly, b: Poly, max = 24): Poly {
  if (a.length + b.length - 2 > max) fail("RESOURCE_LIMIT", "Symbolic polynomial degree exceeds the limit");
  const out = Array.from({ length: a.length + b.length - 1 }, () => ZERO);
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) out[i + j] = out[i + j].add(a[i].mul(b[j]));
  return trim(out);
}
function ppow(a: Poly, n: number, max = 24): Poly {
  let out: Poly = [ONE]; for (let i = 0; i < n; i++) out = pmul(out, a, max); return out;
}
function extractPoly(node: ExpressionNode, variable: "r" | "n", max: number): Poly | null {
  if (!collectSymbols(node).size) {
    try { return [evaluateNode(node, {})]; }
    catch (e) { if (e instanceof MathInputError && e.code === "IRRATIONAL_RESULT") return null; throw e; }
  }
  if (node.type === "symbol") return node.name === variable ? [ZERO, ONE] : null;
  if (node.type === "unary") { const p = extractPoly(node.arg, variable, max); return p && pscale(p, node.op === "-" ? ONE.neg() : ONE); }
  if (node.type !== "binary") return null;
  const a = extractPoly(node.left, variable, max), b = extractPoly(node.right, variable, max);
  if (!a || !b) return null;
  switch (node.op) {
    case "+": return padd(a, b); case "-": return psub(a, b);
    case "*": return a.length + b.length - 2 <= max ? pmul(a, b, max) : null;
    case "/": return b.length === 1 ? pscale(a, ONE.div(b[0])) : null;
    case "^": {
      if (b.length !== 1 || b[0].denominator !== BigInt(1) || b[0].numerator < BigInt(0) || b[0].numerator > BigInt(max)) return null;
      const exponent = Number(b[0].numerator);
      if ((a.length - 1) * exponent > max) return null;
      return ppow(a, exponent, max);
    }
  }
}
function affine(expression: CompiledExpression): Poly | null {
  const p = extractPoly(expression.ast, "n", 1);
  return p && p.every(c => c.denominator === BigInt(1)) ? p : null;
}
function compose(p: Poly, q: Poly): Poly {
  let out: Poly = [ZERO];
  for (let i = p.length - 1; i >= 0; i--) out = padd(pmul(out, q), [p[i]]);
  return out;
}
function choose(n: number, k: number): Rational {
  let out = ONE;
  for (let i = 1; i <= k; i++) out = out.mul(rat(n - i + 1)).div(rat(i));
  return out;
}
/** Exact Faulhaber recurrence (not interpolation): prefix[k](x)=sum_{r=1}^x r^k. */
function powerPrefixes(max: number): Poly[] {
  const out: Poly[] = [[ZERO, ONE]];
  for (let k = 1; k <= max; k++) {
    let p = psub(ppow([ONE, ONE], k + 1), [ONE]);
    for (let j = 0; j < k; j++) p = psub(p, pscale(out[j], choose(k + 1, j)));
    out.push(pscale(p, ONE.div(rat(k + 1))));
  }
  return out;
}
function polynomialText(p: Poly): string {
  p = trim([...p]); let text = "";
  for (let i = p.length - 1; i >= 0; i--) {
    const c = p[i]; if (c.isZero()) continue;
    const positive = c.numerator > BigInt(0);
    const magnitude = positive ? c : c.neg();
    const symbol = i === 0 ? "" : i === 1 ? "n" : `n^{${i}}`;
    const coefficient = symbol && magnitude.equals(ONE) ? "" : magnitude.toLatex();
    text += (text ? positive ? "+" : "-" : positive ? "" : "-") + coefficient + (symbol && coefficient && magnitude.denominator !== BigInt(1) ? "\\cdot " : "") + symbol;
  }
  return text || "0";
}
/** Formatting only: extract signed rational content and primitive integer factors.
 * Trial divisors are complete only up to 10^6 (at most 1000 iterations); a shared
 * 1024-candidate budget and degree cap bound work. Larger/unresolved factors stay
 * exact and expanded. No numeric roots, fitting, or additional domain cancellation.
 */
function factorPolynomial(p: Poly): { content: Rational; factors: Poly[] } {
  p = trim([...p]);
  if (p.length === 1 && p[0].isZero()) return { content: ZERO, factors: [] };
  const denominator = p.reduce((d, c) => d / gcd(d, c.denominator) * c.denominator, BigInt(1));
  const integral = pscale(p, new Rational(denominator));
  let common = integral.reduce((g, c) => gcd(g, c.numerator), BigInt(0));
  if (integral[integral.length - 1].numerator < BigInt(0)) common = -common;
  const content = new Rational(common, denominator);
  let remaining = pscale(integral, new Rational(BigInt(1), common));
  const factors: Poly[] = [];
  // Zero roots do not require divisor enumeration and preserve multiplicities.
  while (remaining.length > 1 && remaining[0].isZero()) {
    factors.push([ZERO, ONE]); remaining = remaining.slice(1);
  }
  const divisors = (value: bigint): bigint[] | null => {
    value = abs(value);
    if (value > BigInt(1000000)) return null;
    const out: bigint[] = [];
    for (let d = BigInt(1); d * d <= value; d++) if (value % d === BigInt(0)) {
      out.push(d); if (d * d !== value) out.push(value / d);
    }
    return out.sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  };
  let budget = 1024;
  while (remaining.length > 2 && remaining.length <= 13 && budget > 0) {
    const ps = divisors(remaining[0].numerator);
    const qs = divisors(remaining[remaining.length - 1].numerator);
    if (!ps || !qs) break;
    let found = false;
    search: for (const q of qs) for (const p of ps) {
      if (gcd(p, q) !== BigInt(1)) continue;
      for (const sign of [BigInt(1), BigInt(-1)]) {
        if (budget-- <= 0) break search;
        const factor = [new Rational(sign * p), new Rational(q)];
        const [quotient, remainder] = pdivmod(remaining, factor);
        if (remainder.length === 1 && remainder[0].isZero()) {
          factors.push(factor); remaining = quotient; found = true; break search;
        }
      }
    }
    if (!found) break;
  }
  if (remaining.length > 1) factors.push(remaining);
  // Primitive integer division by primitive linear factors leaves unit content.
  // Order n first, then linear factors by leading coefficient and constant.
  factors.sort((a, b) => {
    if (a.length !== b.length) return a.length - b.length;
    if (a.length !== 2) return 0;
    if (a[0].isZero() !== b[0].isZero()) return a[0].isZero() ? -1 : 1;
    for (const i of [1, 0]) {
      if (a[i].numerator !== b[i].numerator) return a[i].numerator < b[i].numerator ? -1 : 1;
    }
    return 0;
  });
  return { content, factors };
}
function factorProductText(factors: Poly[], coefficient: bigint): string {
  let text = coefficient === BigInt(1) && factors.length ? "" : coefficient.toString();
  for (let i = 0; i < factors.length;) {
    const factor = factors[i]; let count = 1;
    while (i + count < factors.length && factors[i + count].length === factor.length
      && factor.every((c, j) => c.equals(factors[i + count][j]))) count++;
    const isN = factor.length === 2 && factor[0].isZero() && factor[1].equals(ONE);
    const raw = polynomialText(factor);
    const grouped = !isN && (factors.length > 1 || coefficient !== BigInt(1) || count > 1) ? `(${raw})` : raw;
    text += grouped + (count > 1 ? `^{${count}}` : "");
    i += count;
  }
  return text;
}
function polynomialLatex(p: Poly): string {
  const { content, factors } = factorPolynomial(p);
  if (content.isZero()) return "0";
  const text = factorProductText(factors, abs(content.numerator));
  const sign = content.numerator < BigInt(0) ? "-" : "";
  return sign + (content.denominator === BigInt(1) ? text : `\\frac{${text}}{${content.denominator}}`);
}
function pdivmod(a: Poly, b: Poly): [Poly, Poly] {
  if (b.length === 1 && b[0].isZero()) fail("DOMAIN_ERROR", "Zero symbolic denominator");
  let r = trim([...a]); const q = Array.from({ length: Math.max(1, a.length - b.length + 1) }, () => ZERO);
  while (!(r.length === 1 && r[0].isZero()) && r.length >= b.length) {
    const d = r.length - b.length, c = r[r.length - 1].div(b[b.length - 1]); q[d] = c;
    r = psub(r, [...Array.from({ length: d }, () => ZERO), ...pscale(b, c)]);
  }
  return [trim(q), r];
}
function pgcd(a: Poly, b: Poly): Poly {
  while (!(b.length === 1 && b[0].isZero())) { const r = pdivmod(a, b)[1]; a = b; b = r; }
  return pscale(a, ONE.div(a[a.length - 1]));
}
function rationalFunctionLatex(numerator: Poly, denominator: Poly): string {
  const g = pgcd(numerator, denominator);
  numerator = pdivmod(numerator, g)[0]; denominator = pdivmod(denominator, g)[0];
  const top = factorPolynomial(numerator), bottom = factorPolynomial(denominator);
  const content = top.content.div(bottom.content);
  if (content.isZero()) return "0";
  const a = factorProductText(top.factors, abs(content.numerator));
  const b = factorProductText(bottom.factors, content.denominator);
  const sign = content.numerator < BigInt(0) ? "-" : "";
  return sign + (b === "1" ? a : `\\frac{${a}}{${b}}`);
}
/** Normalize A(r+s)(r+s+c) from exact rational roots, with c=1..5. */
function telescopingQuadratic(den: Poly): { a: Rational; s: Rational; c: number } | null {
  if (den.length !== 3 || den[2].isZero()) return null;
  const [constant, linear, a] = den;
  const discriminant = linear.mul(linear).sub(rat(4).mul(a).mul(constant));
  if (discriminant.numerator <= BigInt(0)) return null;
  let root: Rational;
  try { root = discriminant.sqrt(); }
  catch (error) {
    if (error instanceof MathInputError && error.code === "IRRATIONAL_RESULT") return null;
    throw error;
  }
  const twiceA = rat(2).mul(a);
  let smaller = linear.neg().sub(root).div(twiceA);
  let larger = linear.neg().add(root).div(twiceA);
  if (a.numerator < BigInt(0)) [smaller, larger] = [larger, smaller];
  const gap = larger.sub(smaller);
  if (gap.denominator !== BigInt(1) || gap.numerator < BigInt(1) || gap.numerator > BigInt(5)) return null;
  return { a, s: larger.neg(), c: Number(gap.numerator) };
}
function shiftedLatex(symbol: string, shift: Rational): string {
  return symbol + (shift.isZero() ? "" : shift.numerator > BigInt(0) ? `+${shift.toLatex()}` : shift.toLatex());
}
export interface DeterministicClosedForm {
  simplifiedLatex: string;
  closedFormLatex: string;
  seriesType: string;
  derivationSteps: string[];
}
/** Rational polynomial degree <=6, rational a^r, or N/(A(r+s)(r+s+c)), c=1..5.
 * N,A,s are rational, A is nonzero, and c is an integer root separation.
 * Bounds must be integer-affine in n. Unsupported valid families return null;
 * malformed/domain/resource inputs throw MathInputError. Term must not use n.
 * Telescoping formulas retain the original term's pole exclusions; cancellation
 * and sample checking do not establish a universally safe induction domain.
 */
export function deterministicClosedForm(term: string, lowerExpr: string, upperExpr: string): DeterministicClosedForm | null {
  const t = compileExpression(term), l = compileExpression(lowerExpr, "bound"), u = compileExpression(upperExpr, "bound");
  const lower = affine(l), upper = affine(u);
  if (!lower || !upper || t.symbols.includes("n")) return null;
  samples(term, lowerExpr, upperExpr); // Never publish a formula for invalid samples.
  const p = extractPoly(t.ast, "r", MATH_LIMITS.polynomialDegree);
  let result: DeterministicClosedForm | null = null;
  if (p) {
    const prefixes = powerPrefixes(p.length - 1);
    let prefix: Poly = [ZERO];
    for (let k = 0; k < p.length; k++) prefix = padd(prefix, pscale(prefixes[k], p[k]));
    const combined = psub(compose(prefix, upper), compose(prefix, psub(lower, [ONE])));
    const simplifiedLatex = polynomialLatex(combined);
    const degree = p.length - 1;
    result = { simplifiedLatex, closedFormLatex: simplifiedLatex,
      seriesType: degree === 0 ? "constant" : degree === 1 ? "linear" : degree === 2 ? "quadratic" : degree === 3 ? "cubic" : "polynomial",
      derivationSteps: [
        `F(n)=${polynomialLatex(prefix)}`,
        `\\sum_{r=${polynomialText(lower)}}^{${polynomialText(upper)}}f(r)=F(${polynomialText(upper)})-F(${polynomialText(psub(lower, [ONE]))})`,
        `=${simplifiedLatex}`,
      ] };
  } else if (t.ast.type === "binary" && t.ast.op === "^" && t.ast.right.type === "symbol" && t.ast.right.name === "r" && !collectSymbols(t.ast.left).size) {
    const base = evaluateNode(t.ast.left, {});
    if (base.equals(ONE)) {
      const simplifiedLatex = polynomialLatex(padd(psub(upper, lower), [ONE]));
      result = { simplifiedLatex, closedFormLatex: simplifiedLatex, seriesType: "geometric", derivationSteps: ["1^r=1", `=${simplifiedLatex}`] };
    } else if (base.isZero()) {
      // 0^0 and negative powers are deliberately undefined in this engine.
      if (resolveBound(l, 0) <= 0 || (lower[1] || ZERO).numerator < BigInt(0)) return null;
      result = { simplifiedLatex: "0", closedFormLatex: "0", seriesType: "geometric", derivationSteps: ["0^r=0\\quad(r>0)"] };
    } else {
      const a = `\\left(${base.toLatex()}\\right)`;
      const simplifiedLatex = `\\frac{${a}^{${polynomialText(padd(upper, [ONE]))}}-${a}^{${polynomialText(lower)}}}{${base.sub(ONE).toLatex()}}`;
      result = { simplifiedLatex, closedFormLatex: simplifiedLatex, seriesType: "geometric", derivationSteps: [
        `\\sum_{r=L}^{U}a^r=\\frac{a^{U+1}-a^L}{a-1}`, `=${simplifiedLatex}`,
      ] };
    }
  } else if (t.ast.type === "binary" && t.ast.op === "/") {
    const num = extractPoly(t.ast.left, "r", 0), den = extractPoly(t.ast.right, "r", 2);
    const normalized = num?.length === 1 && den ? telescopingQuadratic(den) : null;
    if (normalized && num) {
      const { a, s, c } = normalized;
      const coefficient = num[0].div(a.mul(rat(c)));
      // Cancel identical boundary reciprocals before combining: short/empty
      // intervals can otherwise introduce an identically zero, removable pole.
      const boundaries = new Map<string, { bound: Poly; coefficient: Rational }>();
      for (let j = 0; j < c; j++) {
        for (const [bound, sign] of [[padd(lower, [s.add(rat(j))]), ONE], [padd(upper, [s.add(rat(j + 1))]), ONE.neg()]] as [Poly, Rational][]) {
          const key = bound.map(v => `${v.numerator}/${v.denominator}`).join(",");
          const prior = boundaries.get(key);
          boundaries.set(key, { bound, coefficient: (prior?.coefficient || ZERO).add(sign) });
        }
      }
      let numerator: Poly = [ZERO], denominator: Poly = [ONE];
      for (const { bound, coefficient: sign } of Array.from(boundaries.values())) {
        if (sign.isZero() || coefficient.isZero()) continue;
        numerator = padd(pmul(numerator, bound), pscale(denominator, sign));
        denominator = pmul(denominator, bound);
      }
      numerator = pscale(numerator, coefficient);
      const simplifiedLatex = rationalFunctionLatex(numerator, denominator);
      const firstFactor = shiftedLatex("r", s), secondFactor = shiftedLatex("r", s.add(rat(c)));
      result = { simplifiedLatex, closedFormLatex: simplifiedLatex, seriesType: "telescoping", derivationSteps: [
        `f(r)=\\frac{${num[0].toLatex()}}{\\left(${a.toLatex()}\\right)\\left(${firstFactor}\\right)\\left(${secondFactor}\\right)}=${coefficient.toLatex()}\\left(\\frac{1}{${firstFactor}}-\\frac{1}{${secondFactor}}\\right)`,
        `\\sum_{r=L}^{U}f(r)=${coefficient.toLatex()}\\sum_{j=0}^{${c - 1}}\\left(\\frac{1}{${shiftedLatex("L+j", s)}}-\\frac{1}{${shiftedLatex("U+1+j", s)}}\\right)`,
        `\\text{Cancel matching boundary terms before evaluation; retain original pole exclusions.}`,
        `L,U\\in\\mathbb{Z},\\quad U\\ge L-1;\\quad ${firstFactor}\\ne0,\\ ${secondFactor}\\ne0\\quad(L\\le r\\le U)`,
        `=${simplifiedLatex}`,
      ] };
    }
  }
  // Algebraic construction plus independent exact checks; never emit a bad form.
  if (result && !verifyClosedForm(result.simplifiedLatex, term, lowerExpr, upperExpr))
    fail("DOMAIN_ERROR", "Generated identity is not defined or verified on the supported sample domain");
  return result;
}

export interface RangeBlock { n: number; coefficient: number; lower: number; upper: number }
export interface RangeDecomposition { method: "direct_substitution" | "split_sum"; blocks: RangeBlock[] }
export interface UnsupportedDecomposition { method: "unsupported"; reason: string }
export type DecompositionResult = RangeDecomposition | UnsupportedDecomposition;
function matchingN(p: Poly, target: number): number | null {
  const slope = p[1] || ZERO;
  if (slope.isZero()) return null;
  const candidate = rat(target).sub(p[0]).div(slope);
  if (candidate.denominator !== BigInt(1) || candidate.numerator < BigInt(1) || candidate.numerator > BigInt(MATH_LIMITS.absoluteBound)) return null;
  return Number(candidate.numerator);
}
/** Independently checks the indicator identity at every integer interval segment,
 * including outside the target, using an exact sparse endpoint sweep.
 */
export function verifyRangeCoverage(blocks: readonly RangeBlock[], targetLower: number, targetUpper: number): boolean {
  try {
    checkInterval(targetLower, targetUpper);
    if (blocks.length > MATH_LIMITS.searchN * 2) return false;
    const changes = new Map<number, bigint>();
    const add = (at: number, c: number) => changes.set(at, (changes.get(at) || BigInt(0)) + BigInt(c));
    for (const b of blocks) {
      integer(b.n, "Block n", true);
      if (b.n === 0 || !Number.isSafeInteger(b.coefficient)) return false;
      checkInterval(b.lower, b.upper);
      if (b.upper < b.lower) continue;
      add(b.lower, b.coefficient); add(b.upper + 1, -b.coefficient);
    }
    if (targetUpper >= targetLower) { add(targetLower, -1); add(targetUpper + 1, 1); }
    let total = BigInt(0);
    for (const endpoint of Array.from(changes.keys()).sort((a, b) => a - b)) {
      total += changes.get(endpoint)!;
      if (total !== BigInt(0)) return false;
    }
    return true;
  } catch { return false; }
}
/** Part 3: only uses validated Part 1 interval blocks, never a standard formula.
 * Tries exact affine substitution, constant-lower prefix difference, then a
 * boundary graph path. Searches positive n<=2000; empty edges are omitted.
 * Failure describes a bounded search, not mathematical impossibility. No n=0
 * block is ever emitted, because this API has no formula to verify G(0)=0.
 */
export function decomposeRange(lowerExpr: string, upperExpr: string, targetLower: number, targetUpper: number): DecompositionResult {
  checkInterval(targetLower, targetUpper);
  const l = compileExpression(lowerExpr, "bound"), u = compileExpression(upperExpr, "bound");
  const lower = affine(l), upper = affine(u);
  if (!lower || !upper) return { method: "unsupported", reason: "Only exact integer-affine Part 1 bounds are supported" };
  if (targetUpper === targetLower - 1) return { method: "direct_substitution", blocks: [] };
  const blockAt = (n: number, coefficient = 1): RangeBlock | null => {
    try {
      const lo = resolveBound(l, n), hi = resolveBound(u, n);
      checkInterval(lo, hi);
      return hi >= lo ? { n, coefficient, lower: lo, upper: hi } : null;
    } catch (e) {
      if (e instanceof MathInputError && ["INVALID_INTERVAL", "RESOURCE_LIMIT"].includes(e.code)) return null;
      throw e;
    }
  };
  const candidates = new Set<number>([1]);
  const nl = matchingN(lower, targetLower), nu = matchingN(upper, targetUpper);
  if (nl !== null) candidates.add(nl); if (nu !== null) candidates.add(nu);
  for (const n of Array.from(candidates)) {
    const b = blockAt(n);
    if (b && b.lower === targetLower && b.upper === targetUpper && verifyRangeCoverage([b], targetLower, targetUpper))
      return { method: "direct_substitution", blocks: [b] };
  }
  if (lower.length === 1 && targetLower >= Number(lower[0].numerator)) {
    const nHigh = matchingN(upper, targetUpper), nLow = matchingN(upper, targetLower - 1);
    if (nHigh !== null) {
      const high = blockAt(nHigh), low = nLow === null ? null : blockAt(nLow, -1);
      const blocks = [high, low].filter((b): b is RangeBlock => b !== null);
      if (verifyRangeCoverage(blocks, targetLower, targetUpper)) return { method: "split_sum", blocks };
    }
  }
  type Edge = { to: number; block: RangeBlock };
  const graph = new Map<number, Edge[]>();
  const edge = (from: number, to: number, block: RangeBlock) => {
    if (!graph.has(from)) graph.set(from, []);
    graph.get(from)!.push({ to, block });
  };
  for (let n = 1; n <= MATH_LIMITS.searchN; n++) {
    const b = blockAt(n); if (!b) continue;
    edge(b.lower, b.upper + 1, b);
    edge(b.upper + 1, b.lower, { ...b, coefficient: -1 });
  }
  const end = targetUpper + 1;
  const queue = [targetLower];
  const previous = new Map<number, { from: number; block: RangeBlock }>();
  const seen = new Set<number>(queue);
  for (let i = 0; i < queue.length && !seen.has(end); i++) {
    const from = queue[i];
    for (const e of graph.get(from) || []) {
      if (seen.has(e.to)) continue;
      seen.add(e.to); previous.set(e.to, { from, block: e.block }); queue.push(e.to);
    }
  }
  if (seen.has(end)) {
    const blocks: RangeBlock[] = [];
    for (let at = end; at !== targetLower;) {
      const step = previous.get(at)!; blocks.push(step.block); at = step.from;
    }
    blocks.reverse();
    if (verifyRangeCoverage(blocks, targetLower, targetUpper)) return { method: "split_sum", blocks };
  }
  return { method: "unsupported", reason: "No decomposition found within supported search (positive n <= 2000); this is not a claim of mathematical impossibility" };
}
