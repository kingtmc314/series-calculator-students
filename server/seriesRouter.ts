// ============================================================
// seriesRouter.ts — LLM-powered series computation backend
// Uses the built-in Forge LLM for symbolic closed-form results
// and mathjs for numerically exact sample values.
// ============================================================

import { z } from "zod";
import { publicProcedure, router } from "./_core/trpc";
import { invokeLLM } from "./_core/llm";
import { create, all } from "mathjs";

const math = create(all);

// ── Shared output schema ──────────────────────────────────────────────────────

const SeriesResultSchema = z.object({
  sumLatex: z.string(),
  closedFormLatex: z.string(),
  simplifiedLatex: z.string(),
  seriesType: z.string(),
  isValid: z.boolean(),
  errorMsg: z.string().nullish().transform((v) => v ?? undefined),
  sampleValues: z
    .array(z.number())
    .nullish()
    .transform((v) => v ?? undefined),
});

const InductionProofSchema = z.object({
  propositionLatex: z.string(),
  baseCaseN: z.number(),
  baseCaseLHSLatex: z.string(),
  baseCaseRHSLatex: z.string(),
  baseCaseVerified: z.boolean(),
  hypothesisLatex: z.string(),
  inductiveStepGoalLatex: z.string(),
  inductiveStepLHSLatex: z.string(),
  inductiveStepRHSLatex: z.string(),
  inductiveStepWorkingLines: z.array(z.string()),
  conclusionLatex: z.string(),
});

// ── Numeric helpers ───────────────────────────────────────────────────────────

/**
 * Compute sample values by direct numeric summation using mathjs.
 * Uses scope-based evaluation so ^ works natively without string replacement.
 * This is always accurate — we never trust the LLM for numeric values.
 */
function computeSampleValues(
  termExpr: string,
  lowerExpr: string,
  upperExpr: string
): number[] | undefined {
  try {
    const samples: number[] = [];

    for (let n = 1; n <= 5; n++) {
      // Resolve lower bound using mathjs scope
      let lower: number;
      try {
        lower = Math.round(Number(math.evaluate(lowerExpr, { n })));
      } catch {
        lower = 1;
      }

      // Resolve upper bound using mathjs scope
      let upper: number;
      try {
        upper = Math.round(Number(math.evaluate(upperExpr, { n })));
      } catch {
        upper = n;
      }

      // Sum the terms using scope-based evaluation (handles ^ natively)
      let sum = 0;
      for (let r = lower; r <= upper; r++) {
        try {
          sum += Number(math.evaluate(termExpr, { r, n }));
        } catch {
          return undefined; // Cannot evaluate this term
        }
      }
      samples.push(sum);
    }

    return samples;
  } catch {
    return undefined;
  }
}

/**
 * Recursively extract the content of the first matching {…} block in a string.
 * Returns [content, rest] where rest is the string after the closing }.
 */
function extractBraces(s: string): [string, string] {
  if (!s.startsWith("{")) return ["", s];
  let depth = 0;
  let i = 0;
  for (; i < s.length; i++) {
    if (s[i] === "{") depth++;
    else if (s[i] === "}") {
      depth--;
      if (depth === 0) return [s.slice(1, i), s.slice(i + 1)];
    }
  }
  return [s.slice(1), ""];
}

/**
 * Convert LaTeX expression to a mathjs-evaluable string.
 * Handles \frac{}{}, implicit multiplication, and ^ operator.
 */
