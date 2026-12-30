import { useI18n } from "../../i18n";
import { TERMS_VERSION } from "../../services/auth";
import { formatDay } from "../../services/dates";
import "./terms.css";

export function Terms() {
  const { t } = useI18n();
  return (
    <details className="community-disclosure">
      <summary>{t("help.termsTitle")}</summary>
      <p className="muted">
        {t("help.termsVersion", { version: formatDay(TERMS_VERSION) })}
      </p>
      <ul>
        <li>{t("help.termsEligibility")}</li>
        <li>{t("help.termsConduct")}</li>
        <li>{t("help.termsData")}</li>
        <li>{t("help.termsReview")}</li>
      </ul>
    </details>
  );
}

export function TermsConsent({
  accepted,
  onChange,
}: {
  accepted: boolean;
  onChange: (accepted: boolean) => void;
}) {
  const { t } = useI18n();
  return (
    <label className="checkbox-row">
      <input
        type="checkbox"
        aria-required="true"
        checked={accepted}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>{t("help.accept")}</span>
    </label>
  );
}
