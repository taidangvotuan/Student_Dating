import { useState, type FormEvent } from "react";
import { Button, Modal, SelectField } from "../components/ui";
import { translateReportReason, useI18n, type Locale } from "../i18n";
import { acknowledgement, errorText } from "./api";
import { usePilot } from "./PilotProvider";

const reasonCodes = [
  "QUAY_ROI",
  "NOI_DUNG_KHONG_PHU_HOP",
  "LUA_DAO",
  "GIA_MAO",
  "SPAM",
  "KHAC",
] as const;

export interface ReportTarget {
  studentId: string;
  name: string;
  context: {
    type: "PROFILE" | "IMAGE" | "MESSAGE" | "CONVERSATION";
    id: string;
  };
}

export function ReportDialog({
  target,
  onClose,
  onSent,
}: {
  target: ReportTarget;
  onClose: () => void;
  onSent: () => void;
}) {
  const { locale, t } = useI18n();
  const { request } = usePilot();
  const [reason, setReason] = useState("QUAY_ROI");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await request("/reports", acknowledgement, {
        method: "POST",
        body: {
          reportedStudentId: target.studentId,
          reasonCategory: reason,
          ...(note.trim() && { reasonNote: note.trim() }),
          context: target.context,
        },
      });
      onSent();
    } catch (err) {
      setError(errorText(err, locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={t("report.title", { name: target.name })} onClose={onClose}>
      <form className="pilot-form" onSubmit={submit}>
        <SelectField
          label={t("report.reasonLabel")}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        >
          {reasonCodes.map((code) => (
            <option key={code} value={code}>
              {translateReportReason(code, locale)}
            </option>
          ))}
        </SelectField>
        <label className="field">
          {t("report.noteLabel")}
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={2000}
            rows={3}
            placeholder={t("report.notePlaceholder")}
          />
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <Button variant="secondary" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? t("report.submitting") : t("report.submit")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function reasonLabel(code: string, locale: Locale = "vi") {
  return translateReportReason(code, locale);
}
