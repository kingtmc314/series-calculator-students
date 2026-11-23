/**
 * HKDSE M2 induction, with no LLM or floating-point symbolic checks.
 * A sample check is only a preliminary guard. Acceptance additionally requires
 * an exact base case, a globally safe domain, and the exact boundary recurrence.
 * Unsupported syntax/families/domains fail closed with null.
 */
import type { InductionProof } from "../client/src/lib/seriesTypes";
import {
  compileExpression,
  latexToExpression,
  Rational,
  verifyClosedForm,
  type ExpressionNode,
} from "./seriesMath";

export interface InductionProofInput {
  lower: string;
  upper: string;
  term: string;
  closedForm: string;
  lang?: string;
}

const Z = new Rational(BigInt(0)),
  O = new Rational(BigInt(1));
const rat = (n: number | bigint) => new Rational(BigInt(n));
const abs = (n: bigint) => (n < BigInt(0) ? -n : n);
function gcd(a: bigint, b: bigint): bigint {
  a = abs(a);
  b = abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}
const lcm = (a: bigint, b: bigint) => (a / gcd(a, b)) * b;
function unsupported(): never {
  throw new Error("Unsupported exact induction proof");
}

// Low-degree-first univariate polynomials over Q.
type Poly = Rational[];
function trim(p: Poly): Poly {
  while (p.length > 1 && p[p.length - 1].isZero()) p.pop();
  return p;
}
const zero = (p: Poly) => p.length === 1 && p[0].isZero();
function add(a: Poly, b: Poly): Poly {
  return trim(
    Array.from({ length: Math.max(a.length, b.length) }, (_, i) =>
      (a[i] || Z).add(b[i] || Z)
    )
  );
}
const scale = (p: Poly, q: Rational) => trim(p.map(c => c.mul(q)));
const sub = (a: Poly, b: Poly) => add(a, scale(b, O.neg()));
function mul(a: Poly, b: Poly): Poly {
  if (a.length + b.length > 50) unsupported();
  const p = Array.from({ length: a.length + b.length - 1 }, () => Z);
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++) p[i + j] = p[i + j].add(a[i].mul(b[j]));
  return trim(p);
}
function power(p: Poly, n: number): Poly {
  if (n < 0 || n > 24) unsupported();
  let out = [O];
  for (let i = 0; i < n; i++) out = mul(out, p);
  return out;
}
function divmod(a: Poly, b: Poly): [Poly, Poly] {
  if (zero(b)) unsupported();
  let r = trim([...a]);
  const q = Array.from(
    { length: Math.max(1, a.length - b.length + 1) },
    () => Z
  );
  while (!zero(r) && r.length >= b.length) {
    const d = r.length - b.length,
      c = r[r.length - 1].div(b[b.length - 1]);
    q[d] = q[d].add(c);
    r = sub(r, [...Array.from({ length: d }, () => Z), ...scale(b, c)]);
  }
  return [trim(q), r];
}
function divide(a: Poly, b: Poly): Poly {
  const [q, r] = divmod(a, b);
  if (!zero(r)) unsupported();
  return q;
}
function pgcd(a: Poly, b: Poly): Poly {
  while (!zero(b)) [a, b] = [b, divmod(a, b)[1]];
  return zero(a) ? [O] : scale(a, O.div(a[a.length - 1]));
}
function compose(p: Poly, q: Poly): Poly {
  let out = [Z];
  for (let i = p.length - 1; i >= 0; i--) out = add(mul(out, q), [p[i]]);
  return out;
}
function value(p: Poly, x: Rational): Rational {
  let out = Z;
  for (let i = p.length - 1; i >= 0; i--) out = out.mul(x).add(p[i]);
  return out;
}
function constant(node: ExpressionNode): Rational | null {
  switch (node.type) {
    case "number":
      return node.value;
    case "symbol":
      return null;
    case "unary": {
      const a = constant(node.arg);
      return a && (node.op === "-" ? a.neg() : a);
    }
    case "sqrt": {
      const a = constant(node.arg);
      return a && a.sqrt();
    }
    case "binary": {
      const a = constant(node.left),
        b = constant(node.right);
      if (!a || !b) return null;
      return node.op === "+"
        ? a.add(b)
        : node.op === "-"
          ? a.sub(b)
          : node.op === "*"
            ? a.mul(b)
            : node.op === "/"
              ? a.div(b)
              : a.pow(b);
    }
  }
}
function polynomial(node: ExpressionNode, variable: "r" | "n"): Poly | null {
  const c = constant(node);
  if (c) return [c];
  if (node.type === "symbol") return node.name === variable ? [Z, O] : null;
  if (node.type === "unary") {
    const p = polynomial(node.arg, variable);
    return p && scale(p, node.op === "-" ? O.neg() : O);
  }
  if (node.type !== "binary") return null;
  const a = polynomial(node.left, variable),
    b = polynomial(node.right, variable);
  if (!a || !b) return null;
  switch (node.op) {
    case "+":
      return add(a, b);
    case "-":
      return sub(a, b);
    case "*":
      return mul(a, b);
    case "/":
      return b.length === 1 ? scale(a, O.div(b[0])) : null;
    case "^":
      return b.length === 1 &&
        b[0].denominator === BigInt(1) &&
        b[0].numerator >= BigInt(0) &&
        b[0].numerator <= BigInt(24)
        ? power(a, Number(b[0].numerator))
        : null;
  }
}
function affine(node: ExpressionNode, variable: "r" | "n"): Poly {
  const p = polynomial(node, variable);
  if (!p || p.length > 2 || p.some(c => c.denominator !== BigInt(1)))
    unsupported();
  return p;
}

