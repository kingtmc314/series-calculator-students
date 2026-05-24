// ============================================================
// Home — Main page assembling all three parts
// Design: Dark Academic / Chalkboard
// Responsive: mobile-first, single column; desktop: max-w-4xl centered
// ============================================================
import { useState, useEffect, useRef } from "react";
import { useLang } from "@/contexts/LangContext";
import { SeriesResult } from "@/lib/seriesTypes";
import Navbar from "@/components/Navbar";
import Part1ClosedForm from "@/components/Part1ClosedForm";
import Part2Induction from "@/components/Part2Induction";
import Part3Numeric from "@/components/Part3Numeric";
import { Sigma } from "lucide-react";
import FormulaReference from "@/components/FormulaReference";

export default function Home() {
  const { t } = useLang();
  const [activeSection, setActiveSection] = useState("part1");
  const [seriesResult, setSeriesResult] = useState<SeriesResult | null>(null);
  const [term, setTerm] = useState("r");
  const [lower, setLower] = useState("1");
  const [upper, setUpper] = useState("n");
  const [copiedTerm, setCopiedTerm] = useState("");

  // Intersection observer to track active section
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveSection(entry.target.id);
          }
        });
      },
      { rootMargin: "-30% 0px -60% 0px", threshold: 0 }
    );

    ["part1", "part2", "part3"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        sectionRefs.current[id] = el;
        observer.observe(el);
      }
    });

    return () => observer.disconnect();
  }, []);

  const handleNavigate = (section: string) => {
    const el = document.getElementById(section);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      setActiveSection(section);
    }
  };

  const handleResultReady = (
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

  const handleCopyTerm = (termStr: string) => {
    setCopiedTerm(termStr);
  };

  return (
    <div className="min-h-screen bg-[#1E2433]" style={{ backgroundImage: "radial-gradient(circle at 20% 20%, rgba(107,155,210,0.04) 0%, transparent 50%), radial-gradient(circle at 80% 80%, rgba(212,168,67,0.04) 0%, transparent 50%)" }}>
      <Navbar activeSection={activeSection} onNavigate={handleNavigate} />

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Hero banner */}
        <div className="pt-8 pb-4 sm:pt-12 sm:pb-6 text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-[#D4A843] to-[#B8860B] mb-4 shadow-lg shadow-[#D4A843]/20">
            <Sigma className="w-7 h-7 sm:w-8 sm:h-8 text-[#1E2433]" strokeWidth={2.5} />
          </div>
          <h1
            className="text-3xl sm:text-4xl lg:text-5xl font-bold text-[#E8DFC8] mb-2 leading-tight"
            style={{ fontFamily: "'Cormorant Garamond', serif" }}
          >
            {t.appTitle}
          </h1>
          <p className="text-[#D4A843] text-sm sm:text-base font-medium tracking-widest uppercase mb-3">
            {t.appSubtitle}
          </p>
          <p className="text-[#E8DFC8]/50 text-sm sm:text-base max-w-xl mx-auto leading-relaxed">
            {t.part1Desc}
          </p>

          {/* Section quick-jump pills */}
          <div className="flex flex-wrap justify-center gap-2 mt-6">
            {[
              { id: "part1", label: t.navPart1, num: "01" },
              { id: "part2", label: t.navPart2, num: "02" },
              { id: "part3", label: t.navPart3, num: "03" },
            ].map((s) => (
              <button
                key={s.id}
                onClick={() => handleNavigate(s.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/15 text-[#E8DFC8]/60 hover:text-[#E8DFC8] hover:border-white/30 text-xs transition-all duration-200"
              >
                <span className="text-[#6B9BD2] font-mono">{s.num}</span>
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* Divider */}
        <div className="h-px bg-gradient-to-r from-transparent via-white/10 to-transparent my-4" />

        {/* Formula reference */}
        <FormulaReference />

        {/* Three sections */}
        <Part1ClosedForm
          onResultReady={handleResultReady}
          onCopyTerm={handleCopyTerm}
        />

        <div className="h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />

        <Part2Induction
          seriesResult={seriesResult}
          term={term}
          lower={lower}
          upper={upper}
        />

        <div className="h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />

        <Part3Numeric
          closedFormResult={seriesResult}
          copiedTerm={copiedTerm}
          part1Lower={lower}
          part1Upper={upper}
        />
      </main>

      {/* Footer */}
      <footer className="border-t border-white/8 py-6 mt-4">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center">
          <p className="text-[#E8DFC8]/30 text-xs">{t.footer}</p>
          <p className="text-[#E8DFC8]/20 text-xs mt-1">{t.footerNote}</p>
        </div>
      </footer>
    </div>
  );
}