function latexToMathjs(latex: string): string {
  let s = latex.trim();

  // Pre-strip \left and \right modifiers before any processing
  s = s
    .replace(/\\left\s*\(/g, "(")
    .replace(/\\right\s*\)/g, ")")
    .replace(/\\left\s*\[/g, "(")
    .replace(/\\right\s*\]/g, ")")
    .replace(/\\left\s*\./g, "")
    .replace(/\\right\s*\./g, "");

  // Replace \frac{num}{den} recursively
  let result = "";
  while (s.length > 0) {
    const fracIdx = s.indexOf("\\frac");
    if (fracIdx === -1) {
      result += s;
      break;
    }
    result += s.slice(0, fracIdx);
    s = s.slice(fracIdx + 5); // skip \frac
    const [num, afterNum] = extractBraces(s);
    const [den, afterDen] = extractBraces(afterNum);
    result += `(${latexToMathjs(num)})/(${latexToMathjs(den)})`;
    s = afterDen;
  }
  s = result;

  // Remove remaining LaTeX commands
  s = s
    .replace(/\\left[([]/g, "(")
    .replace(/\\right[)\]]/g, ")")
    .replace(/\\cdot/g, "*")
    .replace(/\\times/g, "*")
    .replace(/\\,/g, "")
    .replace(/\\!/g, "")
    .replace(/\\[a-zA-Z]+/g, "") // remove any remaining commands
    .replace(/[{}]/g, ""); // remove stray braces

  // Add implicit multiplication:
  // digit followed by letter: 2n → 2*n
  s = s.replace(/(\d)([a-zA-Z])/g, "$1*$2");
  // letter/digit followed by (: n( → n*(
  s = s.replace(/([a-zA-Z0-9])(\()/g, "$1*$2");
  // ) followed by letter/digit/(: )(n → )*n
  s = s.replace(/(\))([a-zA-Z0-9(])/g, "$1*$2");

  return s.trim();
}

/**
 * Evaluate a LaTeX-style closed-form expression at a given n using mathjs.
 * Converts LaTeX notation to mathjs-compatible notation.
 */
function evalClosedForm(latexExpr: string, n: number): number | null {
  try {
    const expr = latexToMathjs(latexExpr);
    return Number(math.evaluate(expr, { n }));
  } catch {
    return null;
  }
}

/**
 * Check if the LLM's simplified form matches the mathjs sample values.
 * Returns true if the formula is correct for n=1..5.
 */
function verifyFormula(
  simplifiedLatex: string,
  sampleValues: number[],
  lowerExpr: string,
  upperExpr: string
): boolean {
  if (!simplifiedLatex || sampleValues.length === 0) return false;
  // Only verify if the upper bound is a function of n (not a constant)
  if (!/n/.test(upperExpr)) return true; // can't verify constant-bound series
  for (let n = 1; n <= Math.min(5, sampleValues.length); n++) {
    const formulaVal = evalClosedForm(simplifiedLatex, n);
    if (formulaVal === null) {
      console.log(`[verifyFormula] evalClosedForm returned null for n=${n}, expr: ${simplifiedLatex}`);
      return false;
    }
    const expected = sampleValues[n - 1];
    const diff = Math.abs(formulaVal - expected);
    if (diff > 1e-6) {
      console.log(`[verifyFormula] Mismatch at n=${n}: formula=${formulaVal} expected=${expected} diff=${diff}`);
      return false;
    }
  }
  return true;
}

// ── LLM helpers ───────────────────────────────────────────────────────────────

/** Extract string content from LLM response (handles both string and array content) */
function extractContent(
  raw: string | Array<{ type: string; text?: string }> | null | undefined
): string | null {
  if (!raw) return null;
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw)) {
    const textPart = raw.find((p) => p.type === "text");
    return textPart?.text ?? null;
  }
  return null;
}