// Exact exponential-polynomials: sum_j p_j(k) q^j, q = a^k.
// Only one positive rational base is allowed. Denominators are polynomials in k.
type ExpPoly = Map<number, Poly>;
interface RF {
  num: ExpPoly;
  den: Poly;
}
const ep = (p: Poly): ExpPoly => (zero(p) ? new Map() : new Map([[0, p]]));
function eadd(a: ExpPoly, b: ExpPoly): ExpPoly {
  const out = new Map(a);
  for (const [j, p] of Array.from(b)) {
    const next = add(out.get(j) || [Z], p);
    if (zero(next)) out.delete(j);
    else out.set(j, next);
  }
  if (out.size > 64) unsupported();
  return out;
}
function escale(a: ExpPoly, p: Poly): ExpPoly {
  const out = new Map<number, Poly>();
  for (const [j, q] of Array.from(a)) {
    const next = mul(q, p);
    if (!zero(next)) out.set(j, next);
  }
  return out;
}
function emul(a: ExpPoly, b: ExpPoly): ExpPoly {
  let out: ExpPoly = new Map();
  for (const [i, p] of Array.from(a))
    for (const [j, q] of Array.from(b)) {
      if (Math.abs(i + j) > 100) unsupported();
      out = eadd(out, new Map([[i + j, mul(p, q)]]));
    }
  return out;
}
function normalize(f: RF): RF {
  if (zero(f.den)) unsupported();
  if (!f.num.size) return { num: new Map(), den: [O] };
  let g = f.den;
  for (const p of Array.from(f.num.values())) g = pgcd(g, p);
  let num = new Map(Array.from(f.num).map(([j, p]) => [j, divide(p, g)])),
    den = divide(f.den, g);
  const coefficients = [...den, ...Array.from(num.values()).flat()];
  let d = coefficients.reduce((a, c) => lcm(a, c.denominator), BigInt(1));
  const content = coefficients.reduce(
    (a, c) => gcd(a, c.numerator * (d / c.denominator)),
    BigInt(0)
  );
  if (den[den.length - 1].numerator < BigInt(0)) d = -d;
  const s = new Rational(d, content || BigInt(1));
  num = new Map(Array.from(num).map(([j, p]) => [j, scale(p, s)]));
  den = scale(den, s);
  return { num, den };
}
const rf = (p: Poly): RF => normalize({ num: ep(p), den: [O] });
function radd(a: RF, b: RF): RF {
  return normalize({
    num: eadd(escale(a.num, b.den), escale(b.num, a.den)),
    den: mul(a.den, b.den),
  });
}
function rneg(a: RF): RF {
  return { num: escale(a.num, [O.neg()]), den: a.den };
}
function rmul(a: RF, b: RF): RF {
  return normalize({ num: emul(a.num, b.num), den: mul(a.den, b.den) });
}
function same(a: RF, b: RF): boolean {
  return (
    eadd(escale(a.num, b.den), escale(b.num, scale(a.den, O.neg()))).size === 0
  );
}
function rpower(a: RF, n: number): RF {
  if (Math.abs(n) > 24) unsupported();
  if (n < 0) {
    if (a.num.size !== 1 || !a.num.has(0)) unsupported();
    a = { num: ep(a.den), den: a.num.get(0)! };
  }
  let out = rf([O]);
  for (let i = 0; i < Math.abs(n); i++) out = rmul(out, a);
  return out;
}
function discoverBase(nodes: ExpressionNode[]): Rational | null {
  let base: Rational | null = null;
  function walk(node: ExpressionNode) {
    if (node.type === "binary") {
      if (node.op === "^" && !constant(node.right)) {
        const a = constant(node.left);
        if (!a || a.numerator <= BigInt(0)) unsupported();
        if (!a.equals(O)) {
          if (base && !a.equals(base)) unsupported();
          base = a;
        }
      }
      walk(node.left);
      walk(node.right);
    } else if (node.type === "unary" || node.type === "sqrt") walk(node.arg);
  }
  nodes.forEach(walk);
  return base;
}
interface Context {
  variable: "r" | "n";
  replacement: Poly;
  minimum: number;
  base: Rational | null;
}
/** Sufficient global nonzero certificate: after x=minimum+t all coefficients
 * have one sign and the constant is strictly nonzero. t>=0. No root sampling. */
