import { useEffect } from "react";
import { BookOpen, Link2 } from "lucide-react";
import { useLang } from "@/contexts/LangContext";
import type { SeriesResult } from "@/lib/seriesTypes";
import { termToLatexPreview } from "@/lib/seriesTypes";
import { trpc } from "@/lib/trpc";
import { useCalculation } from "@/hooks/useCalculation";
import {
  validProof,
  validSeries,
  type PresentedProof,
} from "@/lib/resultPresentation";
import { splitAlignedLatex } from "@/lib/walkthrough";
import AnimatedSteps, { type AnimatedStep } from "./AnimatedSteps";
import KaTeXRenderer from "./KaTeXRenderer";
import MixedMathRenderer from "./MixedMathRenderer";
import { ResultError, SectionHeading, WorkingStatus } from "./StudioUI";

interface Props {
  seriesResult: SeriesResult | null;
  term: string;
  lower: string;
  upper: string;
  sourceVersion?: number;
}
export default function Part2Induction({
  seriesResult,
  term,
  lower,
  upper,
  sourceVersion,
}: Props) {
  const { t, lang } = useLang();
  const calculation = useCalculation<PresentedProof>();
  const mutation = trpc.series.induction.useMutation();
  const sourceKey = JSON.stringify([
    seriesResult,
    term,
    lower,
    upper,
    lang,
    sourceVersion,
  ]);
  useEffect(() => {
    calculation.clear();
  }, [sourceKey, calculation.clear]);
  const hasFormula = validSeries(seriesResult);
  const canGenerate = hasFormula;
  const generate = () => {
    if (!canGenerate || !seriesResult) return;
    const snapshot = {
      lower,
      upper,
      term,
      closedForm: seriesResult.simplifiedLatex,
      lang,
    };
    void calculation.run(
      () => mutation.mutateAsync(snapshot),
      data => {
        const error = data.errorMsg;
        return validProof(data)
          ? undefined
          : error || "proof_verification_failed";
      }
    );
  };
  const proof = calculation.result;
  const math = (latex: string) => (
    <div className="math-surface">
      <KaTeXRenderer latex={latex} displayMode />
    </div>
  );
  const mixed = (content: string) => (
    <div className="math-surface">
      <MixedMathRenderer content={content} />
    </div>
  );
  const phase = (title: string, children: React.ReactNode) => (
    <article className="proof-phase">
      <h4>{title}</h4>
      {children}
    </article>
  );
  let steps: AnimatedStep[] = [];
  let fullWorking: React.ReactNode;
  if (proof && validProof(proof)) {
    const base = (
      <>
        <p className="step-explanation">
          {lang === "zh"
            ? `先檢查 n = ${proof.baseCaseN}。`
            : `First check n = ${proof.baseCaseN}.`}
        </p>
        <div className="base-grid">
          <div>
            <span className="micro-label">{t.lhsLabel}</span>
            {math(proof.baseCaseLHSLatex)}
          </div>
          <div>
            <span className="micro-label">{t.rhsLabel}</span>
            {math(proof.baseCaseRHSLatex)}
          </div>
        </div>
        <p className="verification-note">
          {lang === "zh" ? "基礎步驟檢查通過" : "Base-case check passed"}
        </p>
      </>
    );
    const hypothesis = (
      <>
        <p className="step-explanation">{t.step2Desc}</p>
        {math(proof.hypothesisLatex)}
      </>
    );
    const goal = (
      <>
        <p className="step-explanation">{t.step3Goal}</p>
        {math(proof.inductiveStepGoalLatex)}
      </>
    );
    const lines = proof.inductiveStepWorkingLines.filter(line => line.trim());
    const rows = lines.flatMap(splitAlignedLatex);
    steps = [
      {
        id: "proposition",
        title: t.step0,
        content: math(proof.propositionLatex),
      },
      { id: "base", title: t.step1, content: base },
      { id: "hypothesis", title: t.step2, content: hypothesis },
      { id: "goal", title: t.step3, content: goal },
      ...rows.map((line, index) => ({
        id: `chain-${index}`,
        title: `${lang === "zh" ? "歸納步驟 · 等式" : "Inductive step · equation"} ${index + 1}`,
        content: mixed(line),
      })),
      {
        id: "conclusion",
        title: t.step4,
        content: mixed(proof.conclusionLatex),
      },
    ];
    fullWorking = (
      <div className="full-working">
        {phase(t.step0, math(proof.propositionLatex))}
        {phase(t.step1, base)}
        {phase(t.step2, hypothesis)}
        {phase(
          t.step3,
          <>
            {goal}
            <p className="step-explanation">{t.step3LHS}</p>
            {lines.map((line, index) => (
              <div key={index}>{mixed(line)}</div>
            ))}
          </>
        )}
        {phase(t.step4, mixed(proof.conclusionLatex))}
      </div>
    );
  }
  return (
    <section id="part2" className="studio-section" tabIndex={-1}>
      <SectionHeading
        number="02"
        eyebrow={lang === "zh" ? "由猜想到證明" : "FROM PATTERN TO PROOF"}
        title={t.part2Title}
        description={t.part2Desc}
      />
      <div className="studio-card input-card">
        {!hasFormula ? (
          <div className="empty-state">
            <div className="empty-icon">
              <Link2 size={22} />
            </div>
            <div>
              <h3>
                {lang === "zh"
                  ? "先建立封閉式公式"
                  : "Start with a closed-form formula"}
              </h3>
              <p>
                {lang === "zh"
                  ? "第一部分的有效結果會自動帶入此處。再逐步檢查基礎步驟、歸納假設及等式鏈。"
                  : "A valid result from Part 1 flows here. Then follow the base case, hypothesis and equation chain."}
              </p>
              <a href="#part1" className="inline-link">
                {lang === "zh" ? "返回第一部分 →" : "Go to Part 1 →"}
              </a>
            </div>
          </div>
        ) : !canGenerate ? (
          <ResultError code="unsupported_range" />
        ) : (
          <>
            <span className="micro-label">{t.proofFor}</span>
            <div className="formula-preview proposition">
              <KaTeXRenderer
                latex={`\\displaystyle \\sum_{r=${lower}}^{${upper}} ${termToLatexPreview(term)} = ${seriesResult.simplifiedLatex}`}
                displayMode
              />
            </div>
            <button
              className="teal-button"
              onClick={generate}
              disabled={calculation.loading}
            >
              <BookOpen size={17} />
              {calculation.loading
                ? lang === "zh"
                  ? "生成中…"
                  : "Generating…"
                : t.generateProof}
            </button>
            {calculation.loading && (
              <WorkingStatus>
                {lang === "zh"
                  ? "正在生成並檢查歸納法各個步驟…"
                  : "Generating and checking the induction steps…"}
              </WorkingStatus>
            )}
          </>
        )}
      </div>
      {calculation.error && <ResultError code={calculation.error} />}
      {hasFormula && proof && validProof(proof) && (
        <AnimatedSteps
          title={lang === "zh" ? "數學歸納法" : "Mathematical induction"}
          steps={steps}
          resetKey={JSON.stringify(proof)}
          fullWorking={fullWorking}
        />
      )}
    </section>
  );
}