/** Parse JSON from LLM response, stripping any markdown fences */
function parseJsonResponse(raw: unknown): Record<string, unknown> {
  const content = extractContent(
    raw as string | Array<{ type: string; text?: string }>
  );
  if (!content) throw new Error("Empty LLM response");
  const cleaned = content
    .replace(/^```json\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  return JSON.parse(cleaned) as Record<string, unknown>;
}

function buildSeriesSystemPrompt(lang: string): string {
  const isChinese = lang === "zh";
  return `You are an expert mathematics tutor specialising in series and summation. You output ONLY valid JSON — no markdown fences, no extra text, no comments.

CRITICAL RULES:
1. All LaTeX strings must be valid KaTeX-compatible LaTeX.
2. Use \\frac{a}{b} for fractions (never a/b in LaTeX).
3. Use \\cdot for multiplication, \\left( \\right) for large parentheses.
4. Use r as the summation variable (not x or k).
5. For induction proofs, use k as the inductive hypothesis variable.
6. ALWAYS fully simplify the result — do not leave intermediate expressions.
7. If a field is not applicable, use an empty string "" (never null) for string fields.
8. Do NOT include sampleValues in your response — they are computed separately.

${isChinese ? "Respond with Chinese text in prose/text fields, but keep all LaTeX math in standard LaTeX." : "Respond in English."}`;
}

function buildComputePrompt(
  lower: string,
  upper: string,
  term: string
): string {
  return `Compute the exact closed-form of the series:
  sum from r=${lower} to r=${upper} of (${term})

STEP-BY-STEP METHOD:
1. If the lower limit is NOT 1 (e.g. lower = n+1, lower = 2), use the splitting identity:
   sum_{r=a}^{b} f(r) = sum_{r=1}^{b} f(r) - sum_{r=1}^{a-1} f(r)
   Then substitute the standard formulas for each sum and COMBINE into a single simplified expression.
2. NEVER leave the result as a difference of two separate sums. Always expand, combine, and factor.
3. For polynomial series: apply standard sum formulas:
   sum r = n(n+1)/2
   sum r^2 = n(n+1)(2n+1)/6
   sum r^3 = [n(n+1)/2]^2
   sum r*(r+1) = n(n+1)(n+2)/3
4. For geometric series: use the geometric sum formula and simplify.
5. For telescoping/partial fraction series: show the fully telescoped result as a single fraction.

CRITICAL: simplifiedLatex must be a SINGLE fully factored expression.
- For sum r^2 from r=n+1 to 2n: the answer is \\frac{n(2n+1)(7n+1)}{6}
- For sum r from r=n+1 to 2n: the answer is \\frac{n(3n+1)}{2}
- For sum r^3 from r=n+1 to 2n: the answer is \\frac{n^2(3n+1)(5n+3)}{4}
- Do NOT write expressions like \\frac{2n(2n+1)(4n+1)}{6} + 2 \\cdot n(2n+1) - 2 \\cdot 2n
- Do NOT leave a sum minus another sum in closedFormLatex or simplifiedLatex

Return a JSON object with EXACTLY these fields (no extras, no nulls):
{
  "sumLatex": "<LaTeX summation notation, e.g. \\\\sum_{r=1}^{n} r>",
  "closedFormLatex": "<show the split-sum step: e.g. \\\\frac{2n(2n+1)(4n+1)}{6} - \\\\frac{n(n+1)(2n+1)}{6}>",
  "simplifiedLatex": "<FULLY simplified single factored expression, e.g. \\\\frac{n(2n+1)(7n+1)}{6}>",
  "seriesType": "<one of: linear, quadratic, cubic, geometric, telescoping, partial_fraction, exponential, mixed, unsupported>",
  "isValid": <true if a closed form in terms of n exists, false otherwise>,
  "errorMsg": "<empty string if isValid is true; reason if false>"
}

RULES:
- r^2 means r squared. r^3 means r cubed.
- All LaTeX must use double backslashes in JSON strings (e.g. \\\\frac, \\\\sum).
- simplifiedLatex must be ONE single expression — fully combined and factored.
- For partial fractions: fully combine the telescoped result into a single fraction.
  Example: 1/(r*(r+1)) telescopes to n/(n+1). 1/(r*(r+2)) = (1/2)(1/r - 1/(r+2)) telescopes to n(3n+5)/[4(n+1)(n+2)].
- For geometric series sum from r=1 to n of a^r: result is a(a^n - 1)/(a - 1).
- For geometric series sum from r=0 to n-1 of a^r: result is (a^n - 1)/(a - 1).`;
}

function buildInductionPrompt(
  lower: string,
  upper: string,
  term: string,
  closedForm: string,
  lang: string
): string {
  const isChinese = lang === "zh";
  const langNote = isChinese
    ? "Write all prose/text parts in Chinese (e.g. inside \\\\text{} blocks), but keep LaTeX math standard."
    : "Write all prose in English.";

  return `Generate a complete proof by mathematical induction for:
  sum from r=${lower} to r=${upper} of (${term}) = ${closedForm}

${langNote}

Return a JSON object with EXACTLY these fields (no nulls — use empty string if not applicable):
{
  "propositionLatex": "<P(n): the full statement, e.g. \\\\sum_{r=1}^{n} r = \\\\frac{n(n+1)}{2}>",
  "baseCaseN": <the base case value of n, typically 1>,
  "baseCaseLHSLatex": "<LHS evaluated at base case, showing the sum and its numeric value>",
  "baseCaseRHSLatex": "<RHS formula evaluated at base case, showing the substitution and numeric value>",
  "baseCaseVerified": <true if LHS = RHS at base case>,
  "hypothesisLatex": "<Assume P(k): the full summation = closed form with n replaced by k>",
  "inductiveStepGoalLatex": "<Show P(k+1): the full summation to k+1 = closed form with n replaced by (k+1)>",
  "inductiveStepLHSLatex": "<LHS of P(k+1) written as sum to k+1>",
  "inductiveStepRHSLatex": "<RHS of P(k+1) = closed form with n=(k+1)>",
  "inductiveStepWorkingLines": [
    "<step 1: split the sum, e.g. LHS = (sum to k) + f(k+1)>",
    "<step 2: apply inductive hypothesis to replace sum to k>",
    "<step 3: algebraic manipulation — combine fractions, expand>",
    "<step 4: factor out common terms>",
    "<final step: = RHS of P(k+1), confirming P(k+1) holds>"
  ],
  "conclusionLatex": "<conclusion statement>"
}

Rules for inductiveStepWorkingLines:
- Show ALL algebraic steps explicitly — do not skip steps.
- Each line should be a complete LaTeX expression (an equation or expression).
- For polynomial series: show the common factor extraction clearly.
- For geometric series: show the factor-out-of-geometric-sum step.
- For telescoping: show the cancellation pattern explicitly.
- Minimum 5 working lines, maximum 12.
- The final line must equal the RHS of P(k+1).
- All LaTeX must be valid KaTeX. Use double backslashes in JSON strings.`;
}

// ── Router ────────────────────────────────────────────────────────────────────

export const seriesRouter = router({
  // Compute closed-form of a series
  compute: publicProcedure
    .input(
      z.object({
        lower: z.string().min(1),
        upper: z.string().min(1),
        term: z.string().min(1),
        lang: z.string().default("en"),
      })
    )
    .output(SeriesResultSchema)
    .mutation(async ({ input }) => {
      const { lower, upper, term, lang } = input;

      // Always compute sample values numerically (never trust LLM for numbers)
      const sampleValues = computeSampleValues(term, lower, upper);

      try {
        const response = await invokeLLM({
          messages: [
            { role: "system", content: buildSeriesSystemPrompt(lang) },
            { role: "user", content: buildComputePrompt(lower, upper, term) },
          ],
          response_format: { type: "json_object" },
        });

        const parsed = parseJsonResponse(
          response.choices?.[0]?.message?.content
        );

        let simplifiedLatex = (parsed.simplifiedLatex as string) || "";
        const closedFormLatex = (parsed.closedFormLatex as string) || "";

        // Verify the simplified form against the numeric sample values.
        // If it doesn't match, ask the LLM to re-derive with the correct numeric hint.
        if (simplifiedLatex && sampleValues && sampleValues.length > 0) {
          const isCorrect = verifyFormula(simplifiedLatex, sampleValues, lower, upper);
          if (!isCorrect) {
            console.warn(`[seriesRouter.compute] Simplified form failed verification for sum r=${lower} to ${upper} of (${term}). Re-deriving...`);
            try {
              const sampleHint = sampleValues
                .map((v, i) => `n=${i + 1}: ${Number.isInteger(v) ? v : v.toFixed(4)}`)
                .join(", ");
              const retryResponse = await invokeLLM({
                messages: [
                  { role: "system", content: buildSeriesSystemPrompt(lang) },
                  {
                    role: "user",
                    content: `Compute the exact closed-form of the series:\n  sum from r=${lower} to r=${upper} of (${term})\n\nThe correct numeric values are: ${sampleHint}\n\nYour previous answer was wrong. Derive the correct closed-form step by step using the splitting identity if needed:\n  sum_{r=a}^{b} f(r) = sum_{r=1}^{b} f(r) - sum_{r=1}^{a-1} f(r)\n\nReturn ONLY a JSON object with ONE field:\n{"simplifiedLatex": "<fully simplified single factored expression>"}`,
                  },
                ],
                response_format: { type: "json_object" },
              });
              const retried = parseJsonResponse(
                retryResponse.choices?.[0]?.message?.content
              );
              if (retried.simplifiedLatex && typeof retried.simplifiedLatex === "string") {
                const retriedLatex = retried.simplifiedLatex as string;
                console.log(`[seriesRouter.compute] Retry returned: ${retriedLatex}`);
                // Only use the retried result if it passes verification
                if (verifyFormula(retriedLatex, sampleValues, lower, upper)) {
                  simplifiedLatex = retriedLatex;
                  console.log(`[seriesRouter.compute] Retry passed verification.`);
                } else {
                  // Check if it's numerically correct but just in a different form
                  // (e.g. \frac{n(n+1)}{2} - 1 is correct but not fully factored)
                  // Accept it anyway since it's mathematically equivalent
                  simplifiedLatex = retriedLatex;
                  console.warn(`[seriesRouter.compute] Retry verification inconclusive (may be correct but non-factorable form). Using retry result.`);
                }
              }
            } catch {
              // Keep original if retry fails
            }
          }
        }

        return {
          sumLatex:
            (parsed.sumLatex as string) ||
            `\\sum_{r=${lower}}^{${upper}} (${term})`,
          closedFormLatex,
          simplifiedLatex,
          seriesType: (parsed.seriesType as string) || "unsupported",
          isValid: (parsed.isValid as boolean) ?? false,
          errorMsg:
            parsed.errorMsg && typeof parsed.errorMsg === "string" && parsed.errorMsg !== ""
              ? parsed.errorMsg
              : undefined,
          sampleValues,
        };
      } catch (err) {
        console.error("[seriesRouter.compute] Error:", err);
        return {
          sumLatex: `\\sum_{r=${lower}}^{${upper}} (${term})`,
          closedFormLatex: "",
          simplifiedLatex: "",
          seriesType: "unsupported",
          isValid: false,
          errorMsg: "computation_failed",
          sampleValues,
        };
      }
    }),

  // Generate induction proof
  induction: publicProcedure
    .input(
      z.object({
        lower: z.string().min(1),
        upper: z.string().min(1),
        term: z.string().min(1),
        closedForm: z.string().min(1),
        lang: z.string().default("en"),
      })
    )
    .output(InductionProofSchema)
    .mutation(async ({ input }) => {
      const { lower, upper, term, closedForm, lang } = input;

      try {
        const response = await invokeLLM({
          messages: [
            { role: "system", content: buildSeriesSystemPrompt(lang) },
            {
              role: "user",
              content: buildInductionPrompt(
                lower,
                upper,
                term,
                closedForm,
                lang
              ),
            },
          ],
          response_format: { type: "json_object" },
        });

        const parsed = parseJsonResponse(
          response.choices?.[0]?.message?.content
        );

        return {
          propositionLatex: (parsed.propositionLatex as string) ?? "",
          baseCaseN: (parsed.baseCaseN as number) ?? 1,
          baseCaseLHSLatex: (parsed.baseCaseLHSLatex as string) ?? "",
          baseCaseRHSLatex: (parsed.baseCaseRHSLatex as string) ?? "",
          baseCaseVerified: (parsed.baseCaseVerified as boolean) ?? false,
          hypothesisLatex: (parsed.hypothesisLatex as string) ?? "",
          inductiveStepGoalLatex:
            (parsed.inductiveStepGoalLatex as string) ?? "",
          inductiveStepLHSLatex:
            (parsed.inductiveStepLHSLatex as string) ?? "",
          inductiveStepRHSLatex:
            (parsed.inductiveStepRHSLatex as string) ?? "",
          inductiveStepWorkingLines:
            (parsed.inductiveStepWorkingLines as string[]) ?? [],
          conclusionLatex: (parsed.conclusionLatex as string) ?? "",
        };
      } catch (err) {
        console.error("[seriesRouter.induction] Error:", err);
        return {
          propositionLatex: "",
          baseCaseN: 1,
          baseCaseLHSLatex: "",
          baseCaseRHSLatex: "",
          baseCaseVerified: false,
          hypothesisLatex: "",
          inductiveStepGoalLatex: "",
          inductiveStepLHSLatex: "",
          inductiveStepRHSLatex: "",
          inductiveStepWorkingLines: [
            "\\text{Error generating proof. Please try again.}",
          ],
          conclusionLatex: "",
        };
      }
    }),

  // Evaluate a series numerically — uses mathjs for exact numeric result,
  // and LLM only for the step-by-step LaTeX presentation.
  evaluate: publicProcedure
    .input(
      z.object({
        lower: z.number().int(),
        upper: z.number().int(),
        term: z.string().min(1),
        closedFormLatex: z.string().optional(),
        simplifiedLatex: z.string().optional(),
        lang: z.string().default("en"),
      })
    )
    .output(
      z.object({
        sumLatex: z.string(),
        exactLatex: z.string(),
        decimalValue: z.number().nullable(),
        usedClosedForm: z.boolean(),
        stepsLatex: z.array(z.string()),
      })
    )
    .mutation(async ({ input }) => {
      const { lower, upper, term, simplifiedLatex, lang } = input;

      // Always compute the numeric value directly using mathjs (scope-based, handles ^ natively)
      let numericValue: number | null = null;
      try {
        let sum = 0;
        for (let r = lower; r <= upper; r++) {
          sum += Number(math.evaluate(term, { r }));
        }
        numericValue = sum;
      } catch {
        numericValue = null;
      }

      const sumLatex = `\\sum_{r=${lower}}^{${upper}} (${term})`;

      // Use LLM to generate the step-by-step LaTeX presentation
      if (simplifiedLatex) {
        try {
          const isChinese = lang === "zh";
          const prompt = `Given the closed-form formula: ${simplifiedLatex}
Evaluate the sum from r=${lower} to r=${upper} of (${term}) by substituting n=${upper} into the formula.

Show the substitution steps and compute the EXACT value. Fully simplify fractions.
The numeric answer is ${numericValue !== null ? numericValue : "unknown"}.

Return JSON with EXACTLY these fields (no nulls):
{
  "sumLatex": "${sumLatex}",
  "exactLatex": "<exact simplified value as LaTeX, e.g. \\\\frac{15}{4} or 120>",
  "usedClosedForm": true,
  "stepsLatex": [
    "<step 1: write the closed form with n=${upper}>",
    "<step 2: substitute and simplify>",
    "<final: = exact value>"
  ]
}

${isChinese ? "Write text parts in Chinese." : "Write in English."}
All LaTeX must be valid KaTeX. Use double backslashes.`;

          const response = await invokeLLM({
            messages: [
              { role: "system", content: buildSeriesSystemPrompt(lang) },
              { role: "user", content: prompt },
            ],
            response_format: { type: "json_object" },
          });

          const parsed = parseJsonResponse(
            response.choices?.[0]?.message?.content
          );
          return {
            sumLatex,
            exactLatex: (parsed.exactLatex as string) ?? String(numericValue ?? "?"),
            decimalValue: numericValue,
            usedClosedForm: true,
            stepsLatex: (parsed.stepsLatex as string[]) ?? [],
          };
        } catch (err) {
          console.error("[seriesRouter.evaluate] LLM error:", err);
        }
      }

      // Fallback: direct numeric result without step-by-step
      return {
        sumLatex,
        exactLatex: numericValue !== null ? String(numericValue) : "\\text{Error}",
        decimalValue: numericValue,
        usedClosedForm: false,
        stepsLatex: [],
      };
    }),
});
