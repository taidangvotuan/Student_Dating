import { useId, useState, type FormEvent } from "react";
import { ShieldAlert, Upload } from "lucide-react";
import { Button, Modal, SegmentedControl } from "../../components/ui";
import { VIOLATION_REASONS, type ViolationReason } from "../../services/models";

type ReportContext = "profile" | "photo" | "message";

const CONTEXT_LABELS: Record<ReportContext, string> = {
  profile: "Hồ sơ người dùng",
  photo: "Hình ảnh hồ sơ",
  message: "Tin nhắn cụ thể",
};

export default function SafetyReportModal({
  targetName,
  initialContext = "message",
  onClose,
  onSubmit,
}: {
  targetName: string;
  initialContext?: ReportContext;
  onClose: () => void;
  onSubmit: (payload: {
    context: ReportContext;
    reason: ViolationReason;
    details: string;
    evidenceName?: string;
    alsoBlocked: boolean;
  }) => void;
}) {
  const [context, setContext] = useState<ReportContext>(initialContext);
  const [reason, setReason] = useState<ViolationReason>(VIOLATION_REASONS[2]);
  const [details, setDetails] = useState("");
  const [evidenceName, setEvidenceName] = useState<string | undefined>();
  const [alsoBlocked, setAlsoBlocked] = useState(false);
  const detailsId = useId();
  const uploadId = useId();

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSubmit({
      context,
      reason,
      details,
      evidenceName,
      alsoBlocked,
    });
  }

  return (
    <Modal
      title="Báo cáo vi phạm"
      description="Thông tin của bạn được giữ bảo mật."
      icon={<ShieldAlert size={20} />}
      onClose={onClose}
    >
      <form className="report-form" onSubmit={handleSubmit}>
        <SegmentedControl
          ariaLabel="Ngữ cảnh báo cáo"
          options={[
            { value: "profile", label: "Hồ sơ" },
            { value: "photo", label: "Hình ảnh" },
            { value: "message", label: "Tin nhắn" },
          ]}
          value={context}
          onChange={setContext}
        />
        <p className="report-context-caption">
          Đang báo cáo: {CONTEXT_LABELS[context]} ({targetName})
        </p>

        <fieldset className="report-reasons">
          <legend>Vui lòng chọn một lý do</legend>
          {VIOLATION_REASONS.map((item) => (
            <label key={item} className="radio-row">
              <input
                type="radio"
                name="report-reason"
                value={item}
                checked={reason === item}
                onChange={() => setReason(item)}
              />
              <span>{item}</span>
            </label>
          ))}
        </fieldset>

        <div className="field">
          <label htmlFor={detailsId}>Chi tiết bổ sung</label>
          <textarea
            id={detailsId}
            maxLength={1000}
            value={details}
            placeholder="Vui lòng mô tả chi tiết sự việc để chúng tôi có thể hỗ trợ bạn."
            onChange={(e) => setDetails(e.target.value)}
          />
          <span className="report-char-count">{details.length}/1000</span>
        </div>

        <label htmlFor={uploadId} className="report-evidence-upload">
          <span className="report-evidence-icon" aria-hidden="true">
            <Upload size={20} />
          </span>
          <span className="report-evidence-copy">
            <strong>{evidenceName || "Thêm ảnh chụp màn hình bằng chứng"}</strong>
            <span>JPG, PNG · Tối đa 10 MB/ảnh</span>
          </span>
          <input
            id={uploadId}
            type="file"
            accept=".jpg,.jpeg,.png,image/jpeg,image/png"
            className="sr-only"
            aria-label="Thêm ảnh chụp màn hình bằng chứng"
            onChange={(e) => {
              const file = e.target.files?.[0];
              setEvidenceName(file ? file.name : undefined);
            }}
          />
        </label>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={alsoBlocked}
            onChange={(e) => setAlsoBlocked(e.target.checked)}
          />
          <span>Đồng thời chặn người dùng này</span>
        </label>

        <div className="modal-actions">
          <Button type="button" variant="secondary" onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" variant="danger">
            Gửi báo cáo
          </Button>
        </div>
      </form>
    </Modal>
  );
}