function safeDenominator(p: Poly, minimum: number): boolean {
  const shifted = compose(p, [rat(minimum), O]);
  if (shifted[0].isZero()) return false;
  const sign = shifted[0].numerator > BigInt(0);
  return shifted.every(c => c.isZero() || c.numerator > BigInt(0) === sign);
}
function symbolic(node: ExpressionNode, ctx: Context): RF {
  const c = constant(node);
  if (c) return rf([c]);
  switch (node.type) {
    case "number":
      return rf([node.value]);
    case "symbol":
      if (node.name !== ctx.variable) unsupported();
      return rf(ctx.replacement);
    case "sqrt":
      unsupported();
    case "unary": {
      const a = symbolic(node.arg, ctx);
      return node.op === "-" ? rneg(a) : a;
    }
    case "binary": {
      if (node.op === "^") {
        const exponent = constant(node.right);
        if (exponent) {
          if (exponent.denominator !== BigInt(1)) unsupported();
          const a = symbolic(node.left, ctx),
            n = Number(exponent.numerator);
          if (
            n < 0 &&
            (a.num.size !== 1 ||
              !a.num.has(0) ||
              !safeDenominator(a.num.get(0)!, ctx.minimum))
          )
            unsupported();
          return rpower(a, n);
        }
        const a = constant(node.left),
          p = affine(node.right, ctx.variable);
        if (!a || a.numerator <= BigInt(0)) unsupported();
        if (a.equals(O)) return rf([O]);
        if (!ctx.base || !a.equals(ctx.base)) unsupported();
        const e = compose(p, ctx.replacement),
          j = Number((e[1] || Z).numerator);
        if (Math.abs(j) > 24) unsupported();
        return normalize({ num: new Map([[j, [a.pow(e[0])]]]), den: [O] });
      }
      const a = symbolic(node.left, ctx),
        b = symbolic(node.right, ctx);
      switch (node.op) {
        case "+":
          return radd(a, b);
        case "-":
          return radd(a, rneg(b));
        case "*":
          return rmul(a, b);
        case "/": {
          if (
            b.num.size !== 1 ||
            !b.num.has(0) ||
            !safeDenominator(b.num.get(0)!, ctx.minimum)
          )
            unsupported();
          return normalize({
            num: escale(a.num, b.den),
            den: mul(a.den, b.num.get(0)!),
          });
        }
      }
    }
  }
}

