import { useEffect, useState } from "react";
import {
  Calculator,
  Check,
  ChevronDown,
  Copy,
  Lightbulb,
  ArrowRight,
} from "lucide-react";
import { useLang } from "@/contexts/LangContext";
import { SeriesResult, termToLatexPreview } from "@/lib/seriesTypes";
import { trpc } from "@/lib/trpc";
import { useCalculation } from "@/hooks/useCalculation";
import { validSeries, type PresentedSeries } from "@/lib/resultPresentation";
import { splitAlignedLatex } from "@/lib/walkthrough";
import KaTeXRenderer from "./KaTeXRenderer";
import MixedMathRenderer from "./MixedMathRenderer";
import AnimatedSteps from "./AnimatedSteps";
import {
  MathField,
  ResultError,
  SectionHeading,
  WorkingStatus,
} from "./StudioUI";

interface Props {
  onResultReady: (
    result: SeriesResult,
    term: string,
    lower: string,
    upper: string
  ) => void;
  onCopyTerm: (term: string) => void;
  onInvalidate?: () => void;
}
export default function Part1ClosedForm({
  onResultReady,
  onCopyTerm,
  onInvalidate,
}: Props) {
  const { t, lang } = useLang();
  const [lower, setLower] = useState("1");
  const [upper, setUpper] = useState("n");
  const [term, setTerm] = useState("r");
  const [copied, setCopied] = useState(false);
  const [showExamples, setShowExamples] = useState(false);
  const calculation = useCalculation<PresentedSeries>();
  const mutation = trpc.series.compute.useMutation();
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const invalidate = () => {
    calculation.clear();
    setCopied(false);
    onInvalidate?.();
  };
  const change = (setter: (value: string) => void, value: string) => {
    invalidate();
    setter(value);
  };
  const handleCalculate = () => {
    onInvalidate?.();
    setCopied(false);
    if (!lower.trim() || !upper.trim() || !term.trim()) {
      calculation.fail("invalid_input");
      return;
    }
    const snapshot = {
      lower: lower.trim(),
      upper: upper.trim(),
      term: term.trim(),
      lang,
    };
    void calculation.run(
      () => mutation.mutateAsync(snapshot),
      data => {
        const error = data.errorMsg;
        return validSeries(data)
          ? undefined
          : error || "formula_verification_failed";
      },
      data => onResultReady(data, snapshot.term, snapshot.lower, snapshot.upper)
    );
  };
  const result = calculation.result;
  const derivation = result?.derivationSteps?.filter(line => line.trim()) ?? [];
  const rows = derivation.flatMap(splitAlignedLatex);
  const examples = t.examples as unknown as Array<{
    label: string;
    lower: string;
    upper: string;
    term: string;
  }>;
  return (
    <section id="part1" className="studio-section" tabIndex={-1}>
      <SectionHeading
        number="01"
        eyebrow={lang === "zh" ? "建立你的公式" : "BUILD YOUR FORMULA"}
        title={t.part1Title}
        description={t.part1Desc}
      />
      <div className="studio-card input-card">
        <div className="input-card-top">
          <span className="micro-label">
            {lang === "zh" ? "級數設定" : "SERIES SETUP"}
          </span>
          <span className="variable-note">
            r = {lang === "zh" ? "求和變數" : "summation variable"}
          </span>
        </div>
        <div className="series-input-grid">
          <MathField
            label={t.lowerLimit}
            hint={t.lowerLimitHint}
            value={lower}
            onChange={value => change(setLower, value)}
            placeholder="1"
          />
          <MathField
            label={t.upperLimit}
            hint={t.upperLimitHint}
            value={upper}
            onChange={value => change(setUpper, value)}
            placeholder="n"
          />
          <MathField
            label={t.generalTerm}
            hint={t.generalTermHint}
            value={term}
            onChange={value => change(setTerm, value)}
            placeholder="r"
          />
        </div>
        {lower && upper && term && (
          <div className="formula-preview">
            <span className="micro-label">
              {lang === "zh" ? "即時預覽" : "LIVE PREVIEW"}
            </span>
            <KaTeXRenderer
              latex={`\\displaystyle \\sum_{r=${termToLatexPreview(lower)}}^{${termToLatexPreview(upper)}} ${termToLatexPreview(term)}`}
              displayMode
            />
          </div>
        )}
        <div className="action-row">
          <button
            className="primary-button"
            onClick={handleCalculate}
            disabled={calculation.loading}
          >
            <Calculator size={17} />
            {calculation.loading ? t.calculating : t.calculate}
            <ArrowRight size={16} />
          </button>
          <button
            className="secondary-button"
            onClick={() => setShowExamples(value => !value)}
            aria-expanded={showExamples}
            aria-controls="series-examples"
          >
            <Lightbulb size={16} />
            {t.exampleLabel}
            <ChevronDown
              size={15}
              className={showExamples ? "rotate-180" : ""}
            />
          </button>
        </div>
        {showExamples && (
          <div id="series-examples" className="examples-grid">
            {examples.map(example => (
              <button
                key={example.label}
                onClick={() => {
                  invalidate();
                  setLower(example.lower);
                  setUpper(example.upper);
                  setTerm(example.term);
                  setShowExamples(false);
                }}
              >
                <strong>{example.label}</strong>
                <span>
                  Σ {example.term}, r={example.lower}…{example.upper}
                </span>
              </button>
            ))}
          </div>
        )}
        {calculation.loading && (
          <WorkingStatus>
            {lang === "zh"
              ? "正在推導並檢查公式，請稍候…"
              : "Deriving and checking the formula…"}
          </WorkingStatus>
        )}
      </div>
      {calculation.error && <ResultError code={calculation.error} />}
      {result && validSeries(result) && (
        <div className="result-stack">
          <div className="studio-card result-card">
            <div className="result-card-top">
              <span className="micro-label">{t.simplifiedResult}</span>
              <span className="status-badge">
                {result.seriesType.replace(/_/g, " ")}
              </span>
            </div>
            <div className="result-equation">
              <KaTeXRenderer
                latex={`\\displaystyle ${result.sumLatex} = ${result.simplifiedLatex}`}
                displayMode
              />
            </div>
            {result.verification && (
              <p className="verification-note">
                <Check size={15} />
                {result.verification === "deterministic"
                  ? lang === "zh"
                    ? "已通過確定性代數驗證"
                    : "Deterministic algebraic verification passed"
                  : lang === "zh"
                    ? "已檢查樣本值；樣本檢查並非一般性證明"
                    : "Sample values checked; sample checks are not a general proof"}
              </p>
            )}
            {result.sampleExactLatex?.length || result.sampleValues?.length ? (
              <div className="sample-panel">
                <span className="micro-label">
                  {lang === "zh" ? "樣本求和值" : "SAMPLE SUMS"}
                </span>
                <div className="sample-grid">
                  {(result.sampleExactLatex?.length
                    ? result.sampleExactLatex
                    : (result.sampleValues?.map(value =>
                        Number.isFinite(value) ? String(value) : ""
                      ) ?? [])
                  ).map((value, index) => (
                    <div key={index}>
                      <span>
                        {result.verificationNs?.[index] !== undefined
                          ? `n = ${result.verificationNs[index]}`
                          : `${lang === "zh" ? "樣本" : "Sample"} ${index + 1}`}
                      </span>
                      {value ? <KaTeXRenderer latex={value} /> : <span>—</span>}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            <button
              className="secondary-button transfer-button"
              onClick={() => {
                onCopyTerm(term.trim());
                setCopied(true);
              }}
            >
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied ? t.copied : t.copyTerm}
              <ArrowRight size={15} />
            </button>
          </div>
          {rows.length > 0 && (
            <AnimatedSteps
              title={lang === "zh" ? "封閉式推導" : "Closed-form derivation"}
              resetKey={JSON.stringify(result)}
              steps={rows.map((line, index) => ({
                id: `derive-${index}`,
                title: `${lang === "zh" ? "推導" : "Derivation"} ${index + 1}`,
                content: (
                  <div className="math-surface">
                    <MixedMathRenderer content={line} />
                  </div>
                ),
              }))}
              fullWorking={
                <div className="full-working">
                  {derivation.map((line, index) => (
                    <div className="math-surface" key={index}>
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
