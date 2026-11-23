// ============================================================
// i18n — Bilingual (English / Traditional Chinese) translations
// Design: Dark Academic / Chalkboard
// ============================================================

export type Lang = "en" | "zh";

export const translations = {
  en: {
    // ── Nav ──────────────────────────────────────────────────
    appTitle: "Series Calculator",
    appSubtitle: "HKDSE M2 · For Students",
    navPart1: "Closed-Form",
    navPart2: "Induction Proof",
    navPart3: "Numeric Evaluator",
    langToggle: "中文",

    // ── Part 1 ───────────────────────────────────────────────
    part1Title: "Part 1 — Closed-Form Derivation",
    part1Desc:
      "Enter the limits and a term in r. Supported polynomial, rational and geometric series are evaluated with exact rational arithmetic. Unsupported inputs are clearly flagged, not shown as answers.",
    lowerLimit: "Lower Limit",
    upperLimit: "Upper Limit",
    generalTerm: "General Term",
    lowerLimitHint: "e.g. 1, 0, or a constant",
    upperLimitHint: "e.g. n, 2n, or a number",
    generalTermHint: "e.g. r, r^2, r*(r+1), 1/(r*(r+1))",
    calculate: "Calculate",
    result: "Result",
    closedForm: "Closed-Form",
    simplifiedResult: "Simplified Result",
    calculating: "Calculating…",
    errorInvalid: "Invalid input. Please check your expression.",
    errorUnsupported:
      "This series type is not yet supported. Try a polynomial in r.",
    copyTerm: "Copy General Term to Part 3",
    copied: "Copied!",
    exampleLabel: "Examples",
    examples: [
      { label: "Sum of r", lower: "1", upper: "n", term: "r" },
      { label: "Sum of r²", lower: "1", upper: "n", term: "r^2" },
      { label: "Sum of r³", lower: "1", upper: "n", term: "r^3" },
      { label: "Telescoping", lower: "1", upper: "n", term: "1/(r*(r+1))" },
      { label: "Geometric (ratio 2)", lower: "0", upper: "n-1", term: "2^r" },
      { label: "Sum of r(r+1)", lower: "1", upper: "n", term: "r*(r+1)" },
      { label: "Geometric (ratio 3)", lower: "1", upper: "n", term: "3^r" },
      {
        label: "Partial Fraction",
        lower: "1",
        upper: "n",
        term: "1/((2*r-1)*(2*r+1))",
      },
      { label: "Sum 1/(r(r+2))", lower: "1", upper: "n", term: "1/(r*(r+2))" },
      { label: "Sum to 2n", lower: "1", upper: "2n", term: "r" },
    ],

    // ── Part 2 ───────────────────────────────────────────────
    part2Title: "Part 2 — Proof by Mathematical Induction",
    part2Desc:
      "Follow an HKDSE M2-style induction proof: base case, hypothesis, then one direct left-hand-side equation chain. The calculator checks both moving boundaries and the valid starting value of n.",
    proofFor: "Prove that",
    step0: "Step 0 — Identify the Proposition",
    step1: "Step 1 — Base Case",
    step1Desc: "Verify the formula holds for the smallest value of n.",
    step2: "Step 2 — Inductive Hypothesis",
    step2Desc: "Assume the formula holds for n = k:",
    step3: "Step 3 — Inductive Step",
    step3Desc: "Show the formula holds for n = k + 1:",
    step3Goal: "We need to show:",
    step3LHS: "Starting from the left-hand side:",
    step3RHS: "Simplifying the right-hand side:",
    step3Conclude: "Therefore, the formula holds for n = k + 1.",
    step4: "Step 4 — Conclusion",
    step4Text:
      "By the principle of mathematical induction, the formula holds for all positive integers n.",
    lhsLabel: "LHS",
    rhsLabel: "RHS",
    henceLabel: "Hence LHS = RHS",
    generateProof: "Generate Proof",
    proofReady: "Proof generated",
    baseCaseVerified: "Base case verified ✓",

    // ── Part 3 ───────────────────────────────────────────────
    part3Title: "Part 3 — Numeric Evaluator",
    part3Desc:
      "Enter integer limits and the same term to reuse Part 1. The range is decomposed automatically and every formula substitution is verified. Unsupported reuse is clearly flagged; independent direct summation is available when no matching formula is connected.",
    numLower: "Lower Limit (number)",
    numUpper: "Upper Limit (number)",
    numTerm: "General Term",
    evaluate: "Evaluate",
    numResult: "Numeric Result",
    pasteFromPart1: "Paste from Part 1",
    numLowerHint: "e.g. 1",
    numUpperHint: "e.g. 100",
    numTermHint: "e.g. r, r^2, r*(r+1)",
    exactValue: "Exact Value",
    decimalValue: "Decimal Approximation",
    usingFormula: "Using Part 1 closed form:",
    substituting: "Working",
    noFormulaWarning:
      "No closed-form from Part 1 available. Computing by direct summation.",

    // ── Footer ───────────────────────────────────────────────
    footer: "Series Calculator for Students",
    footerNote:
      "A learning tool for HKDSE M2. Sample checks are not a general proof; review the working and the formula’s domain.",
  },

  zh: {
    // ── Nav ──────────────────────────────────────────────────
    appTitle: "級數計算器",
    appSubtitle: "HKDSE M2 · 學生專用",
    navPart1: "封閉式結果",
    navPart2: "數學歸納法證明",
    navPart3: "數值計算",
    langToggle: "English",

    // ── Part 1 ───────────────────────────────────────────────
    part1Title: "第一部分 — 封閉式結果推導",
    part1Desc:
      "輸入上下限及以 r 為變數的通項。受支援的多項式、有理式及等比級數使用精確有理數運算；不支援的輸入會清楚提示，不會當作答案顯示。",
    lowerLimit: "下限",
    upperLimit: "上限",
    generalTerm: "通項",
    lowerLimitHint: "例如：1、0 或常數",
    upperLimitHint: "例如：n、2n 或數字",
    generalTermHint: "例如：r、r^2、r*(r+1)、1/(r*(r+1))",
    calculate: "計算",
    result: "結果",
    closedForm: "封閉式",
    simplifiedResult: "化簡結果",
    calculating: "計算中…",
    errorInvalid: "輸入無效，請檢查您的表達式。",
    errorUnsupported: "暫不支援此類型級數，請嘗試以 r 為變數的多項式。",
    copyTerm: "複製通項至第三部分",
    copied: "已複製！",
    exampleLabel: "範例",
    examples: [
      { label: "r 之和", lower: "1", upper: "n", term: "r" },
      { label: "r² 之和", lower: "1", upper: "n", term: "r^2" },
      { label: "r³ 之和", lower: "1", upper: "n", term: "r^3" },
      { label: "望遠鏡式", lower: "1", upper: "n", term: "1/(r*(r+1))" },
      { label: "等比（公比 2）", lower: "0", upper: "n-1", term: "2^r" },
      { label: "r(r+1) 之和", lower: "1", upper: "n", term: "r*(r+1)" },
      { label: "等比（公比 3）", lower: "1", upper: "n", term: "3^r" },
      {
        label: "部分分式",
        lower: "1",
        upper: "n",
        term: "1/((2*r-1)*(2*r+1))",
      },
      { label: "1/(r(r+2)) 之和", lower: "1", upper: "n", term: "1/(r*(r+2))" },
      { label: "上限 2n 之和", lower: "1", upper: "2n", term: "r" },
    ],

    // ── Part 2 ───────────────────────────────────────────────
    part2Title: "第二部分 — 數學歸納法證明",
    part2Desc:
      "依 HKDSE M2 格式閱讀基礎步驟、歸納假設，再以一條左方等式鏈完成證明。系統會檢查兩端移動的上下限及 n 的有效起始值。",
    proofFor: "證明",
    step0: "步驟 0 — 確定命題",
    step1: "步驟 1 — 基礎步驟",
    step1Desc: "驗證公式在 n 的最小值時成立。",
    step2: "步驟 2 — 歸納假設",
    step2Desc: "假設公式在 n = k 時成立：",
    step3: "步驟 3 — 歸納步驟",
    step3Desc: "證明公式在 n = k + 1 時成立：",
    step3Goal: "需要證明：",
    step3LHS: "從左邊出發：",
    step3RHS: "化簡右邊：",
    step3Conclude: "因此，公式在 n = k + 1 時成立。",
    step4: "步驟 4 — 結論",
    step4Text: "由數學歸納法原理，公式對所有正整數 n 均成立。",
    lhsLabel: "左邊",
    rhsLabel: "右邊",
    henceLabel: "故左邊 = 右邊",
    generateProof: "生成證明",
    proofReady: "證明已生成",
    baseCaseVerified: "基礎步驟已驗證 ✓",

    // ── Part 3 ───────────────────────────────────────────────
    part3Title: "第三部分 — 數值計算",
    part3Desc:
      "輸入整數上下限及相同通項，重用第一部分公式。系統會自動分拆範圍並驗證每次公式代入；無法重用時會清楚提示。未連接同通項公式時，可獨立進行直接求和。",
    numLower: "下限（數字）",
    numUpper: "上限（數字）",
    numTerm: "通項",
    evaluate: "計算",
    numResult: "數值結果",
    pasteFromPart1: "從第一部分貼上",
    numLowerHint: "例如：1",
    numUpperHint: "例如：100",
    numTermHint: "例如：r、r^2、r*(r+1)",
    exactValue: "精確值",
    decimalValue: "小數近似值",
    usingFormula: "使用第一部分封閉式：",
    substituting: "計算步驟",
    noFormulaWarning: "第一部分無可用封閉式，改用直接求和計算。",

    // ── Footer ───────────────────────────────────────────────
    footer: "學生級數計算器",
    footerNote:
      "HKDSE M2 學習工具。樣本檢查並非一般性證明；請檢閱計算步驟及公式的定義域。",
  },
} as const;

export type TranslationKey = keyof typeof translations.en;
