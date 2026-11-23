import { describe, expect, it } from "vitest";
import {
  advancePlayback,
  clampStep,
  parseIntegerBound,
  sameSeriesTerm,
  splitAlignedLatex,
} from "../client/src/lib/walkthrough";
import {
  validNumeric,
  validProof,
  validSeries,
  friendlyError,
} from "../client/src/lib/resultPresentation";

describe("walkthrough playback", () => {
  const initial = { index: 0, playing: false, showAll: false };
  it("clamps boundaries including empty and invalid input", () => {
    expect(clampStep(-2, 3)).toBe(0);
    expect(clampStep(99, 3)).toBe(2);
    expect(clampStep(NaN, 3)).toBe(0);
    expect(clampStep(3, 0)).toBe(0);
    expect(advancePlayback(initial, { type: "previous" }, 3)).toEqual(initial);
  });
  it("stops automatically at the last step and replays from the beginning", () => {
    let state = advancePlayback(initial, { type: "play" }, 3);
    state = advancePlayback(state, { type: "tick" }, 3);
    expect(state).toEqual({ index: 1, playing: true, showAll: false });
    state = advancePlayback(state, { type: "tick" }, 3);
    expect(state).toEqual({ index: 2, playing: false, showAll: false });
    expect(advancePlayback(state, { type: "play" }, 3)).toEqual({
      ...initial,
      playing: true,
    });
  });
  it("pauses on manual actions and full-working mode; restart clears both modes", () => {
    const playing = { ...initial, index: 1, playing: true };
    expect(advancePlayback(playing, { type: "next" }, 4).playing).toBe(false);
    const full = advancePlayback(playing, { type: "showAll", value: true }, 4);
    expect(full.playing).toBe(false);
    expect(advancePlayback(full, { type: "tick" }, 4).index).toBe(1);
    expect(advancePlayback(full, { type: "restart" }, 4)).toEqual(initial);
    expect(advancePlayback(initial, { type: "play" }, 1).playing).toBe(false);
  });
});
describe("aligned equation parsing", () => {
  it("creates independently renderable rows without losing alignment markers", () => {
    expect(
      splitAlignedLatex(
        String.raw`\begin{aligned}S &= F(k) \\ &= F(k+1)\end{aligned}`
      )
    ).toEqual([
      String.raw`\begin{aligned}S &= F(k)\end{aligned}`,
      String.raw`\begin{aligned}&= F(k+1)\end{aligned}`,
    ]);
  });
  it("retains nested matrix rows and ignores row-spacing metadata", () => {
    const rows = splitAlignedLatex(
      String.raw`$$\begin{aligned}A &= \begin{matrix}1&2\\3&4\end{matrix} \\[6pt] &= B\end{aligned}$$`
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain(String.raw`1&2\\3&4`);
    expect(rows[1]).not.toContain("6pt");
  });
  it("does not split text braces or damage unsupported mixed content", () => {
    expect(
      splitAlignedLatex(
        String.raw`\begin{aligned}x &= \text{a\\b} \\ &= y\end{aligned}`
      )
    ).toHaveLength(2);
    const mixed = String.raw`Hence $x=y$. \begin{aligned}x&=y\\&=z\end{aligned}`;
    expect(splitAlignedLatex(mixed)).toEqual([mixed]);
    expect(splitAlignedLatex(" ")).toEqual([]);
    expect(splitAlignedLatex("x=y")).toEqual(["x=y"]);
  });
});
describe("input and output guards", () => {
  it("only reuses terms differing in whitespace, never a different expression", () => {
    expect(sameSeriesTerm("r * (r+1)", "r*(r+1)")).toBe(true);
    expect(sameSeriesTerm("r", "r^2")).toBe(false);
    expect(sameSeriesTerm(undefined, "r")).toBe(false);
  });
  it("rejects partial, fractional, unsafe and nonnumeric integer input", () => {
    expect(parseIntegerBound(" 10 ")).toBe(10);
    for (const value of ["10abc", "1.5", "1e3", "", "9007199254740992"])
      expect(parseIntegerBound(value)).toBeNull();
  });
  it("does not label empty or errored output successful", () => {
    expect(
      validSeries({
        isValid: true,
        sumLatex: "",
        closedFormLatex: "",
        simplifiedLatex: "",
        seriesType: "linear",
      })
    ).toBe(false);
    expect(
      validNumeric({
        sumLatex: "S",
        exactLatex: "0",
        decimalValue: 0,
        usedClosedForm: false,
        stepsLatex: [],
        errorMsg: "invalid_range",
      })
    ).toBe(false);
    expect(
      validNumeric({
        sumLatex: "S",
        exactLatex: "0",
        decimalValue: 0,
        usedClosedForm: false,
        stepsLatex: [],
        supported: false,
      })
    ).toBe(false);
    expect(
      validNumeric({
        sumLatex: "S",
        exactLatex: "0",
        decimalValue: 0,
        usedClosedForm: false,
        stepsLatex: [],
      })
    ).toBe(true);
    expect(validProof(null)).toBe(false);
    expect(friendlyError("resource_limit", "zh")).toContain("超出");
    expect(friendlyError("unknown", "en")).toContain("could not be completed");
  });
});