function polyTex(p: Poly, variable = "k"): string {
  let out = "";
  for (let i = p.length - 1; i >= 0; i--) {
    const c = p[i];
    if (c.isZero()) continue;
    const sign = c.numerator < BigInt(0) ? "-" : out ? "+" : "";
    const a = c.numerator < BigInt(0) ? c.neg() : c;
    const sym = i === 0 ? "" : i === 1 ? variable : `${variable}^{${i}}`;
    out +=
      sign +
      (sym && a.equals(O) ? "" : a.toLatex()) +
      (sym && a.denominator !== BigInt(1) ? "\\cdot " : "") +
      sym;
  }
  return out || "0";
}
const bracket = (s: string) => `\\left(${s}\\right)`;
function factoredTex(p: Poly): string {
  if (p.length < 3 || zero(p)) return polyTex(p);
  let remainder = [...p];
  const factors: string[] = [];
  // Exact rational-root division; this is display-only, never identity evidence.
  const candidates: Array<[number, number]> = [[0, 1]];
  for (let b = 1; b <= 8; b++)
    for (let a = -12; a <= 12; a++) {
      if (a && gcd(BigInt(a), BigInt(b)) === BigInt(1)) candidates.push([a, b]);
    }
  for (const [a, b] of candidates) {
    while (
      remainder.length > 1 &&
      value(remainder, new Rational(BigInt(a), BigInt(b))).isZero()
    ) {
      const divisor = [rat(-a), rat(b)];
      remainder = divide(remainder, divisor);
      factors.push(polyTex(divisor));
    }
  }
  if (!factors.length) return polyTex(p);
  const head =
    remainder.length === 1 && remainder[0].equals(O)
      ? ""
      : remainder.length === 1
        ? polyTex(remainder)
        : bracket(polyTex(remainder));
  return head + factors.map(bracket).join("");
}
function expTex(p: ExpPoly, base: Rational | null, factor = false): string {
  let out = "";
  for (const [j, c] of Array.from(p).sort(([a], [b]) => b - a)) {
    if (!j) {
      const text = factor ? factoredTex(c) : polyTex(c);
      out += (out && !text.startsWith("-") ? "+" : "") + text;
      continue;
    }
    if (!base) unsupported();
    const b =
      base.denominator === BigInt(1) ? base.toLatex() : bracket(base.toLatex());
    const exponent = polyTex([Z, rat(j)]);
    const pow = `${b}^{${exponent}}`;
    const negative = c.length === 1 && c[0].numerator < BigInt(0);
    if (c.length === 1) {
      const a = negative ? c[0].neg() : c[0];
      out +=
        (negative ? "-" : out ? "+" : "") +
        (a.equals(O) ? "" : `${a.toLatex()}\\cdot `) +
        pow;
    } else
      out +=
        (out ? "+" : "") +
        bracket(factor ? factoredTex(c) : polyTex(c)) +
        `\\cdot ${pow}`;
  }
  return out || "0";
}
function fractionTex(
  p: ExpPoly,
  d: Poly,
  base: Rational | null,
  factor = false
): string {
  const numerator = expTex(p, base, factor),
    denominator = factor ? factoredTex(d) : polyTex(d);
  return d.length === 1 && d[0].equals(O)
    ? numerator
    : `\\frac{${numerator}}{${denominator}}`;
}
function rfTex(f: RF, base: Rational | null, factor = false): string {
  return fractionTex(f.num, f.den, base, factor);
}

/** Render only validated AST nodes. All rational literals are reduced, every
 * exponent is braced, and substituted compound variables are parenthesized. */
function nodeTex(
  node: ExpressionNode,
  variable: "r" | "n",
  replacement: Poly,
  displayVariable: string
): string {
  const c = constant(node);
  if (c) return c.toLatex();
  const linear = polynomial(node, variable);
  if (
    linear &&
    linear.length <= 2 &&
    (node.type === "symbol" ||
      node.type === "unary" ||
      (node.type === "binary" && (node.op === "+" || node.op === "-")))
  )
    return polyTex(compose(linear, replacement), displayVariable);
  switch (node.type) {
    case "number":
      return node.value.toLatex();
    case "symbol":
      return node.name === variable
        ? polyTex(replacement, displayVariable)
        : node.name;
    case "sqrt":
      return `\\sqrt{${nodeTex(node.arg, variable, replacement, displayVariable)}}`;
    case "unary":
      return (
        (node.op === "-" ? "-" : "") +
        bracket(nodeTex(node.arg, variable, replacement, displayVariable))
      );
    case "binary": {
      const a = nodeTex(node.left, variable, replacement, displayVariable),
        b = nodeTex(node.right, variable, replacement, displayVariable);
      if (node.op === "/") return `\\frac{${a}}{${b}}`;
      if (node.op === "^") return `${bracket(a)}^{${b}}`;
      if (node.op === "*") return `${bracket(a)}\\cdot ${bracket(b)}`;
      return `${bracket(a)}${node.op}${bracket(b)}`;
    }
  }
}
function commonDenominator(parts: RF[]): Poly {
  let d: Poly = [O];
  for (const f of parts) d = divide(mul(d, f.den), pgcd(d, f.den));
  // Clear all rational coefficients in D and in each multiplier D/den_i.
  const coefficients = [...d, ...parts.flatMap(f => divide(d, f.den))];
  const s = coefficients.reduce((a, c) => lcm(a, c.denominator), BigInt(1));
  return scale(d, rat(s));
}
function commonLine(
  parts: RF[],
  base: Rational | null
): { common: string; expanded: string; normalized: RF } {
  const den = commonDenominator(parts);
  let num: ExpPoly = new Map();
  const summands: string[] = [];
  for (const f of parts) {
    const multiplier = divide(den, f.den);
    num = eadd(num, escale(f.num, multiplier));
    const a = expTex(f.num, base, true);
    summands.push(
      multiplier.length === 1 && multiplier[0].equals(O)
        ? bracket(a)
        : `${bracket(a)}${bracket(factoredTex(multiplier))}`
    );
  }
  const common =
    den.length === 1 && den[0].equals(O)
      ? summands.join("+")
      : `\\frac{${summands.join("+")}}{${factoredTex(den)}}`;
  return {
    common,
    expanded: fractionTex(num, den, base),
    normalized: normalize({ num, den }),
  };
}

