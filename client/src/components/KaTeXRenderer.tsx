import katex from "katex";
import { useMemo } from "react";
interface Props {
  latex: string;
  displayMode?: boolean;
  className?: string;
  errorColor?: string;
}
export default function KaTeXRenderer({
  latex,
  displayMode = false,
  className = "",
  errorColor = "#ff938e",
}: Props) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(latex, {
        displayMode,
        throwOnError: false,
        errorColor,
        trust: false,
        strict: false,
      });
    } catch {
      return null;
    }
  }, [latex, displayMode, errorColor]);
  if (html === null)
    return (
      <span className={className} style={{ color: errorColor }}>
        {latex}
      </span>
    );
  return (
    <span className={className} dangerouslySetInnerHTML={{ __html: html }} />
  );
}
