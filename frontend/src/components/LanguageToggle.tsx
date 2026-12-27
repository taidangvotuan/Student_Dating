import { Globe } from "lucide-react";
import { useI18n } from "../i18n";
import "./language-toggle.css";

export function LanguageToggle({ className = "" }: { className?: string }) {
  const { locale, setLocale, t } = useI18n();
  return (
    <div
      className={`language-toggle${className ? ` ${className}` : ""}`}
      role="group"
      aria-label={t("language.switcherLabel")}
    >
      <Globe size={14} className="language-toggle-icon" aria-hidden="true" />
      <button
        type="button"
        className="language-toggle-option"
        aria-label={`VI — ${t("language.vi")}`}
        aria-pressed={locale === "vi"}
        onClick={() => setLocale("vi")}
      >
        VI
      </button>
      <button
        type="button"
        className="language-toggle-option"
        aria-label={`EN — ${t("language.en")}`}
        aria-pressed={locale === "en"}
        onClick={() => setLocale("en")}
      >
        EN
      </button>
    </div>
  );
}
