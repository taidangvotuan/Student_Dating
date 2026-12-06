import { useId, useMemo, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Clock,
  Info,
  RotateCcw,
  RotateCw,
  XCircle,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { ModVerificationRequest } from "../../mocks/moderatorData";
import {
  Button,
  EmptyState,
  Modal,
  SegmentedControl,
  StatusBadge,
  type StatusBadgeVariant,
} from "../../components/ui";
import { useModerator } from "./ModeratorContext";
import { VERIFICATION_STATUS_LABELS } from "./moderatorLogic";
import "./ModeratorVerifyPage.css";

type QueueFilter = "pending" | "all";
type DocSide = "primary" | "secondary";

const STATUS_BADGE_VARIANT: Record<
  ModVerificationRequest["status"],
  StatusBadgeVariant
> = {
  pending: "pending",
  approved: "active",
  rejected: "danger",
};

export default function ModeratorVerifyPage() {
  const { verifications, approveVerification, rejectVerification } =
    useModerator();
  const [filter, setFilter] = useState<QueueFilter>("pending");
  const [selectedId, setSelectedId] = useState<string>(
    verifications[0]?.id ?? "",
  );
  const [docSide, setDocSide] = useState<DocSide>("primary");
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);

  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState("");
  const rejectFieldId = useId();

  const filteredList = useMemo(() => {
    if (filter === "pending") {
      return verifications.filter((item) => item.status === "pending");
    }
    return verifications;
  }, [verifications, filter]);

  const selected = useMemo(
    () =>
      filteredList.find((item) => item.id === selectedId) ??
      filteredList[0] ??
      null,
    [filteredList, selectedId],
  );

  const selectItem = (id: string) => {
    setSelectedId(id);
    setDocSide("primary");
    setZoom(1);
    setRotation(0);
  };

  const advanceSelectionAfterDecision = (decidedId: string) => {
    const nextPending = verifications.find(
      (item) => item.id !== decidedId && item.status === "pending",
    );
    if (nextPending) {
      selectItem(nextPending.id);
    }
  };

  const handleApprove = () => {
    if (!selected) return;
    approveVerification(selected.id);
    advanceSelectionAfterDecision(selected.id);
  };

  const openRejectModal = () => {
    setRejectReason("");
    setRejectError("");
    setRejectOpen(true);
  };

  const handleRejectSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    const trimmed = rejectReason.trim();
    if (!trimmed) {
      setRejectError("Vui lòng nhập lý do từ chối trước khi xác nhận.");
      return;
    }
    rejectVerification(selected.id, trimmed);
    setRejectOpen(false);
    setRejectReason("");
    setRejectError("");
    advanceSelectionAfterDecision(selected.id);
  };

  const activeImage = selected
    ? docSide === "primary"
      ? selected.docImage
      : selected.secondaryDocImage
    : "";

  const activeDocLabel = selected
    ? docSide === "primary"
      ? selected.docType
      : selected.docType === "Thẻ sinh viên"
        ? "CCCD"
        : "Thẻ sinh viên"
    : "";

  return (
    <section className="mod-split-layout" aria-label="Duyệt thẻ sinh viên">
      <div className="mod-queue-pane">
        <div className="mod-queue-header">
          <div>
            <h1>Duyệt thẻ sinh viên</h1>
            <p className="mod-queue-subtitle">
              Đối chiếu ảnh giấy tờ và thông tin đăng ký .edu.vn
            </p>
          </div>
          <SegmentedControl<QueueFilter>
            ariaLabel="Lọc danh sách yêu cầu duyệt thẻ"
            value={filter}
            onChange={(next) => setFilter(next)}
            options={[
              {
                value: "pending",
                label: `Chờ duyệt (${verifications.filter((v) => v.status === "pending").length})`,
              },
              {
                value: "all",
                label: `Tất cả (${verifications.length})`,
              },
            ]}
          />
        </div>

        <div className="mod-queue-list">
          {filteredList.length === 0 ? (
            <EmptyState
              title="Hàng đợi đã sạch"
              description="Tất cả yêu cầu xác thực thẻ sinh viên hiện tại đã được xử lý."
            />
          ) : (
            filteredList.map((item) => {
              const isSelected = selected?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={isSelected}
                  className={`mod-queue-item ${isSelected ? "selected" : ""}`}
                  onClick={() => selectItem(item.id)}
                >
                  <div className="mod-queue-item-top">
                    <span className="mod-queue-item-id">{item.id}</span>
                    <StatusBadge
                      status={STATUS_BADGE_VARIANT[item.status]}
                      label={VERIFICATION_STATUS_LABELS[item.status]}
                    />
                  </div>
                  <strong className="mod-queue-item-title">
                    {item.fullName}
                  </strong>
                  <span className="mod-queue-item-meta">
                    MSSV: {item.studentId} · {item.submittedAt}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="mod-workspace-pane">
        {!selected ? (
          <div className="mod-workspace-content">
            <EmptyState
              title="Chưa chọn hồ sơ"
              description="Chọn một yêu cầu từ danh sách bên trái để đối chiếu ảnh thẻ và thông tin sinh viên."
            />
          </div>
        ) : (
          <>
            <header className="mod-workspace-header">
              <div className="mod-workspace-title-group">
                <h2>
                  {selected.id} — {selected.fullName}
                </h2>
                <span className="mod-queue-item-meta">
                  Gửi lúc {selected.submittedAt} · {selected.university}
                </span>
              </div>
              <div className="mod-workspace-badges">
                <StatusBadge
                  status={selected.priority === "Ưu tiên" ? "danger" : "muted"}
                  label={selected.priority}
                />
                <StatusBadge
                  status={STATUS_BADGE_VARIANT[selected.status]}
                  label={VERIFICATION_STATUS_LABELS[selected.status]}
                />
              </div>
            </header>

            <div className="mod-workspace-content">
              <div className="mod-notice-banner" role="note">
                <Info size={18} aria-hidden="true" />
                <span>
                  Ảnh sẽ tự động xóa sau 3 ngày kể từ khi duyệt. Vui lòng đối
                  chiếu kỹ Họ tên, MSSV và email .edu.vn trước khi quyết định.
                </span>
              </div>

              <div className="mod-verify-grid">
                <article className="mod-viewer-card">
                  <div className="mod-viewer-header">
                    <h3>Khung đối chiếu ảnh ({activeDocLabel})</h3>
                    <SegmentedControl<DocSide>
                      ariaLabel="Chọn loại giấy tờ đối chiếu"
                      value={docSide}
                      onChange={(val) => {
                        setDocSide(val);
                        setZoom(1);
                        setRotation(0);
                      }}
                      options={[
                        { value: "primary", label: selected.docType },
                        {
                          value: "secondary",
                          label:
                            selected.docType === "Thẻ sinh viên"
                              ? "CCCD"
                              : "Thẻ sinh viên",
                        },
                      ]}
                    />
                  </div>

                  <div
                    className="mod-viewer-toolbar"
                    role="toolbar"
                    aria-label="Công cụ xem ảnh giấy tờ"
                  >
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<ZoomIn size={16} />}
                      aria-label="Phóng to ảnh"
                      disabled={zoom >= 2}
                      onClick={() =>
                        setZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))))
                      }
                    >
                      Phóng to
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<ZoomOut size={16} />}
                      aria-label="Thu nhỏ ảnh"
                      disabled={zoom <= 0.75}
                      onClick={() =>
                        setZoom((z) =>
                          Math.max(0.75, Number((z - 0.25).toFixed(2))),
                        )
                      }
                    >
                      Thu nhỏ
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<RotateCw size={16} />}
                      aria-label="Xoay ảnh 90 độ"
                      onClick={() => setRotation((r) => (r + 90) % 360)}
                    >
                      Xoay
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<RotateCcw size={16} />}
                      aria-label="Đặt lại khung ảnh"
                      onClick={() => {
                        setZoom(1);
                        setRotation(0);
                      }}
                    >
                      Đặt lại
                    </Button>
                    <span className="mod-viewer-zoom-readout">
                      {Math.round(zoom * 100)}% · {rotation}°
                    </span>
                  </div>

                  <div className="mod-viewer-stage">
                    <img
                      className="mod-viewer-image"
                      src={activeImage}
                      alt={`${activeDocLabel} của ${selected.fullName}`}
                      style={{
                        transform: `scale(${zoom}) rotate(${rotation}deg)`,
                      }}
                    />
                  </div>

                  <p className="mod-viewer-caption">{selected.note}</p>
                </article>

                <article className="mod-info-card">
                  <div className="mod-info-card-header">
                    <h3>Thông tin đăng ký</h3>
                    <img
                      className="mod-info-avatar"
                      src={selected.avatar}
                      alt={`Ảnh đại diện của ${selected.fullName}`}
                    />
                  </div>

                  <dl className="mod-info-list">
                    <div className="mod-info-row">
                      <dt>Họ tên</dt>
                      <dd>{selected.fullName}</dd>
                    </div>
                    <div className="mod-info-row">
                      <dt>MSSV</dt>
                      <dd>{selected.studentId}</dd>
                    </div>
                    <div className="mod-info-row">
                      <dt>Trường</dt>
                      <dd>{selected.university}</dd>
                    </div>
                    <div className="mod-info-row">
                      <dt>Khoa</dt>
                      <dd>{selected.faculty}</dd>
                    </div>
                    <div className="mod-info-row">
                      <dt>Lớp</dt>
                      <dd>{selected.className}</dd>
                    </div>
                    <div className="mod-info-row">
                      <dt>Khóa học</dt>
                      <dd>{selected.course}</dd>
                    </div>
                    <div className="mod-info-row">
                      <dt>Email .edu.vn</dt>
                      <dd>{selected.email}</dd>
                    </div>
                    <div className="mod-info-row">
                      <dt>Ngày sinh</dt>
                      <dd>{selected.dob}</dd>
                    </div>
                  </dl>
                </article>
              </div>
            </div>

            <footer className="mod-decision-panel">
              {selected.status === "rejected" && selected.rejectReason && (
                <div className="mod-reject-reason-box">
                  <strong>Lý do từ chối đã ghi nhận:</strong>{" "}
                  {selected.rejectReason}
                </div>
              )}

              <div className="mod-verify-actions">
                <span className="safe-caption">
                  <Clock size={16} aria-hidden="true" />
                  Ảnh sẽ tự động xóa sau 3 ngày kể từ khi duyệt
                </span>
                <div className="mod-verify-action-buttons">
                  <Button
                    variant="danger"
                    size="md"
                    leftIcon={<XCircle size={18} />}
                    disabled={selected.status !== "pending"}
                    onClick={openRejectModal}
                  >
                    Từ chối
                  </Button>
                  <Button
                    variant="primary"
                    size="md"
                    leftIcon={<CheckCircle2 size={18} />}
                    disabled={selected.status !== "pending"}
                    onClick={handleApprove}
                  >
                    Phê duyệt
                  </Button>
                </div>
              </div>
            </footer>
          </>
        )}
      </div>

      {rejectOpen && selected && (
        <Modal
          title="Từ chối xác thực thẻ sinh viên"
          description={`Nhập lý do từ chối cho yêu cầu ${selected.id} (${selected.fullName}).`}
          onClose={() => setRejectOpen(false)}
          size="md"
        >
          <form onSubmit={handleRejectSubmit}>
            <div className="field">
              <label htmlFor={rejectFieldId}>
                Lý do từ chối (bắt buộc)
              </label>
              <textarea
                id={rejectFieldId}
                value={rejectReason}
                aria-invalid={!!rejectError}
                aria-describedby={rejectError ? `${rejectFieldId}-err` : undefined}
                placeholder="Ví dụ: Ảnh thẻ bị mờ MSSV hoặc thông tin khoa không khớp với giấy tờ..."
                onChange={(event) => {
                  setRejectReason(event.target.value);
                  if (rejectError) setRejectError("");
                }}
              />
              {rejectError && (
                <small className="error" id={`${rejectFieldId}-err`}>
                  {rejectError}
                </small>
              )}
            </div>
            <div className="modal-actions">
              <Button
                variant="secondary"
                size="md"
                onClick={() => setRejectOpen(false)}
              >
                Hủy
              </Button>
              <Button type="submit" variant="danger" size="md">
                Xác nhận từ chối
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
