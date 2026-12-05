import { useState, type FormEvent } from "react";
import { Button, Modal, SelectField } from "../components/ui";
import { acknowledgement, errorText } from "./api";
import { usePilot } from "./PilotProvider";

const reasons = {
  QUAY_ROI: "Quấy rối",
  NOI_DUNG_KHONG_PHU_HOP: "Nội dung không phù hợp",
  LUA_DAO: "Lừa đảo",
  GIA_MAO: "Giả mạo",
  SPAM: "Tin rác",
  KHAC: "Lý do khác",
};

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
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Báo cáo ${target.name}`} onClose={onClose}>
      <form className="pilot-form" onSubmit={submit}>
        <p
          style={{
            margin: 0,
            fontSize: "13px",
            color: "var(--ink-soft)",
            lineHeight: 1.5,
          }}
        >
          Báo cáo được giữ kín và gửi tới bộ phận hỗ trợ sinh viên để xem xét.
        </p>
        <SelectField
          label="Lý do"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        >
          {Object.entries(reasons).map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </SelectField>
        <label className="field">
          Ghi chú (tùy chọn)
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={2000}
            rows={3}
            placeholder="Mô tả ngắn gọn điều khiến bạn không thoải mái…"
          />
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <Button variant="secondary" onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" disabled={busy}>
            Gửi báo cáo
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function reasonLabel(code: string) {
  return reasons[code as keyof typeof reasons] ?? "Lý do khác";
}
