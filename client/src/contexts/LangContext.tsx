import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Lang, translations } from "@/lib/i18n";
interface LangContextType {
  lang: Lang;
  t: typeof translations.en;
  toggleLang: () => void;
}
const LangContext = createContext<LangContextType>({
  lang: "en",
  t: translations.en,
  toggleLang: () => {},
});
export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => {
    try {
      return localStorage.getItem("series-studio-language") === "zh"
        ? "zh"
        : "en";
    } catch {
      return "en";
    }
  });
  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-Hant" : "en";
    try {
      localStorage.setItem("series-studio-language", lang);
    } catch {
      /* Private browsing may disable storage. */
    }
  }, [lang]);
  return (
    <LangContext.Provider
      value={{
        lang,
        t: translations[lang] as typeof translations.en,
        toggleLang: () => setLang(value => (value === "en" ? "zh" : "en")),
      }}
    >
      {children}
    </LangContext.Provider>
  );
}
export function useLang() {
  return useContext(LangContext);
}
