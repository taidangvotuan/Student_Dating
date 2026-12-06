import { useMemo, useState } from "react";
import { Bot, CheckCircle2, EyeOff } from "lucide-react";
import type { ModFlaggedStatus } from "../../mocks/moderatorData";
import {
  Button,
  EmptyState,
  StatusBadge,
  ToggleSwitch,
  type StatusBadgeVariant,
} from "../../components/ui";
import { useModerator } from "./ModeratorContext";
import {
  CONTENT_STATUS_LABELS,
  formatConfidence,
  maskEmail,
} from "./moderatorLogic";
import "./ModeratorContentPage.css";

const CONTENT_BADGE_VARIANT: Record<ModFlaggedStatus, StatusBadgeVariant> = {
  flagged: "pending",
  approved: "active",
  hidden: "danger",
};

export default function ModeratorContentPage() {
  const { flagged, resolveContent } = useModerator();
  const [selectedId, setSelectedId] = useState<string>(flagged[0]?.id ?? "");
  const [revealSensitive, setRevealSensitive] = useState(false);

  const selected = useMemo(
    () =>
      flagged.find((item) => item.id === selectedId) ?? flagged[0] ?? null,
    [flagged, selectedId],
  );

  const selectItem = (id: string) => {
    setSelectedId(id);
    setRevealSensitive(false);
  };

  const handleResolve = (outcome: "approved" | "hidden") => {
    if (!selected) return;
    resolveContent(selected.id, outcome);
    const nextFlagged = flagged.find(
      (item) => item.id !== selected.id && item.status === "flagged",
    );
    if (nextFlagged) {
      selectItem(nextFlagged.id);
    }
  };

  return (
    <section className="mod-split-layout" aria-label="Kiểm duyệt nội dung AI">
      <div className="mod-queue-pane">
        <div className="mod-queue-header">
          <div>
            <h1>Kiểm duyệt nội dung</h1>
            <p className="mod-queue-subtitle">
              Hồ sơ và hình ảnh bị AI tự động gắn cờ (BiGanCo)
            </p>
          </div>
        </div>

        <div className="mod-queue-list">
          {flagged.length === 0 ? (
            <EmptyState
              title="Không có nội dung bị gắn cờ"
              description="Hệ thống AI chưa ghi nhận thêm nội dung nghi vấn nào."
            />
          ) : (
            flagged.map((item) => {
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
                      status={CONTENT_BADGE_VARIANT[item.status]}
                      label={CONTENT_STATUS_LABELS[item.status]}
                    />
                  </div>
                  <strong className="mod-queue-item-title">
                    {item.ownerName}
                  </strong>
                  <span className="mod-queue-item-meta">
                    {item.kind === "photo" ? "Ảnh hồ sơ" : "Nội dung hồ sơ"} · Độ
                    tin cậy AI: {formatConfidence(item.aiConfidence)}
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
              title="Chưa chọn mục kiểm duyệt"
              description="Chọn một hồ sơ hoặc ảnh bị AI gắn cờ ở danh sách bên trái."
            />
          </div>
        ) : (
          <>
            <header className="mod-workspace-header">
              <div className="mod-workspace-title-group">
                <h2>
                  {selected.id} — {selected.ownerName}
                </h2>
                <span className="mod-queue-item-meta">
                  {maskEmail(selected.ownerEmail)} · {selected.university} ·{" "}
                  {selected.flaggedAt}
                </span>
              </div>
              <div className="mod-workspace-badges">
                <StatusBadge
                  status={CONTENT_BADGE_VARIANT[selected.status]}
                  label={CONTENT_STATUS_LABELS[selected.status]}
                />
              </div>
            </header>

            <div className="mod-workspace-content">
              <div className="mod-notice-banner" role="note">
                <Bot size={18} aria-hidden="true" />
                <span>
                  AI chỉ hỗ trợ phát hiện — kiểm duyệt viên trực tiếp đánh giá
                  ngữ cảnh và đưa ra quyết định hiển thị hoặc ẩn vi phạm.
                </span>
              </div>

              <div className="mod-content-grid">
                <article className="mod-content-card">
                  <h3>Ảnh nội dung được gắn cờ</h3>

                  <div className="mod-content-media-frame">
                    <img
                      src={selected.image}
                      alt={`Nội dung gắn cờ của ${selected.ownerName}`}
                      className={`mod-content-image ${
                        selected.sensitive && !revealSensitive
                          ? "mod-content-blurred"
                          : ""
                      }`.trim()}
                    />
                    {selected.sensitive && !revealSensitive && (
                      <span className="mod-content-blur-pill">
                        Ảnh nhạy cảm đang được làm mờ
                      </span>
                    )}
                  </div>

                  {selected.sensitive ? (
                    <ToggleSwitch
                      checked={revealSensitive}
                      onChange={setRevealSensitive}
                      label="Hiện ảnh để kiểm tra"
                      description="Bật công tắc khi bạn sẵn sàng quan sát trực tiếp ảnh nhạy cảm"
                    />
                  ) : (
                    <p className="mod-queue-item-meta">
                      Ảnh này không nằm trong nhóm nhạy cảm thị giác, hiển thị
                      trực tiếp để đối chiếu.
                    </p>
                  )}
                </article>

                <article className="mod-content-card">
                  <h3>Phân tích tín hiệu AI</h3>

                  <div className="mod-ai-score-row">
                    <span>Điểm tin cậy AI</span>
                    <strong>{formatConfidence(selected.aiConfidence)}</strong>
                  </div>

                  <div
                    className="mod-ai-meter"
                    role="progressbar"
                    aria-label="Điểm tin cậy AI"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(selected.aiConfidence * 100)}
                  >
                    <div
                      className="mod-ai-meter-fill"
                      style={{
                        width: formatConfidence(selected.aiConfidence),
                      }}
                    />
                  </div>

                  <dl className="mod-info-list">
                    <div className="mod-info-row">
                      <dt>Trạng thái gắn cờ</dt>
                      <dd>{CONTENT_STATUS_LABELS[selected.status]}</dd>
                    </div>
                    <div className="mod-info-row">
                      <dt>Loại đối tượng</dt>
                      <dd>
                        {selected.kind === "photo"
                          ? "Ảnh đại diện / Thư viện ảnh"
                          : "Hồ sơ giới thiệu bản thân"}
                      </dd>
                    </div>
                    <div className="mod-info-row">
                      <dt>Lý do AI gắn cờ</dt>
                      <dd>{selected.aiLabel}</dd>
                    </div>
                  </dl>

                  {selected.bioSnippet && (
                    <div className="mod-ai-bio-snippet">
                      <strong>Đoạn văn bản bị gắn cờ:</strong>
                      <p>{selected.bioSnippet}</p>
                    </div>
                  )}
                </article>
              </div>
            </div>

            <footer className="mod-decision-panel">
              <div className="mod-content-actions">
                <Button
                  variant="danger"
                  size="md"
                  leftIcon={<EyeOff size={18} />}
                  disabled={selected.status !== "flagged"}
                  onClick={() => handleResolve("hidden")}
                >
                  Ẩn nội dung vi phạm
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  leftIcon={<CheckCircle2 size={18} />}
                  disabled={selected.status !== "flagged"}
                  onClick={() => handleResolve("approved")}
                >
                  Gỡ cờ &amp; Duyệt hiển thị
                </Button>
              </div>
            </footer>
          </>
        )}
      </div>
    </section>
  );
}
