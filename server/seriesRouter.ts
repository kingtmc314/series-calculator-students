import { z } from "zod";
import { publicProcedure, router } from "./_core/trpc";
import { invokeLLM } from "./_core/llm";
import {
  MathInputError,
  compileExpression,
  dependsOnN,
  samples,
  directSum,
  deterministicClosedForm,
  verifyClosedForm,
  expressionToLatex,
  decomposeRange,
  evalLatexExact,
  sumLatexValues,
  type RangeBlock,
  type SeriesSamples,
} from "./seriesMath";
import { buildInductionProof } from "./seriesProof";
import { substitutionStages } from "./seriesWorking";

const expr = z.string().trim().min(1).max(2000);
const SeriesResultSchema = z.object({
  sumLatex: z.string(),
  closedFormLatex: z.string(),
  simplifiedLatex: z.string(),
  seriesType: z.string(),
  isValid: z.boolean(),
  errorMsg: z.string().optional(),
  sampleValues: z.array(z.number()).optional(),
  sampleExactLatex: z.array(z.string()).optional(),
  verificationNs: z.array(z.number()).optional(),
  verification: z.enum(["deterministic", "sample_checked"]).optional(),
  derivationSteps: z.array(z.string()).optional(),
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
  errorMsg: z.string().optional(),
});
const NumericResultSchema = z.object({
  sumLatex: z.string(),
  exactLatex: z.string(),
  decimalValue: z.number().nullable(),
  usedClosedForm: z.boolean(),
  stepsLatex: z.array(z.string()),
  method: z.string(),
  supported: z.boolean(),
  errorMsg: z.string().optional(),
  decomposition: z
    .array(
      z.object({
        n: z.number(),
        coefficient: z.number(),
        lower: z.number(),
        upper: z.number(),
      })
    )
    .optional(),
});

function errorCode(error: unknown): string {
  if (!(error instanceof MathInputError)) return "computation_failed";
  if (error.code === "RESOURCE_LIMIT") return "resource_limit";
  if (error.code === "INVALID_INTERVAL" || error.code === "EMPTY_DOMAIN")
    return "invalid_range";
  if (["DOMAIN_ERROR", "NON_FINITE"].includes(error.code))
    return "non_finite_term";
  if (error.code === "IRRATIONAL_RESULT") return "unsupported_exact_result";
  return "invalid_input";
}
function sumNotation(
  lower: string | number,
  upper: string | number,
  term: string
): string {
  return `\\sum_{r=${typeof lower === "number" ? lower : expressionToLatex(lower)}}^{${typeof upper === "number" ? upper : expressionToLatex(upper)}} ${expressionToLatex(term)}`;
}
function parseModelJson(raw: unknown): Record<string, unknown> {
  const text =
    typeof raw === "string"
      ? raw
      : Array.isArray(raw)
        ? raw
            .filter(p => p?.type === "text")
            .map(p => p.text)
            .join("")
        : "";
  if (!text) throw new Error("Empty model response");
  // Repair single-backslash LaTeX inside JSON, without destroying valid escapes.
  const clean = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim()
    .replace(
      /(?<!\\)\\(frac|dfrac|tfrac|left|right|cdot|times|sqrt|sum)(?![A-Za-z])/g,
      "\\\\$1"
    );
  const result = JSON.parse(clean);
  if (!result || typeof result !== "object" || Array.isArray(result))
    throw new Error("Invalid model object");
  return result;
}
function sampleFields(s?: SeriesSamples) {
  return s
    ? {
        sampleValues: s.values,
        sampleExactLatex: s.exactLatex,
        verificationNs: s.ns,
      }
    : {};
}
function invalidSeries(sumLatex: string, errorMsg: string, s?: SeriesSamples) {
  return {
    sumLatex,
    closedFormLatex: "",
    simplifiedLatex: "",
    seriesType: "unsupported",
    isValid: false,
    errorMsg,
    ...sampleFields(s),
  };
}
function invalidProof(errorMsg: string) {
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
    inductiveStepWorkingLines: [],
    conclusionLatex: "",
    errorMsg,
  };
}
function combineBlocks(
  blocks: readonly RangeBlock[],
  render: (b: RangeBlock) => string
): string {
  return (
    blocks
      .map(
        (b, i) =>
          `${b.coefficient < 0 ? "-" : i ? "+" : ""}${Math.abs(b.coefficient) !== 1 ? `${Math.abs(b.coefficient)}\\cdot ` : ""}${render(b)}`
      )
      .join("") || "0"
  );
}
function aligned(lines: string[]): string {
  return `\\begin{aligned}${lines[0]}${lines
    .slice(1)
    .map(line => ` \\\\ &= ${line}`)
    .join("")}\\end{aligned}`;
}

