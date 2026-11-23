import { useState } from "react";
import { BookMarked, ChevronDown } from "lucide-react";
import { useLang } from "@/contexts/LangContext";
import KaTeXRenderer from "./KaTeXRenderer";
const formulas = [
  {
    en: "Sum of first n positive integers",
    zh: "前 n 個正整數之和",
    latex: "\\sum_{r=1}^{n} r = \\frac{n(n+1)}{2}",
  },
  {
    en: "Sum of squares",
    zh: "平方和",
    latex: "\\sum_{r=1}^{n} r^2 = \\frac{n(n+1)(2n+1)}{6}",
  },
  {
    en: "Sum of cubes",
    zh: "立方和",
    latex: "\\sum_{r=1}^{n} r^3 = \\frac{n^2(n+1)^2}{4}",
  },
  {
    en: "Sum of r(r+1)",
    zh: "r(r+1) 之和",
    latex: "\\sum_{r=1}^{n} r(r+1) = \\frac{n(n+1)(n+2)}{3}",
  },
  {
    en: "Sum of r(r+1)(r+2)",
    zh: "r(r+1)(r+2) 之和",
    latex: "\\sum_{r=1}^{n} r(r+1)(r+2) = \\frac{n(n+1)(n+2)(n+3)}{4}",
  },
  {
    en: "Finite geometric series (a ≠ 1)",
    zh: "有限等比級數（a ≠ 1）",
    latex: "\\sum_{r=0}^{n-1} a^r = \\frac{a^n - 1}{a - 1}",
  },
  {
    en: "Telescoping: 1/[r(r+1)]",
    zh: "望遠鏡式：1/[r(r+1)]",
    latex: "\\sum_{r=1}^{n} \\frac{1}{r(r+1)} = \\frac{n}{n+1}",
  },
  { en: "Odd numbers", zh: "奇數之和", latex: "\\sum_{r=1}^{n} (2r-1) = n^2" },
];
export default function FormulaReference() {
  const { lang } = useLang();
  const [open, setOpen] = useState(false);
  return (
    <section className="formula-reference">
      <button
        className="reference-toggle"
        onClick={() => setOpen(value => !value)}
        aria-expanded={open}
        aria-controls="formula-reference-list"
      >
        <span>
          <BookMarked size={17} />
          {lang === "zh"
            ? "標準級數公式 · 隨時查閱"
            : "Standard series identities · a handy reference"}
        </span>
        <ChevronDown size={17} className={open ? "rotate-180" : ""} />
      </button>
      {open && (
        <div id="formula-reference-list" className="reference-grid">
          {formulas.map(formula => (
            <article className="reference-formula" key={formula.en}>
              <p>{lang === "zh" ? formula.zh : formula.en}</p>
              <KaTeXRenderer
                latex={`\\displaystyle ${formula.latex}`}
                displayMode
              />
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
