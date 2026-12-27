import { Button } from "../components/ui";
import { useI18n } from "../i18n";

export function LoadFeedback({
  error,
  loading,
  retry,
}: {
  error: string;
  loading: boolean;
  retry: () => void;
}) {
  const { t } = useI18n();
  if (error)
    return (
      <div
        className="pilot-feedback"
        role="alert"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <p className="error" style={{ margin: 0 }}>
          {error}
        </p>
        <Button variant="secondary" onClick={retry}>
          {t("common.retry")}
        </Button>
      </div>
    );
  if (loading)
    return (
      <p
        className="pilot-feedback"
        role="status"
        style={{
          margin: 0,
          fontSize: "13px",
          color: "var(--ink-soft)",
        }}
      >
        {t("common.loading")}
      </p>
    );
  return null;
}
