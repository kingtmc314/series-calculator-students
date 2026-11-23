// Pure, browser-safe arithmetic module: no Node APIs, credentials or AI imports.
import { expressionToLatex } from "../../../server/seriesMath";

// Frontend result contracts mirror the tRPC outputs.
export interface SeriesResult {
  sumLatex: string;
  closedFormLatex: string;
  simplifiedLatex: string;
  seriesType: string;
  isValid: boolean;
  errorMsg?: string;
  sampleValues?: number[];
  sampleExactLatex?: string[];
  verificationNs?: number[];
  verification?: "deterministic" | "sample_checked";
  derivationSteps?: string[];
}

export interface InductionProof {
  propositionLatex: string;
  baseCaseN: number;
  baseCaseLHSLatex: string;
  baseCaseRHSLatex: string;
  baseCaseVerified: boolean;
  hypothesisLatex: string;
  inductiveStepGoalLatex: string;
  inductiveStepLHSLatex: string;
  inductiveStepRHSLatex: string;
  inductiveStepWorkingLines: string[];
  conclusionLatex: string;
  errorMsg?: string;
}

export interface NumericResult {
  sumLatex: string;
  exactLatex: string;
  decimalValue: number | null;
  usedClosedForm: boolean;
  stepsLatex: string[];
  method?: string;
  supported?: boolean;
  errorMsg?: string;
  decomposition?: Array<{
    n: number;
    coefficient: number;
    lower: number;
    upper: number;
  }>;
}

/** Preview only: authoritative mathematical LaTeX is generated on the server. */
export function termToLatexPreview(expr: string): string {
  if (!expr) return "";
  try {
    return expressionToLatex(expr);
  } catch {
    // Incomplete typing must not display a mathematically different expression.
    return "\\text{…}";
  }
}