/** Returns a complete proof or null. Bounds: integer-affine, slopes 0..6,
 * nondecreasing interval length; n starts at the first nonempty positive index
 * (<=2000). Terms cannot depend on n. Rational-polynomial identities and a
 * single positive rational geometric base with affine integer exponents are
 * supported when the global denominator certificate succeeds. */
export function buildInductionProof(
  input: InductionProofInput
): InductionProof | null {
  try {
    const t = compileExpression(input.term, "term");
    if (t.symbols.includes("n")) return null;
    const l = compileExpression(input.lower, "bound"),
      u = compileExpression(input.upper, "bound");
    const g = compileExpression(latexToExpression(input.closedForm), "formula");
    const lower = affine(l.ast, "n"),
      upper = affine(u.ast, "n");
    const ls = lower[1] || Z,
      us = upper[1] || Z;
    if (
      ls.numerator < BigInt(0) ||
      us.numerator < ls.numerator ||
      ls.numerator > BigInt(6) ||
      us.numerator > BigInt(6)
    )
      return null;
    let baseCaseN = 1;
    while (
      baseCaseN <= 2000 &&
      value(upper, rat(baseCaseN)).numerator <
        value(lower, rat(baseCaseN)).numerator
    )
      baseCaseN++;
    if (baseCaseN > 2000) return null;
    const lo = Number(value(lower, rat(baseCaseN)).numerator),
      hi = Number(value(upper, rat(baseCaseN)).numerator);
    if (
      !Number.isSafeInteger(lo) ||
      !Number.isSafeInteger(hi) ||
      hi - lo > 10000
    )
      return null;
    const base = discoverBase([t.ast, g.ast]);
    const termCtx: Context = {
      variable: "r",
      replacement: [Z, O],
      minimum: lo,
      base,
    };
    // Validate original term denominators before cancellation. The union of
    // future intervals is contained in r>=lo because the lower slope is >=0.
    symbolic(t.ast, termCtx);
    const formulaCtx: Context = {
      variable: "n",
      replacement: [Z, O],
      minimum: baseCaseN,
      base,
    };
    const current = symbolic(g.ast, formulaCtx);
    // Check original formula domain for all n>=base, then perform substitution
    // without reusing an incorrect lower-bound certificate on the k variable.
    const next = symbolic(g.ast, { ...formulaCtx, replacement: [O, O] });
    // Independent exact finite guard, NOT the mathematical proof.
    if (
      !verifyClosedForm(input.closedForm, input.term, input.lower, input.upper)
    )
      return null;
    let sum = Z;
    const evaluated: string[] = [];
    for (let r = lo; r <= hi; r++) {
      const a = t.evaluateExact({ r });
      sum = sum.add(a);
      if (evaluated.length < 12) evaluated.push(a.toLatex());
    }
    const rhs = g.evaluateExact({ n: baseCaseN });
    if (!sum.equals(rhs)) return null;
    const changes: Array<{ sign: 1 | -1; at: Poly; exact: RF; latex: string }> =
      [];
    // New upper terms U(k)+1,...,U(k+1); removed lower terms
    // L(k),...,L(k+1)-1. Never assume merely one (k+1)-th term.
    for (let j = 1; j <= Number(us.numerator); j++) {
      const at = add(upper, [rat(j)]);
      changes.push({
        sign: 1,
        at,
        exact: symbolic(t.ast, {
          ...termCtx,
          replacement: at,
          minimum: baseCaseN,
        }),
        latex: nodeTex(t.ast, "r", at, "k"),
      });
    }
    for (let j = 0; j < Number(ls.numerator); j++) {
      const at = add(lower, [rat(j)]);
      changes.push({
        sign: -1,
        at,
        exact: symbolic(t.ast, {
          ...termCtx,
          replacement: at,
          minimum: baseCaseN,
        }),
        latex: nodeTex(t.ast, "r", at, "k"),
      });
    }
    const parts = [
      current,
      ...changes.map(c => (c.sign === 1 ? c.exact : rneg(c.exact))),
    ];
    const recurrence = parts.reduce(radd, rf([Z]));
    if (!same(recurrence, next)) return null; // Exact coefficient equality, no tolerance.
    const sumTex = (a: Poly, b: Poly, variable: string) =>
      `\\sum_{r=${polyTex(a, variable)}}^{${polyTex(b, variable)}} ${nodeTex(t.ast, "r", [Z, O], "r")}`;
    const sumN = sumTex(lower, upper, "n");
    const sumK = sumTex(lower, upper, "k");
    const sumNext = sumTex(compose(lower, [O, O]), compose(upper, [O, O]), "k");
    const gN = nodeTex(g.ast, "n", [Z, O], "n"),
      gK = nodeTex(g.ast, "n", [Z, O], "k"),
      gNext = nodeTex(g.ast, "n", [O, O], "k");
    const suffix = changes
      .map(c => ` ${c.sign === 1 ? "+" : "-"} ${bracket(c.latex)}`)
      .join("");
    const algebra = commonLine(parts, base);
    const lines = [
      sumNext,
      `${sumK}${suffix}`,
      `${gK}${suffix}`,
      algebra.common,
      algebra.expanded,
      rfTex(algebra.normalized, base, true),
      gNext,
    ];
    // Preserve split/hypothesis steps; remove only redundant algebra display lines.
    const compact = lines.filter((line, i) => i < 3 || line !== lines[i - 1]);
    const chinese = input.lang === "zh";
    const chain = `\\begin{aligned}\\text{${chinese ? "左方" : "L.H.S."}}\\; P(k+1) &= ${compact.join(" \\\\ &= ")}\\end{aligned}`;
    const lhsNumeric =
      hi - lo < 12
        ? evaluated.map(bracket).join("+")
        : sumTex([rat(lo)], [rat(hi)], "r");
    return {
      propositionLatex: `P(n):\\quad ${sumN}=${gN},\\quad n\\in\\mathbb{Z},\\ n\\ge ${baseCaseN}`,
      baseCaseN,
      baseCaseLHSLatex: `\\text{${chinese ? "當" : "When"}}\\ n=${baseCaseN}:\\quad ${sumTex([rat(lo)], [rat(hi)], "r")}=${lhsNumeric}=${sum.toLatex()}`,
      baseCaseRHSLatex: `${nodeTex(g.ast, "n", [rat(baseCaseN)], "n")}=${rhs.toLatex()}`,
      baseCaseVerified: true,
      hypothesisLatex: `\\text{${chinese ? "假設" : "Assume"}}\\ P(k)\\text{${chinese ? "成立" : " is true"}},\\quad k\\in\\mathbb{Z},\\ k\\ge ${baseCaseN}:\\quad ${sumK}=${gK}`,
      inductiveStepGoalLatex: `${sumNext}=${gNext}`,
      inductiveStepLHSLatex: sumNext,
      inductiveStepRHSLatex: gNext,
      inductiveStepWorkingLines: [chain],
      conclusionLatex: `\\therefore P(k+1)\\text{${chinese ? "成立。由數學歸納法，" : " is true. By mathematical induction,"}}\\quad P(n)\\text{${chinese ? "對所有整數" : " holds for all integers"}}\\ n\\ge ${baseCaseN}.`,
    };
  } catch {
    return null;
  }
}
