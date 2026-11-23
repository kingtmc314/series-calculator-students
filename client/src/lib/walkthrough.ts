/** Pure helpers shared by the step player and its tests. */
export type PlaybackState = {
  index: number;
  playing: boolean;
  showAll: boolean;
};
export type PlaybackAction =
  | {
      type:
        | "next"
        | "previous"
        | "play"
        | "pause"
        | "restart"
        | "tick"
        | "reset";
    }
  | { type: "showAll"; value: boolean };

export function clampStep(index: number, count: number): number {
  if (!Number.isFinite(index) || count <= 0) return 0;
  return Math.max(0, Math.min(Math.floor(index), count - 1));
}

export function advancePlayback(
  state: PlaybackState,
  action: PlaybackAction,
  count: number
): PlaybackState {
  const index = clampStep(state.index, count);
  switch (action.type) {
    case "reset":
      return { index: 0, playing: false, showAll: false };
    case "restart":
      return { index: 0, playing: false, showAll: false };
    case "pause":
      return { ...state, index, playing: false };
    case "showAll":
      return { ...state, index, playing: false, showAll: action.value };
    case "previous":
      return { ...state, index: clampStep(index - 1, count), playing: false };
    case "next":
      return { ...state, index: clampStep(index + 1, count), playing: false };
    case "play":
      return {
        index: index >= count - 1 ? 0 : index,
        playing: count > 1,
        showAll: false,
      };
    case "tick": {
      if (!state.playing || state.showAll) return { ...state, index };
      const next = clampStep(index + 1, count);
      return { ...state, index: next, playing: next < count - 1 };
    }
  }
}

/** Split only top-level rows of a complete aligned environment.
 * Nested matrices, text braces and alignment markers remain intact.
 * Each row retains its aligned wrapper for valid, standalone KaTeX rendering.
 * Unsupported/mixed layouts stay whole rather than breaking a mathematical statement.
 */
export function splitAlignedLatex(content: string): string[] {
  let math = content.trim();
  if (math.startsWith("$$") && math.endsWith("$$"))
    math = math.slice(2, -2).trim();
  else if (math.startsWith("$") && math.endsWith("$"))
    math = math.slice(1, -1).trim();
  else if (math.startsWith("\\[") && math.endsWith("\\]"))
    math = math.slice(2, -2).trim();
  const match = /^\\begin\{aligned\}([\s\S]*)\\end\{aligned\}$/.exec(math);
  if (!match) return content.trim() ? [content] : [];
  const body = match[1];
  const rows: string[] = [];
  let start = 0,
    braces = 0,
    environments = 0;
  for (let i = 0; i < body.length; i++) {
    if (body[i] === "\\") {
      const environment = /^\\(begin|end)\{[^}]+\}/.exec(body.slice(i));
      if (environment) {
        environments += environment[1] === "begin" ? 1 : -1;
        i += environment[0].length - 1;
        continue;
      }
      if (body[i + 1] === "\\" && braces === 0 && environments === 0) {
        rows.push(body.slice(start, i).trim());
        i++;
        // Optional row spacing is layout metadata, not part of the next equation.
        const spacing = /^\s*\[[^\]]*\]/.exec(body.slice(i + 1));
        if (spacing) i += spacing[0].length;
        start = i + 1;
        continue;
      }
      if (body[i + 1] === "{" || body[i + 1] === "}") i++;
    } else if (body[i] === "{") braces++;
    else if (body[i] === "}") braces--;
    if (braces < 0 || environments < 0) return [content];
  }
  if (braces !== 0 || environments !== 0) return [content];
  rows.push(body.slice(start).trim());
  const nonempty = rows.filter(Boolean);
  return nonempty.length > 1
    ? nonempty.map(row => `\\begin{aligned}${row}\\end{aligned}`)
    : [content];
}

/** Deliberately conservative: formatting equivalence, not symbolic equivalence. */
export function sameSeriesTerm(a: string | undefined, b: string): boolean {
  return !!a?.trim() && a.replace(/\s+/g, "") === b.replace(/\s+/g, "");
}

export function parseIntegerBound(value: string): number | null {
  if (!/^-?\d+$/.test(value.trim())) return null;
  const number = Number(value.trim());
  return Number.isSafeInteger(number) ? number : null;
}
