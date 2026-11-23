import type {
  SeriesResult,
  NumericResult,
  InductionProof,
} from "./seriesTypes";
import type { Lang } from "./i18n";

export type PresentedSeries = SeriesResult & {
  verification?: "deterministic" | "sample_checked";
  sampleExactLatex?: string[];
  verificationNs?: number[];
  derivationSteps?: string[];
};
export type PresentedNumeric = NumericResult & {
  errorMsg?: string;
  supported?: boolean;
  decomposition?: Array<{
    n: number;
    coefficient: number;
    lower: number;
    upper: number;
  }>;
};
export type PresentedProof = InductionProof & { errorMsg?: string };

const errors: Record<string, [string, string]> = {
  invalid: [
    "Check the expression and both limits. Use r as the summation variable.",
    "請檢查表達式及上下限，並以 r 作為求和變數。",
  ],
  invalid_input: [
    "Check the expression and both limits. Use r as the summation variable.",
    "請檢查表達式及上下限，並以 r 作為求和變數。",
  ],
  non_finite_term: [
    "A term is undefined or not finite in this range. Check for division by zero and the expression’s domain.",
    "此範圍內有通項未定義或不是有限值，請檢查分母是否為零及表達式的定義域。",
  ],
  formula_verification_failed: [
    "The proposed formula did not pass verification. No formula has been saved; try another supported expression.",
    "所推導的公式未通過驗證，因此未儲存公式。請嘗試另一個受支援的表達式。",
  ],
  unsupported_range: [
    "No verified decomposition of this range was found using the Part 1 formula within the supported search. No unrelated formula has been substituted. Try a matching range, or derive a prefix sum in Part 1.",
    "在支援的搜尋範圍內，未能用第一部分公式找到通過驗證的區間分拆，因此不會套用其他公式。請嘗試吻合的範圍，或在第一部分推導從固定下限開始的級數。",
  ],
  unsupported_exact_result: [
    "Exact evaluation currently supports rational results. This input requires an unsupported irrational value; no rounded decimal is presented as exact.",
    "精確運算目前支援有理數結果。此輸入涉及暫未支援的無理數值，因此不會把四捨五入的小數當作精確答案。",
  ],
  formula_mismatch: [
    "This formula does not match the current series. Recalculate Part 1 for this term, or evaluate without reusing it.",
    "此公式與目前級數不符。請用此通項重新計算第一部分，或不重用公式進行求值。",
  ],
  term_depends_on_n: [
    "This operation requires a term independent of n. Use r in the term and n only in the limit.",
    "此操作要求通項不含 n。請在通項使用 r，僅在上限使用 n。",
  ],
  computation_failed: [
    "The calculation could not be completed. Check the inputs and try again.",
    "未能完成計算。請檢查輸入後重試。",
  ],
  proof_verification_failed: [
    "The proof did not pass verification. It is not shown as a valid proof; check the formula and range.",
    "證明未通過驗證，因此不會當作有效證明顯示。請檢查公式及範圍。",
  ],
  invalid_range: [
    "Use safe integer limits with the lower limit no greater than the upper limit.",
    "請使用安全範圍內的整數上下限，且下限不可大於上限。",
  ],
  resource_limit: [
    "This calculation exceeds the supported complexity or range. Try a smaller range or simpler term.",
    "此計算超出支援的複雜度或範圍。請縮小範圍或簡化通項。",
  ],
};
export function friendlyError(code: string | undefined, lang: Lang): string {
  return (errors[code ?? "computation_failed"] ?? errors.computation_failed)[
    lang === "zh" ? 1 : 0
  ];
}
export function validSeries(
  result: PresentedSeries | null
): result is PresentedSeries {
  return (
    !!result?.isValid &&
    !result.errorMsg &&
    !!result.sumLatex?.trim() &&
    !!result.simplifiedLatex?.trim()
  );
}
export function validNumeric(
  result: PresentedNumeric | null
): result is PresentedNumeric {
  return (
    !!result &&
    result.supported !== false &&
    !result.errorMsg &&
    !!result.sumLatex?.trim() &&
    !!result.exactLatex?.trim() &&
    (result.decimalValue === null || Number.isFinite(result.decimalValue))
  );
}
export function validProof(
  result: PresentedProof | null
): result is PresentedProof {
  return (
    !!result &&
    !result.errorMsg &&
    result.baseCaseVerified &&
    !!result.propositionLatex?.trim() &&
    !!result.hypothesisLatex?.trim() &&
    !!result.inductiveStepGoalLatex?.trim() &&
    !!result.conclusionLatex?.trim() &&
    !!result.inductiveStepWorkingLines?.some(line => line.trim())
  );
}
