import { useEffect, useState } from "react";
import { Calculator, ClipboardPaste, Link2, Unlink } from "lucide-react";
import { useLang } from "@/contexts/LangContext";
import { SeriesResult, termToLatexPreview } from "@/lib/seriesTypes";
import { trpc } from "@/lib/trpc";
import { useCalculation } from "@/hooks/useCalculation";
import {
  validNumeric,
  validSeries,
  type PresentedNumeric,
} from "@/lib/resultPresentation";
import {
  parseIntegerBound,
  sameSeriesTerm,
  splitAlignedLatex,
} from "@/lib/walkthrough";
import AnimatedSteps from "./AnimatedSteps";
import KaTeXRenderer from "./KaTeXRenderer";
import MixedMathRenderer from "./MixedMathRenderer";
import {
  MathField,
  ResultError,
  SectionHeading,
  WorkingStatus,
} from "./StudioUI";

interface Props {
  closedFormResult: SeriesResult | null;
  copiedTerm: string;
  part1Lower?: string;
  part1Upper?: string;
  part1Term?: string;
  sourceVersion?: number;
}
export default function Part3Numeric({
  closedFormResult,
  copiedTerm,
  part1Lower,
  part1Upper,
  part1Term,
  sourceVersion,
}: Props) {
  const { t, lang } = useLang();
  const [lower, setLower] = useState("1");
  const [upper, setUpper] = useState("10");
  const [term, setTerm] = useState("");
  const calculation = useCalculation<PresentedNumeric>();
  const mutation = trpc.series.evaluate.useMutation();
  const sourceKey = JSON.stringify([
    closedFormResult,
    part1Lower,
    part1Upper,
    part1Term,
    sourceVersion,
  ]);
  useEffect(() => {
    calculation.clear();
  }, [sourceKey, calculation.clear]);
  const change = (setter: (value: string) => void, value: string) => {
    calculation.clear();
    setter(value);
  };
  const hasFormula = validSeries(closedFormResult);
  const matchingTerm = sameSeriesTerm(part1Term, term);
  const canReuse = hasFormula && matchingTerm;
  const evaluate = () => {
    const lo = parseIntegerBound(lower),
      hi = parseIntegerBound(upper);
    if (lo === null || hi === null || lo > hi) {
      calculation.fail("invalid_range");
      return;
    }
    if (!term.trim()) {
      calculation.fail("invalid_input");
      return;
    }
    const snapshot = {
      lower: lo,
      upper: hi,
      term: term.trim(),
      lang,
      // Never attach a stale/different formula. Direct summation remains available.
      ...(canReuse && closedFormResult
        ? {
            closedFormLatex: closedFormResult.closedFormLatex,
            simplifiedLatex: closedFormResult.simplifiedLatex,
            part1Lower,
            part1Upper,
            part1Term,
          }
        : {}),
    };
    void calculation.run(
      () => mutation.mutateAsync(snapshot),
      data => {
        const error = data.errorMsg;
        return validNumeric(data) ? undefined : error || "computation_failed";
      }
    );
  };
  const result = calculation.result;
  const lines = result?.stepsLatex?.filter(line => line.trim()) ?? [];
  const rows = lines.flatMap(splitAlignedLatex);
  return (
    <section id="part3" className="studio-section" tabIndex={-1}>
      <SectionHeading
        number="03"
        eyebrow={lang === "zh" ? "讓公式派上用場" : "PUT THE FORMULA TO WORK"}
        title={t.part3Title}
        description={t.part3Desc}
      />
      <div className="studio-card input-card">
        <div
          className={`formula-status ${canReuse ? "connected" : "disconnected"}`}
        >
          {canReuse ? <Link2 size={18} /> : <Unlink size={18} />}
          <div>
            <strong>
              {canReuse
                ? lang === "zh"
                  ? "已連接第一部分的同通項公式"
                  : "Matching Part 1 formula connected"
                : lang === "zh"
                  ? "直接求和模式"
                  : "Direct-summation mode"}
            </strong>
            <p>
              {canReuse
                ? lang === "zh"
                  ? "系統會檢查上下限是否可使用此公式。"
                  : "The calculator will check whether this range can reuse the formula."
                : hasFormula && term.trim() && !matchingTerm
                  ? lang === "zh"
                    ? "通項與第一部分不同，已停用公式重用。仍可直接求和，或回到第一部分重新推導。"
                    : "The term differs from Part 1, so formula reuse is off. Evaluate directly, or derive this term in Part 1."
                  : hasFormula
                    ? lang === "zh"
                      ? "第一部分公式已就緒。請貼上或輸入相同通項，連接公式重用。"
                      : "Your Part 1 formula is ready. Paste or enter the same term to connect formula reuse."
                    : t.noFormulaWarning}
            </p>
          </div>
        </div>
        <div className="numeric-input-grid">
          <MathField
            label={t.numLower}
            hint={
              lower && parseIntegerBound(lower) === null
                ? lang === "zh"
                  ? "必須為安全範圍內的整數"
                  : "Use a safe integer"
                : t.numLowerHint
            }
            value={lower}
            onChange={value => change(setLower, value)}
            placeholder="1"
            numeric
          />
          <MathField
            label={t.numUpper}
            hint={
              upper && parseIntegerBound(upper) === null
                ? lang === "zh"
                  ? "必須為安全範圍內的整數"
                  : "Use a safe integer"
                : t.numUpperHint
            }
            value={upper}
            onChange={value => change(setUpper, value)}
            placeholder="10"
            numeric
          />
        </div>
        <MathField
          label={t.numTerm}
          value={term}
          hint={t.numTermHint}
          onChange={value => change(setTerm, value)}
          placeholder="r"
        >
          <button
            className="paste-button"
            onClick={() => change(setTerm, copiedTerm)}
            disabled={!copiedTerm}
            aria-label={t.pasteFromPart1}
            title={t.pasteFromPart1}
          >
            <ClipboardPaste size={17} />
            <span>{t.pasteFromPart1}</span>
          </button>
        </MathField>
        {lower &&
          upper &&
          term &&
          parseIntegerBound(lower) !== null &&
          parseIntegerBound(upper) !== null && (
            <div className="formula-preview">
              <span className="micro-label">
                {lang === "zh" ? "即時預覽" : "LIVE PREVIEW"}
              </span>
              <KaTeXRenderer
                latex={`\\displaystyle \\sum_{r=${lower}}^{${upper}} ${termToLatexPreview(term)}`}
                displayMode
              />
            </div>
          )}
        <div className="action-row">
          <button
            className="primary-button"
            onClick={evaluate}
            disabled={calculation.loading}
          >
            <Calculator size={17} />
            {calculation.loading ? t.calculating : t.evaluate}
          </button>
        </div>
        {calculation.loading && (
          <WorkingStatus>
            {lang === "zh"
              ? "正在計算精確求和值…"
              : "Calculating the exact sum…"}
          </WorkingStatus>
        )}
      </div>
      {calculation.error && <ResultError code={calculation.error} />}
      {result && validNumeric(result) && (
        <div className="result-stack">
          <div className="studio-card result-card">
            <div className="result-card-top">
              <span className="micro-label">{t.numResult}</span>
              <span className="status-badge">
                {result.method === "split_sum"
                  ? lang === "zh"
                    ? "分拆求和"
                    : "Split sum"
                  : result.usedClosedForm
                    ? lang === "zh"
                      ? "封閉式"
                      : "Closed form"
                    : lang === "zh"
                      ? "直接求和"
                      : "Direct sum"}
              </span>
            </div>
            <div className="result-equation">
              <KaTeXRenderer
                latex={`\\displaystyle ${result.sumLatex} = ${result.exactLatex}`}
                displayMode
              />
            </div>
            {result.decimalValue !== null &&
              Number.isFinite(result.decimalValue) &&
              !Number.isInteger(result.decimalValue) && (
                <p className="decimal-result">
                  {t.decimalValue}
                  <span>≈ {result.decimalValue.toPrecision(10)}</span>
                </p>
              )}
            {!!result.decomposition?.length && (
              <div className="decomposition">
                <span className="micro-label">
                  {lang === "zh" ? "公式重用的範圍分拆" : "RANGE DECOMPOSITION"}
                </span>
                {result.decomposition.map((piece, index) => (
                  <div key={index}>
                    <KaTeXRenderer
                      latex={`${piece.coefficient} \\times \\sum_{r=${piece.lower}}^{${piece.upper}} ${termToLatexPreview(term)} \\quad (n=${piece.n})`}
                      displayMode
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
          {rows.length > 0 && (
            <AnimatedSteps
              title={t.substituting}
              resetKey={JSON.stringify(result)}
              steps={rows.map((line, index) => ({
                id: `numeric-${index}`,
                title: `${lang === "zh" ? "計算" : "Calculation"} ${index + 1}`,
                content: (
                  <div className="math-surface">
                    <MixedMathRenderer content={line} />
                  </div>
                ),
              }))}
              fullWorking={
                <div className="full-working">
                  {lines.map((line, index) => (
                    <div key={index} className="math-surface">
                      <MixedMathRenderer content={line} />
                    </div>
                  ))}
                </div>
              }
            />
          )}
        </div>
      )}
    </section>
  );
}
