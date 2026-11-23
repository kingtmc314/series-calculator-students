import { useEffect, useId, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import { useLang } from "@/contexts/LangContext";
import {
  advancePlayback,
  clampStep,
  type PlaybackAction,
  type PlaybackState,
} from "@/lib/walkthrough";

export type AnimatedStep = { id: string; title: string; content: ReactNode };
interface Props {
  steps: AnimatedStep[];
  title: string;
  resetKey?: string;
  fullWorking?: ReactNode;
}

export default function AnimatedSteps({
  steps,
  title,
  resetKey = "",
  fullWorking,
}: Props) {
  const { lang } = useLang();
  const reducedMotion = useReducedMotion();
  const id = useId();
  const [state, setState] = useState<PlaybackState>({
    index: 0,
    playing: false,
    showAll: false,
  });
  const [speed, setSpeed] = useState(1);
  const send = (action: PlaybackAction) =>
    setState(previous => advancePlayback(previous, action, steps.length));
  useEffect(() => {
    setState({ index: 0, playing: false, showAll: false });
  }, [resetKey]);
  useEffect(() => {
    if (reducedMotion) setState(previous => ({ ...previous, playing: false }));
  }, [reducedMotion]);
  useEffect(() => {
    if (!state.playing || state.showAll || reducedMotion) return;
    const timer = window.setTimeout(
      () =>
        setState(previous =>
          advancePlayback(previous, { type: "tick" }, steps.length)
        ),
      3200 / speed
    );
    return () => window.clearTimeout(timer);
  }, [
    state.playing,
    state.showAll,
    state.index,
    speed,
    steps.length,
    reducedMotion,
  ]);
  if (!steps.length) return null;
  const index = clampStep(state.index, steps.length);
  const current = steps[index];
  const label = (en: string, zh: string) => (lang === "zh" ? zh : en);
  return (
    <section className="step-player" aria-label={title}>
      <div className="player-heading">
        <div>
          <span className="micro-label">
            {label("STEP WALKTHROUGH", "逐步演示")}
          </span>
          <h3>{title}</h3>
        </div>
        <label className="full-toggle">
          <input
            type="checkbox"
            checked={state.showAll}
            onChange={e => send({ type: "showAll", value: e.target.checked })}
            aria-controls={`${id}-working`}
          />
          <span>{label("Full working", "完整步驟")}</span>
        </label>
      </div>
      <div className="player-controls">
        <button
          type="button"
          className="player-play"
          onClick={() => send({ type: state.playing ? "pause" : "play" })}
          disabled={!!reducedMotion || steps.length < 2}
          aria-label={
            state.playing
              ? label("Pause walkthrough", "暫停演示")
              : label("Play walkthrough", "播放演示")
          }
          title={
            reducedMotion
              ? label(
                  "Automatic playback is off for reduced motion",
                  "減少動態模式下已關閉自動播放"
                )
              : undefined
          }
        >
          {state.playing ? <Pause size={16} /> : <Play size={16} />}
          <span>
            {state.playing ? label("Pause", "暫停") : label("Play", "播放")}
          </span>
        </button>
        <button
          type="button"
          className="icon-button"
          disabled={index === 0 || state.showAll}
          onClick={() => send({ type: "previous" })}
          aria-label={label("Previous step", "上一步")}
        >
          <ChevronLeft size={18} />
        </button>
        <span
          className="step-counter"
          role="status"
          aria-live={state.playing ? "off" : "polite"}
        >
          {state.showAll
            ? label("All steps", "所有步驟")
            : `${index + 1} / ${steps.length}`}
        </span>
        <button
          type="button"
          className="icon-button"
          disabled={index >= steps.length - 1 || state.showAll}
          onClick={() => send({ type: "next" })}
          aria-label={label("Next step", "下一步")}
        >
          <ChevronRight size={18} />
        </button>
        <button
          type="button"
          className="icon-button"
          onClick={() => send({ type: "restart" })}
          aria-label={label("Restart walkthrough", "重新開始演示")}
          title={label("Restart", "重新開始")}
        >
          <RotateCcw size={16} />
        </button>
        <label className="speed-control" htmlFor={`${id}-speed`}>
          {label("Speed", "速度")}
          <select
            id={`${id}-speed`}
            value={speed}
            disabled={!!reducedMotion}
            onChange={e => setSpeed(Number(e.target.value))}
          >
            <option value={0.5}>0.5×</option>
            <option value={1}>1×</option>
            <option value={1.5}>1.5×</option>
            <option value={2}>2×</option>
          </select>
        </label>
      </div>
      {reducedMotion && (
        <p className="motion-note">
          {label(
            "Reduced motion is on. Use the arrows to move at your own pace.",
            "已啟用減少動態。請使用箭頭按自己的步調閱讀。"
          )}
        </p>
      )}
      <div className="step-track" aria-hidden="true">
        {steps.map((step, i) => (
          <span
            key={step.id}
            className={state.showAll || i <= index ? "filled" : ""}
          />
        ))}
      </div>
      <div id={`${id}-working`} className="player-body">
        {state.showAll ? (
          (fullWorking ?? (
            <div className="full-working">
              {steps.map((step, i) => (
                <article key={step.id} className="working-step">
                  <div className="working-step-title">
                    <span>{String(i + 1).padStart(2, "0")}</span>
                    <h4>{step.title}</h4>
                  </div>
                  {step.content}
                </article>
              ))}
            </div>
          ))
        ) : (
          <AnimatePresence mode="wait" initial={false}>
            <motion.article
              key={current.id}
              className="working-step"
              initial={reducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -5 }}
              transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            >
              <div className="working-step-title">
                <span>{String(index + 1).padStart(2, "0")}</span>
                <h4>{current.title}</h4>
              </div>
              {current.content}
            </motion.article>
          </AnimatePresence>
        )}
      </div>
    </section>
  );
}
