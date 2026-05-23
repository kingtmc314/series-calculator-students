// ============================================================
// seriesRouter.ts — LLM-powered series computation backend
// Uses the built-in Forge LLM to compute closed-form results,
// induction proofs, and numeric evaluations for any series.
// ============================================================

import { z } from "zod";
import { publicProcedure, router } from "./_core/trpc";
import { invokeLLM } from "./_core/llm";

// ── Shared output schema ──────────────────────────────────────────────────────

const SeriesResultSchema = z.object({
  sumLatex: z.string(),
  closedFormLatex: z.string(),
  simplifiedLatex: z.string(),
  seriesType: z.string(),
  isValid: z.boolean(),
  errorMsg: z.string().optional(),
  sampleValues: z.array(z.number()).optional(),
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

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Extract string content from LLM response (handles both string and array content) */
function extractContent(raw: string | Array<{ type: string; text?: string }> | null | undefined): string | null {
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
  const content = extractContent(raw as string | Array<{ type: string; text?: string }>);
  if (!content) throw new Error("Empty LLM response");
  const cleaned = content.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
  return JSON.parse(cleaned) as Record<string, unknown>;
}

function buildSeriesSystemPrompt(lang: string): string {
  const isChinese = lang === "zh";
  return `You are an expert mathematics tutor specialising in series and summation. You output ONLY valid JSON — no markdown fences, no extra text.

All LaTeX strings must be valid KaTeX-compatible LaTeX.
Use \\frac{}{} for fractions, \\cdot for multiplication, \\left( \\right) for large parentheses.
Use r as the summation variable (not x or k).
For the induction proof, use k as the inductive hypothesis variable.

${isChinese ? "Respond with Chinese text in the 'text' fields (like conclusionLatex prose parts), but keep all LaTeX math in standard LaTeX." : "Respond in English."}`;
}

function buildComputePrompt(lower: string, upper: string, term: string): string {
  return `Compute the exact closed-form of the series:
  sum from r=${lower} to r=${upper} of (${term})

Return a JSON object with exactly these fields:
{
  "sumLatex": "<LaTeX summation notation, e.g. \\\\sum_{r=1}^{n} r>",
  "closedFormLatex": "<intermediate closed-form expression in LaTeX, showing the formula before final simplification>",
  "simplifiedLatex": "<fully simplified exact closed-form in LaTeX, e.g. \\\\frac{n(n+1)}{2}>",
  "seriesType": "<one of: linear, quadratic, cubic, geometric, telescoping, partial_fraction, exponential, mixed, unsupported>",
  "isValid": <true if a closed form exists, false otherwise>,
  "errorMsg": "<optional: reason if isValid is false>",
  "sampleValues": [<value at n=1>, <value at n=2>, <value at n=3>, <value at n=4>, <value at n=5>]
}

Rules:
- For polynomial series (r, r^2, r^3, linear combinations), use standard sum formulas.
- For geometric series (a*r^n or c*q^r), use the geometric sum formula.
- For telescoping/partial fraction series like 1/(r(r+1)), show the telescoping result.
- For series with upper limit 2n, express the closed form in terms of n.
- sampleValues: compute the actual numeric sum for n=1,2,3,4,5 (where upper limit is n or 2n, substitute those values).
- If the series has no known closed form, set isValid to false.
- All LaTeX must be valid KaTeX. Use double backslashes in JSON strings.`;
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

Return a JSON object with exactly these fields:
{
  "propositionLatex": "<P(n): the full statement, e.g. \\\\sum_{r=1}^{n} r = \\\\frac{n(n+1)}{2}>",
  "baseCaseN": <the base case value of n, typically 1>,
  "baseCaseLHSLatex": "<LHS evaluated at base case, showing the sum and its numeric value>",
  "baseCaseRHSLatex": "<RHS formula evaluated at base case, showing the substitution and numeric value>",
  "baseCaseVerified": <true if LHS = RHS at base case>,
  "hypothesisLatex": "<Assume P(k): the full summation = closed form with n replaced by k>",
  "inductiveStepGoalLatex": "<Show P(k+1): the full summation to k+1 (or 2(k+1)) = closed form with n replaced by (k+1)>",
  "inductiveStepLHSLatex": "<LHS of P(k+1) written as sum to k+1>",
  "inductiveStepRHSLatex": "<RHS of P(k+1) = closed form with n=(k+1)>",
  "inductiveStepWorkingLines": [
    "<step 1: split the sum, e.g. = sum to k + f(k+1)>",
    "<step 2: apply inductive hypothesis>",
    "<step 3: algebraic manipulation line 1>",
    "<step 4: algebraic manipulation line 2>",
    "<step 5: ... continue until you reach the RHS>",
    "<final step: = RHS, QED>"
  ],
  "conclusionLatex": "<conclusion statement>"
}

Rules for inductiveStepWorkingLines:
- Show ALL algebraic steps explicitly — do not skip steps.
- Each line should be a complete LaTeX expression (an equation or equation fragment).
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

      try {
        const response = await invokeLLM({
          messages: [
            { role: "system", content: buildSeriesSystemPrompt(lang) },
            { role: "user", content: buildComputePrompt(lower, upper, term) },
          ],
          response_format: { type: "json_object" },
        });

        const parsed = parseJsonResponse(response.choices?.[0]?.message?.content);

        return {
          sumLatex: (parsed.sumLatex as string) ?? `\\sum_{r=${lower}}^{${upper}} (${term})`,
          closedFormLatex: (parsed.closedFormLatex as string) ?? "",
          simplifiedLatex: (parsed.simplifiedLatex as string) ?? "",
          seriesType: (parsed.seriesType as string) ?? "unsupported",
          isValid: (parsed.isValid as boolean) ?? false,
          errorMsg: parsed.errorMsg as string | undefined,
          sampleValues: parsed.sampleValues as number[] | undefined,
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
            { role: "user", content: buildInductionPrompt(lower, upper, term, closedForm, lang) },
          ],
          response_format: { type: "json_object" },
        });

        const parsed = parseJsonResponse(response.choices?.[0]?.message?.content);

        return {
          propositionLatex: (parsed.propositionLatex as string) ?? "",
          baseCaseN: (parsed.baseCaseN as number) ?? 1,
          baseCaseLHSLatex: (parsed.baseCaseLHSLatex as string) ?? "",
          baseCaseRHSLatex: (parsed.baseCaseRHSLatex as string) ?? "",
          baseCaseVerified: (parsed.baseCaseVerified as boolean) ?? false,
          hypothesisLatex: (parsed.hypothesisLatex as string) ?? "",
          inductiveStepGoalLatex: (parsed.inductiveStepGoalLatex as string) ?? "",
          inductiveStepLHSLatex: (parsed.inductiveStepLHSLatex as string) ?? "",
          inductiveStepRHSLatex: (parsed.inductiveStepRHSLatex as string) ?? "",
          inductiveStepWorkingLines: (parsed.inductiveStepWorkingLines as string[]) ?? [],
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
          inductiveStepWorkingLines: ["\\text{Error generating proof. Please try again.}"],
          conclusionLatex: "",
        };
      }
    }),

  // Evaluate a series numerically using closed form substitution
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

      // If we have a closed form, use LLM to substitute and simplify
      if (simplifiedLatex) {
        try {
          const isChinese = lang === "zh";
          const prompt = `Given the closed-form formula: ${simplifiedLatex}
Evaluate the sum from r=${lower} to r=${upper} of (${term}) by substituting n=${upper} into the formula.

Show the substitution steps and compute the exact value.

Return JSON:
{
  "sumLatex": "<summation notation>",
  "exactLatex": "<exact value as LaTeX, e.g. \\\\frac{15}{4} or 120>",
  "decimalValue": <numeric decimal value>,
  "usedClosedForm": true,
  "stepsLatex": [
    "<step 1: write the closed form>",
    "<step 2: substitute n=${upper}>",
    "<step 3: simplify>",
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

          const parsed = parseJsonResponse(response.choices?.[0]?.message?.content);
          return {
            sumLatex: (parsed.sumLatex as string) ?? `\\sum_{r=${lower}}^{${upper}} (${term})`,
            exactLatex: (parsed.exactLatex as string) ?? "?",
            decimalValue: (parsed.decimalValue as number) ?? null,
            usedClosedForm: true,
            stepsLatex: (parsed.stepsLatex as string[]) ?? [],
          };
        } catch (err) {
          console.error("[seriesRouter.evaluate] LLM error:", err);
        }
      }

      // Fallback: direct numeric summation using LLM
      try {
        const response = await invokeLLM({
          messages: [
            { role: "system", content: buildSeriesSystemPrompt(lang) },
            {
              role: "user",
              content: `Compute the exact value of sum from r=${lower} to r=${upper} of (${term}).
Return JSON: {"sumLatex":"<notation>","exactLatex":"<exact LaTeX>","decimalValue":<number>,"usedClosedForm":false,"stepsLatex":["<step>"]}`,
            },
          ],
          response_format: { type: "json_object" },
        });
        const parsed = parseJsonResponse(response.choices?.[0]?.message?.content);
        return {
          sumLatex: (parsed.sumLatex as string) ?? `\\sum_{r=${lower}}^{${upper}} (${term})`,
          exactLatex: (parsed.exactLatex as string) ?? "?",
          decimalValue: (parsed.decimalValue as number) ?? null,
          usedClosedForm: false,
          stepsLatex: (parsed.stepsLatex as string[]) ?? [],
        };
      } catch (err) {
        console.error("[seriesRouter.evaluate] fallback error:", err);
      }

      return {
        sumLatex: `\\sum_{r=${lower}}^{${upper}} (${term})`,
        exactLatex: "\\text{Error}",
        decimalValue: null,
        usedClosedForm: false,
        stepsLatex: [],
      };
    }),
});
