import {
  compileExpression,
  latexToExpression,
  Rational,
  type ExpressionNode,
} from "./seriesMath";

/** Numeric stages for a VERIFIED Part 1 formula. Every stage is an exact identity;
 * this is presentation only, never an AI-generated arithmetic explanation. */
export function substitutionStages(latex: string, n: number): string[] {
  const compiled = compileExpression(latexToExpression(latex), "formula");
  compiled.evaluateExact({ n }); // validates n/domain/resources first
  const value = (node: ExpressionNode): Rational => {
    switch (node.type) {
      case "number":
        return node.value;
      case "symbol":
        return new Rational(BigInt(n));
      case "unary":
        return node.op === "-" ? value(node.arg).neg() : value(node.arg);
      case "sqrt":
        return value(node.arg).sqrt();
      case "binary": {
        const a = value(node.left),
          b = value(node.right);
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
  };
  const groupedValue = (node: ExpressionNode): string => {
    const result = value(node);
    const text = result.toLatex();
    return result.numerator < BigInt(0) ? `\\left(${text}\\right)` : text;
  };
  const factors = (node: ExpressionNode): ExpressionNode[] =>
    node.type === "binary" && node.op === "*"
      ? [...factors(node.left), ...factors(node.right)]
      : [node];
  const product = (node: ExpressionNode): string =>
    factors(node).map(groupedValue).join("\\cdot ");
  const expand = (node: ExpressionNode, combineProducts: boolean): string => {
    if (node.type === "binary") {
      if (node.op === "/")
        return `\\frac{${combineProducts ? value(node.left).toLatex() : product(node.left)}}{${combineProducts ? value(node.right).toLatex() : product(node.right)}}`;
      if (node.op === "*")
        return combineProducts ? value(node).toLatex() : product(node);
      if (node.op === "+" || node.op === "-")
        return `\\left(${expand(node.left, combineProducts)}${node.op}${expand(node.right, combineProducts)}\\right)`;
    }
    return value(node).toLatex();
  };
  return Array.from(
    new Set([expand(compiled.ast, false), expand(compiled.ast, true)])
  );
}
