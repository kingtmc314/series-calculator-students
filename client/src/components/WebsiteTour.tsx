import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Compass, X } from "lucide-react";
import { useLang } from "@/contexts/LangContext";

interface Props {
  open: boolean;
  onClose: () => void;
  onNavigate: (section: string) => void;
}
export default function WebsiteTour({ open, onClose, onNavigate }: Props) {
  const { lang } = useLang();
  const [index, setIndex] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const navigateRef = useRef(onNavigate);
  navigateRef.current = onNavigate;
  const steps =
    lang === "zh"
      ? [
          {
            target: "part1",
            title: "1 · 推導你的級數",
            text: "輸入上下限及通項（求和變數為 r），或選擇範例。按「計算」後，閱讀公式及可用的推導步驟。修改輸入會清除舊結果及下游公式。",
          },
          {
            target: "part2",
            title: "2 · 逐步檢查證明",
            text: "有效的第一部分公式會自動帶入。上限為 n 或 2n 時可生成歸納法證明；使用播放、箭頭及「完整步驟」檢查基礎步驟、假設與每行等式。",
          },
          {
            target: "part3",
            title: "3 · 重用公式求值",
            text: "先在第一部分按「複製通項」，再於此處貼上並輸入整數上下限。只有相同通項才會重用公式；不同通項改用直接求和。計算後可逐步閱讀求值過程。",
          },
        ]
      : [
          {
            target: "part1",
            title: "1 · Derive your series",
            text: "Enter the limits and a term in r, or choose an example. Calculate to see the formula and available derivation steps. Editing inputs clears the old result and downstream formula.",
          },
          {
            target: "part2",
            title: "2 · Follow the proof",
            text: "A valid Part 1 formula flows here automatically. With upper limit n or 2n, generate an induction proof. Play, use the arrows or show Full working to inspect the base case, hypothesis and each equation.",
          },
          {
            target: "part3",
            title: "3 · Reuse and evaluate",
            text: "Copy the term in Part 1, paste it here and enter integer limits. Only matching terms reuse the formula; different terms use direct summation. Follow the calculation rows after evaluating.",
          },
        ];
  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement as HTMLElement;
    setIndex(0);
    close.current?.focus({ preventScroll: true });
    return () => {
      previousFocus.current?.focus({ preventScroll: true });
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const targetId = ["part1", "part2", "part3"][index];
    navigateRef.current(targetId);
    const target = document.getElementById(targetId);
    target?.setAttribute("data-tour-active", "true");
    return () => target?.removeAttribute("data-tour-active");
  }, [open, index]);
  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);
  if (!open) return null;
  const step = steps[index];
  return (
    <div
      ref={panel}
      className="tour-panel"
      role="dialog"
      aria-modal="false"
      aria-labelledby="tour-title"
      aria-describedby="tour-text"
    >
      <div className="tour-top">
        <span className="micro-label">
          <Compass size={15} />
          {lang === "zh" ? "網站導覽" : "QUICK TOUR"} · {index + 1}/3
        </span>
        <button
          ref={close}
          className="icon-button"
          onClick={onClose}
          aria-label={lang === "zh" ? "關閉導覽" : "Close tour"}
        >
          <X size={18} />
        </button>
      </div>
      <div aria-live="polite">
        <h3 id="tour-title">{step.title}</h3>
        <p id="tour-text">{step.text}</p>
      </div>
      <div className="tour-actions">
        <button
          className="secondary-button"
          disabled={index === 0}
          onClick={() => setIndex(value => value - 1)}
        >
          <ChevronLeft size={16} />
          {lang === "zh" ? "上一步" : "Previous"}
        </button>
        <button
          className="inline-link"
          onClick={() => {
            onNavigate(step.target);
            document
              .getElementById(step.target)
              ?.focus({ preventScroll: true });
          }}
        >
          {lang === "zh" ? "前往此部分" : "Go to section"}
        </button>
        <button
          className="teal-button"
          onClick={() =>
            index === 2 ? onClose() : setIndex(value => value + 1)
          }
        >
          {index === 2
            ? lang === "zh"
              ? "完成"
              : "Finish"
            : lang === "zh"
              ? "下一步"
              : "Next"}
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
