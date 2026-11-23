import { Fragment, useMemo } from "react";
import KaTeXRenderer from "./KaTeXRenderer";
interface Props {
  content: string;
  className?: string;
  errorColor?: string;
}
/** Plain text remains React text, never interpreted as HTML. Math is rendered by untrusted KaTeX. */
export default function MixedMathRenderer({
  content,
  className = "",
  errorColor = "#ff938e",
}: Props) {
  const segments = useMemo(() => {
    const expression = /\$\$([\s\S]*?)\$\$|\$([^$\n]+)\$/g;
    const pieces: Array<{ text: string; math: boolean; display: boolean }> = [];
    let start = 0;
    let match: RegExpExecArray | null;
    while ((match = expression.exec(content)) !== null) {
      const index = match.index ?? 0;
      if (index > start)
        pieces.push({
          text: content.slice(start, index),
          math: false,
          display: false,
        });
      pieces.push({
        text: (match[1] ?? match[2]).trim(),
        math: true,
        display: match[1] !== undefined,
      });
      start = index + match[0].length;
    }
    if (!pieces.length) return [{ text: content, math: true, display: true }];
    if (start < content.length)
      pieces.push({ text: content.slice(start), math: false, display: false });
    return pieces;
  }, [content]);
  if (!content) return null;
  return (
    <span className={className}>
      {segments.map((segment, index) => (
        <Fragment key={index}>
          {segment.math ? (
            <KaTeXRenderer
              latex={segment.text}
              displayMode={segment.display}
              errorColor={errorColor}
            />
          ) : (
            segment.text
          )}
        </Fragment>
      ))}
    </span>
  );
}
