import { useState } from "react";
import { Menu, X, Sigma, Compass } from "lucide-react";
import { useLang } from "@/contexts/LangContext";

interface Props {
  activeSection: string;
  onNavigate: (section: string) => void;
  onLaunchTour?: () => void;
}
export default function Navbar({
  activeSection,
  onNavigate,
  onLaunchTour,
}: Props) {
  const { t, lang, toggleLang } = useLang();
  const [menuOpen, setMenuOpen] = useState(false);
  const sections = [
    { id: "part1", label: t.navPart1 },
    { id: "part2", label: t.navPart2 },
    { id: "part3", label: t.navPart3 },
  ];
  const navigate = (id: string) => {
    onNavigate(id);
    setMenuOpen(false);
  };
  return (
    <header className="site-header">
      <nav
        className="studio-container"
        aria-label={lang === "zh" ? "主導覽" : "Main navigation"}
      >
        <div className="nav-row">
          <a className="brand" href="#top" aria-label={t.appTitle}>
            <span className="brand-symbol">
              <Sigma size={22} strokeWidth={1.8} />
            </span>
            <span>
              <strong>
                series<span className="brand-dot">.</span>studio
              </strong>
              <small>{t.appTitle} / HKDSE M2</small>
            </span>
          </a>
          <div className="desktop-nav">
            {sections.map((section, index) => (
              <button
                key={section.id}
                onClick={() => navigate(section.id)}
                aria-current={activeSection === section.id ? "step" : undefined}
                className={activeSection === section.id ? "active" : ""}
              >
                <span>0{index + 1}</span>
                {section.label}
              </button>
            ))}
          </div>
          <div className="nav-controls">
            <button
              className="nav-tour"
              onClick={onLaunchTour}
              aria-label={lang === "zh" ? "啟動網站導覽" : "Start website tour"}
            >
              <Compass size={17} />
              <span>{lang === "zh" ? "導覽" : "Tour"}</span>
            </button>
            <button
              className="language-button"
              onClick={toggleLang}
              aria-label={
                lang === "zh" ? "Switch to English" : "切換至繁體中文"
              }
            >
              {t.langToggle}
            </button>
            <button
              className="mobile-menu-button icon-button"
              onClick={() => setMenuOpen(value => !value)}
              aria-expanded={menuOpen}
              aria-controls="mobile-navigation"
              aria-label={
                lang === "zh" ? "開啟或關閉導覽選單" : "Toggle navigation menu"
              }
            >
              {menuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <div className="mobile-nav" id="mobile-navigation">
            {sections.map((section, index) => (
              <button
                key={section.id}
                onClick={() => navigate(section.id)}
                aria-current={activeSection === section.id ? "step" : undefined}
              >
                <span>0{index + 1}</span>
                {section.label}
              </button>
            ))}
            <button
              onClick={() => {
                onLaunchTour?.();
                setMenuOpen(false);
              }}
            >
              <Compass size={16} />
              {lang === "zh" ? "啟動網站導覽" : "Start website tour"}
            </button>
          </div>
        )}
      </nav>
    </header>
  );
}
