import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowRight, Check, Compass, Sigma } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { useLang } from "@/contexts/LangContext";
import type { SeriesResult } from "@/lib/seriesTypes";
import Navbar from "@/components/Navbar";
import Part1ClosedForm from "@/components/Part1ClosedForm";
import Part2Induction from "@/components/Part2Induction";
import Part3Numeric from "@/components/Part3Numeric";
import FormulaReference from "@/components/FormulaReference";
import WebsiteTour from "@/components/WebsiteTour";
import KaTeXRenderer from "@/components/KaTeXRenderer";

export default function Home() {
  const { t, lang } = useLang();
  const reducedMotion = useReducedMotion();
  const [activeSection, setActiveSection] = useState("part1");
  const [seriesResult, setSeriesResult] = useState<SeriesResult | null>(null);
  const [term, setTerm] = useState("r");
  const [lower, setLower] = useState("1");
  const [upper, setUpper] = useState("n");
  const [copiedTerm, setCopiedTerm] = useState("");
  const [sourceVersion, setSourceVersion] = useState(0);
  const [tourOpen, setTourOpen] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      entries =>
        entries.forEach(entry => {
          if (entry.isIntersecting) setActiveSection(entry.target.id);
        }),
      { rootMargin: "-15% 0px -65% 0px" }
    );
    ["part1", "part2", "part3"].forEach(id => {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    });
    return () => observer.disconnect();
  }, []);
  const navigate = useCallback(
    (section: string) => {
      document.getElementById(section)?.scrollIntoView({
        behavior: reducedMotion ? "instant" : "smooth",
        block: "start",
      });
      setActiveSection(section);
    },
    [reducedMotion]
  );
  const invalidate = useCallback(() => {
    setSeriesResult(null);
    setCopiedTerm("");
    setSourceVersion(version => version + 1);
  }, []);
  const ready = (
    result: SeriesResult,
    newTerm: string,
    newLower: string,
    newUpper: string
  ) => {
    setSeriesResult(result);
    setTerm(newTerm);
    setLower(newLower);
    setUpper(newUpper);
  };
  const stages =
    lang === "zh"
      ? [
          { id: "part1", title: "推導", text: "從通項到封閉式" },
          { id: "part2", title: "證明", text: "以歸納法理解原因" },
          { id: "part3", title: "重用", text: "改變範圍，精確求值" },
        ]
      : [
          { id: "part1", title: "Derive", text: "A term becomes a formula" },
          { id: "part2", title: "Prove", text: "Understand why it works" },
          { id: "part3", title: "Reuse", text: "New limits. Exact values." },
        ];
  return (
    <div className="studio-site" id="top">
      <a href="#part1" className="skip-link">
        {lang === "zh" ? "跳至計算器" : "Skip to calculator"}
      </a>
      <Navbar
        activeSection={activeSection}
        onNavigate={navigate}
        onLaunchTour={() => setTourOpen(true)}
      />
      <main className="studio-container">
        <section className="hero" aria-labelledby="hero-title">
          <motion.div
            className="hero-copy"
            initial={reducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24 }}
          >
            <div className="hero-eyebrow">
              <span className="live-dot" /> HKDSE M2 <span>/</span>{" "}
              {lang === "zh" ? "級數學習工作室" : "THE SERIES WORKSPACE"}
            </div>
            <h1 id="hero-title">
              {lang === "zh" ? (
                <>
                  從級數出發，
                  <br />
                  <em>看懂每一步。</em>
                </>
              ) : (
                <>
                  See the sum.
                  <br />
                  <em>
                    A clearer way
                    <br className="desktop-break" /> through.
                  </em>
                </>
              )}
            </h1>
            <p>
              {lang === "zh"
                ? "不只得到答案。由封閉式推導、數學歸納法到精確求值，把抽象的級數變成可逐步理解的過程。"
                : "Go beyond the answer. Explore closed forms, follow mathematical induction, and turn a formula into an exact sum — one clear step at a time."}
            </p>
            <div className="hero-actions">
              <button
                className="primary-button"
                onClick={() => navigate("part1")}
              >
                {lang === "zh" ? "開始探索" : "Explore a series"}
                <ArrowDown size={17} />
              </button>
              <button
                className="hero-tour-button"
                onClick={() => setTourOpen(true)}
              >
                <Compass size={18} />
                {lang === "zh" ? "帶我認識網站" : "Show me around"}
              </button>
            </div>
            <div className="hero-footnote">
              <span>EN / 繁中</span>
              <span>
                {lang === "zh" ? "逐步演示" : "Step-by-step walkthroughs"}
              </span>
              <span>
                {lang === "zh"
                  ? "受支援的精確有理數運算"
                  : "Exact arithmetic for supported inputs"}
              </span>
            </div>
          </motion.div>
          <motion.div
            className="hero-math"
            initial={reducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, delay: 0.08 }}
          >
            <div className="math-board-top">
              <span className="micro-label">
                {lang === "zh"
                  ? "一個想法，三種視角"
                  : "ONE IDEA. THREE PERSPECTIVES."}
              </span>
              <span className="board-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            </div>
            <div className="sigma-art" aria-hidden="true">
              <Sigma />
              <span className="orbit-label orbit-top">r = 1, 2, …, n</span>
              <span className="orbit-label orbit-bottom">1 + 2 + 3 + …</span>
            </div>
            <div className="hero-identity">
              <span className="micro-label">
                {lang === "zh" ? "熟悉的起點" : "A FAMILIAR STARTING POINT"}
              </span>
              <KaTeXRenderer
                latex={"\\sum_{r=1}^{n} r = \\frac{n(n+1)}{2}"}
                displayMode
              />
            </div>
            <div className="board-footer">
              <span>
                f(r) <ArrowRight size={13} /> F(n)
              </span>
              <span>
                {lang === "zh"
                  ? "由規律到理解"
                  : "From pattern to understanding"}
              </span>
            </div>
          </motion.div>
        </section>
        <nav
          className="stage-progress"
          aria-label={
            lang === "zh" ? "三階段學習流程" : "Three-stage learning path"
          }
        >
          {stages.map((stage, index) => (
            <button
              key={stage.id}
              onClick={() => navigate(stage.id)}
              className={activeSection === stage.id ? "active" : ""}
              aria-current={activeSection === stage.id ? "step" : undefined}
            >
              <span className="stage-number">
                {index === 0 && seriesResult ? (
                  <Check size={18} />
                ) : (
                  `0${index + 1}`
                )}
              </span>
              <span className="stage-copy">
                <strong>{stage.title}</strong>
                <small>{stage.text}</small>
              </span>
              <ArrowRight className="stage-arrow" size={19} />
            </button>
          ))}
        </nav>
        <div className="workspace-heading">
          <span className="micro-label">
            {lang === "zh" ? "你的計算工作台" : "YOUR WORKSPACE"}
          </span>
          <span>
            {lang === "zh"
              ? "從第一步開始，結果會自然銜接。"
              : "Start at step one. Your result connects the rest."}
          </span>
        </div>
        <FormulaReference />
        <Part1ClosedForm
          onResultReady={ready}
          onCopyTerm={setCopiedTerm}
          onInvalidate={invalidate}
        />
        <Part2Induction
          seriesResult={seriesResult}
          term={term}
          lower={lower}
          upper={upper}
          sourceVersion={sourceVersion}
        />
        <Part3Numeric
          closedFormResult={seriesResult}
          copiedTerm={copiedTerm}
          part1Lower={lower}
          part1Upper={upper}
          part1Term={term}
          sourceVersion={sourceVersion}
        />
      </main>
      <footer className="studio-footer">
        <div className="studio-container">
          <div>
            <strong>series.studio</strong>
            <p>{t.footer}</p>
          </div>
          <p>{t.footerNote}</p>
          <a href="#top">{lang === "zh" ? "返回頂部 ↑" : "Back to top ↑"}</a>
        </div>
      </footer>
      <WebsiteTour
        open={tourOpen}
        onClose={() => setTourOpen(false)}
        onNavigate={navigate}
      />
    </div>
  );
}