export const seriesRouter = router({
  compute: publicProcedure
    .input(
      z.object({
        lower: expr,
        upper: expr,
        term: expr,
        lang: z.string().default("en"),
      })
    )
    .output(SeriesResultSchema)
    .mutation(async ({ input }) => {
      const { lower, upper, term, lang } = input;
      let sumLatex = "",
        checkedSamples: SeriesSamples | undefined;
      try {
        compileExpression(lower, "bound");
        compileExpression(upper, "bound");
        compileExpression(term);
        sumLatex = sumNotation(lower, upper, term);
        checkedSamples = samples(term, lower, upper);
        const deterministic = deterministicClosedForm(term, lower, upper);
        if (deterministic)
          return {
            sumLatex,
            ...deterministic,
            isValid: true,
            verification: "deterministic" as const,
            ...sampleFields(checkedSamples),
          };
        if (dependsOnN(term))
          return invalidSeries(sumLatex, "term_depends_on_n", checkedSamples);
        // The existing AI route remains a candidate generator only. A generated
        // formula is not accepted on sample checks alone: an exact recurrence
        // proof must also be established by the local proof engine.
        let previous = "";
        for (let attempt = 0; attempt < 2; attempt++) {
          const response = await invokeLLM({
            messages: [
              {
                role: "system",
                content:
                  "You are an HKDSE M2 mathematics tutor. Return ONLY valid JSON. All LaTeX backslashes must be JSON-escaped. Give a single simplified closed form, no prose in math fields.",
              },
              {
                role: "user",
                content: `Derive sum r=${lower}..${upper} of (${term}). Return {"simplifiedLatex":"...","seriesType":"..."}. Exact check values: ${checkedSamples.ns.map((n, i) => `n=${n}: ${checkedSamples!.exactLatex[i]}`).join(", ")}. ${attempt ? `Previous candidate failed verification: ${previous}. Re-derive, do not reuse it.` : ""} ${lang === "zh" ? "Use Chinese for prose." : ""}`,
              },
            ],
            response_format: { type: "json_object" },
          });
          const candidate = parseModelJson(
            response.choices?.[0]?.message?.content
          );
          previous =
            typeof candidate.simplifiedLatex === "string"
              ? candidate.simplifiedLatex
              : "";
          if (
            previous &&
            verifyClosedForm(previous, term, lower, upper) &&
            buildInductionProof({
              lower,
              upper,
              term,
              closedForm: previous,
              lang,
            })
          ) {
            return {
              sumLatex,
              simplifiedLatex: previous,
              closedFormLatex: previous,
              seriesType:
                typeof candidate.seriesType === "string"
                  ? candidate.seriesType
                  : "mixed",
              isValid: true,
              verification: "deterministic" as const,
              derivationSteps: [`${sumLatex}=${previous}`],
              ...sampleFields(checkedSamples),
            };
          }
        }
        return invalidSeries(
          sumLatex,
          "formula_verification_failed",
          checkedSamples
        );
      } catch (error) {
        console.warn(
          "[series.compute] Rejected:",
          error instanceof Error ? error.message : error
        );
        return invalidSeries(sumLatex, errorCode(error), checkedSamples);
      }
    }),

  induction: publicProcedure
    .input(
      z.object({
        lower: expr,
        upper: expr,
        term: expr,
        closedForm: expr,
        lang: z.string().default("en"),
      })
    )
    .output(InductionProofSchema)
    .mutation(({ input }) => {
      try {
        if (
          !verifyClosedForm(
            input.closedForm,
            input.term,
            input.lower,
            input.upper
          )
        )
          return invalidProof("formula_verification_failed");
        const proof = buildInductionProof(input);
        return proof ?? invalidProof("proof_verification_failed");
      } catch (error) {
        return invalidProof(errorCode(error));
      }
    }),

  evaluate: publicProcedure
    .input(
      z.object({
        lower: z.number().int().safe(),
        upper: z.number().int().safe(),
        term: expr,
        closedFormLatex: z.string().max(2000).optional(),
        simplifiedLatex: z.string().max(2000).optional(),
        part1Lower: z.string().max(2000).optional(),
        part1Upper: z.string().max(2000).optional(),
        part1Term: z.string().max(2000).optional(),
        lang: z.string().default("en"),
      })
    )
    .output(NumericResultSchema)
    .mutation(({ input }) => {
      const { lower, upper, term, simplifiedLatex } = input;
      let sumLatex = "";
      const rejected = (errorMsg: string) => ({
        sumLatex,
        exactLatex: "",
        decimalValue: null,
        usedClosedForm: false,
        stepsLatex: [],
        method: "unsupported",
        supported: false,
        errorMsg,
      });
      try {
        compileExpression(term);
        sumLatex = sumNotation(lower, upper, term);
        if (dependsOnN(term)) return rejected("term_depends_on_n");
        const direct = directSum(term, lower, upper);
        if (!simplifiedLatex)
          return {
            sumLatex,
            ...direct,
            decimalValue: direct.decimal,
            usedClosedForm: false,
            stepsLatex: [aligned([`${sumLatex} &= ${direct.exactLatex}`])],
            method: "direct_summation",
            supported: true,
          };
        if (
          input.part1Term &&
          input.part1Term.replace(/\s/g, "") !== term.replace(/\s/g, "")
        )
          return rejected("formula_mismatch");
        const pLower = input.part1Lower ?? "1",
          pUpper = input.part1Upper ?? "n";
        if (!verifyClosedForm(simplifiedLatex, term, pLower, pUpper))
          return rejected("formula_verification_failed");
        const decomposition = decomposeRange(pLower, pUpper, lower, upper);
        if (decomposition.method === "unsupported")
          return rejected("unsupported_range");
        const { blocks, method } = decomposition;
        // Independently validate every actual G(n) value at the chosen n, not only
        // at Part 1's check samples. Failed identities must never reach the UI.
        const values = blocks.map(block => {
          const value = evalLatexExact(simplifiedLatex, block.n);
          const check = directSum(term, block.lower, block.upper);
          if (
            sumLatexValues([value.exactLatex, check.exactLatex], [1, -1])
              .exactLatex !== "0"
          )
            throw new MathInputError(
              "DOMAIN_ERROR",
              "Part 1 formula does not match the selected block"
            );
          return value;
        });
        const total = sumLatexValues(
          values.map(v => v.exactLatex),
          blocks.map(b => b.coefficient)
        );
        if (
          sumLatexValues([total.exactLatex, direct.exactLatex], [1, -1])
            .exactLatex !== "0"
        )
          return rejected("formula_verification_failed");
        const symbol = /n/.test(pLower) && /n/.test(pUpper) ? "G" : "F";
        const substitution = combineBlocks(
          blocks,
          b =>
            `\\left(${simplifiedLatex.replace(/n/g, `\\left(${b.n}\\right)`)}\\right)`
        );
        const stages = blocks.map(b =>
          substitutionStages(simplifiedLatex, b.n)
        );
        const workingRows = [
          `${sumLatex} &= ${combineBlocks(blocks, b => `${symbol}(${b.n})`)}`,
          substitution,
        ];
        for (
          let stage = 0;
          stage < Math.max(0, ...stages.map(s => s.length));
          stage++
        ) {
          let i = 0;
          workingRows.push(
            combineBlocks(blocks, () => {
              const row = stages[i++];
              return `\\left(${row[Math.min(stage, row.length - 1)]}\\right)`;
            })
          );
        }
        if (blocks.length > 1) {
          let i = 0;
          workingRows.push(
            combineBlocks(
              blocks,
              () => `\\left(${values[i++].exactLatex}\\right)`
            )
          );
        }
        workingRows.push(total.exactLatex);
        const working = aligned(workingRows);
        return {
          sumLatex,
          exactLatex: total.exactLatex,
          decimalValue: total.decimal,
          usedClosedForm: true,
          method,
          supported: true,
          decomposition: blocks,
          stepsLatex: [
            `${symbol}(n)=${sumNotation(pLower, pUpper, term)}=${simplifiedLatex}`,
            working,
          ],
        };
      } catch (error) {
        console.warn(
          "[series.evaluate] Rejected:",
          error instanceof Error ? error.message : error
        );
        return rejected(errorCode(error));
      }
    }),
});
