import { useId, type ReactNode } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { useLang } from "@/contexts/LangContext";
import { friendlyError } from "@/lib/resultPresentation";

export function SectionHeading({
  number,
  title,
  description,
  eyebrow,
}: {
  number: string;
  title: string;
  description: string;
  eyebrow: string;
}) {
  return (
    <header className="section-heading">
      <div className="section-eyebrow">
        <span>{number}</span>
        {eyebrow}
      </div>
      <h2>{title}</h2>
      <p>{description}</p>
    </header>
  );
}
export function MathField({
  label,
  hint,
  value,
  onChange,
  placeholder,
  numeric = false,
  children,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  numeric?: boolean;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="math-field">
      <label htmlFor={id}>{label}</label>
      <div className="field-row">
        <input
          id={id}
          type="text"
          inputMode={numeric ? "numeric" : "text"}
          autoComplete="off"
          spellCheck={false}
          aria-describedby={hint ? `${id}-hint` : undefined}
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder}
        />
        {children}
      </div>
      {hint && <p id={`${id}-hint`}>{hint}</p>}
    </div>
  );
}
export function ResultError({ code }: { code?: string }) {
  const { lang } = useLang();
  return (
    <div className="result-error" role="alert">
      <AlertTriangle size={20} aria-hidden="true" />
      <div>
        <strong>
          {lang === "zh"
            ? "未能完成此步驟"
            : "This step could not be completed"}
        </strong>
        <p>{friendlyError(code, lang)}</p>
      </div>
    </div>
  );
}
export function WorkingStatus({ children }: { children: ReactNode }) {
  return (
    <div className="working-status" role="status">
      <Loader2 size={17} className="animate-spin" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}
