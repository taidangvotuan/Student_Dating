import { useCallback, useState } from "react";
import { Terms } from "../components/auth/TermsConsent";
import { useI18n } from "../i18n";
import { getCommunityRules, pilotConfig } from "./api";
import { LoadFeedback } from "./Feedback";
import { usePilot } from "./PilotProvider";
import { useResource } from "./useResource";

function Rules({ origin }: { origin: string }) {
  const load = useCallback(
    (signal: AbortSignal) => getCommunityRules(origin, signal),
    [origin],
  );
  const rules = useResource(load);
  return (
    <>
      <LoadFeedback {...rules} />
      {rules.data && <p>{rules.data.communityRules}</p>}
    </>
  );
}

export function SupportLink() {
  const { t } = useI18n();
  const { support } = usePilot();
  if (!support) return null;
  return (
    <a
      href={support}
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
    >
      {t("help.contact")}
    </a>
  );
}

export function Community() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <div className="community-info">
      <Terms />
      <details
        className="community-disclosure"
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <summary>{t("help.rules")}</summary>
        {open && pilotConfig.success && <Rules origin={pilotConfig.data.api} />}
      </details>
      <SupportLink />
    </div>
  );
}
