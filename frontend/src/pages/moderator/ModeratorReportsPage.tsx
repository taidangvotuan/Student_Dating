import { useId, useMemo, useState } from "react";
import { HandHeart, Lock, ShieldAlert } from "lucide-react";
import type { ModReport, ModReportDecision } from "../../mocks/moderatorData";
import { VIOLATION_REASONS, type ViolationReason } from "../../services/models";
import {
  Button,
  EmptyState,
  MessageBubble,
  SegmentedControl,
  SelectField,
  StatusBadge,
  Tags,
} from "../../components/ui";
import { useModerator } from "./ModeratorContext";
import { REPORT_DECISIONS, SLA_LABELS, maskEmail } from "./moderatorLogic";
import "./ModeratorReportsPage.css";

type ScopeTab = "mine" | "unassigned";

export default function ModeratorReportsPage() {
  const { reports, claimReport, decideReport } = useModerator();
  const [scopeTab, setScopeTab] = useState<ScopeTab>("mine");
  const [reasonFilter, setReasonFilter] = useState<"ALL" | ViolationReason>(
    "ALL",
  );
  const [selectedId, setSelectedId] = useState<string>(
    reports.find((r) => r.assignee === "me")?.id ?? reports[0]?.id ?? "",
  );
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState("");
  const noteFieldId = useId();

  const mineCount = useMemo(
    () =>
      reports.filter(
        (item) => item.assignee === "me" && item.status === "open",
      ).length,
    [reports],
  );
  const unassignedCount = useMemo(
    () =>
      reports.filter(
        (item) => item.assignee === null && item.status === "open",
      ).length,
    [reports],
  );

  const filteredList = useMemo(() => {
    return reports.filter((item) => {
      const matchesScope =
        scopeTab === "mine"
          ? item.assignee === "me"
          : item.assignee === null;
      const matchesReason =
        reasonFilter === "ALL" || item.reason === reasonFilter;
      return matchesScope && matchesReason;
    });
  }, [reports, scopeTab, reasonFilter]);

  const selected: ModReport | null = useMemo(
    () =>
      filteredList.find((item) => item.id === selectedId) ??
      filteredList[0] ??
      null,
    [filteredList, selectedId],
  );

  const selectReport = (id: string) => {
    setSelectedId(id);
    setNote("");
    setNoteError("");
  };

  const handleClaim = () => {
    if (!selected) return;
    claimReport(selected.id);
    setScopeTab("mine");
    setSelectedId(selected.id);
    setNote("");
    setNoteError("");
  };

  const handleDecision = (decision: ModReportDecision) => {
    if (!selected) return;
    const cleanNote = note.trim();
    if (!cleanNote) {
      setNoteError(
        "Vui lòng nhập ghi chú giải trình bắt buộc trước khi ra quyết định.",
      );
      return;
    }
    decideReport(selected.id, decision, cleanNote);
    setNote("");
    setNoteError("");
  };

  return (
    <section className="mod-split-layout" aria-label="Xử lý báo cáo vi phạm">
      <div className="mod-queue-pane">
        <div className="mod-queue-header">
          <div>
            <h1>Xử lý báo cáo</h1>
            <p className="mod-queue-subtitle">
              Kiểm duyệt viên chỉ xử lý phiếu đã nhận phân công
            </p>
          </div>

          <div className="mod-reports-filter-row">
            <SegmentedControl<ScopeTab>
              ariaLabel="Phạm vi phân công báo cáo"
              value={scopeTab}
              onChange={(next) => {
                setScopeTab(next);
                setNote("");
                setNoteError("");
              }}
              options={[
                { value: "mine", label: `Giao cho tôi (${mineCount})` },
                {
                  value: "unassigned",
                  label: `Chưa phân công (${unassignedCount})`,
                },
              ]}
            />

            <SelectField
              label="Nhóm lý do báo cáo"
              value={reasonFilter}
              onChange={(event) =>
                setReasonFilter(event.target.value as "ALL" | ViolationReason)
              }
            >
              <option value="ALL">Tất cả 5 nhóm lý do</option>
              {VIOLATION_REASONS.map((reason) => (
                <option key={reason} value={reason}>
                  {reason}
                </option>
              ))}
            </SelectField>
          </div>
        </div>

        <div className="mod-queue-list">
          {filteredList.length === 0 ? (
            <EmptyState
              title="Không có báo cáo phù hợp"
              description={
                scopeTab === "unassigned"
                  ? "Hiện không có phiếu chưa phân công nào theo bộ lọc."
                  : "Không có phiếu được giao khớp với nhóm lý do đã chọn."
              }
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
                  onClick={() => selectReport(item.id)}
                >
                  <div className="mod-queue-item-top">
                    <span className="mod-queue-item-id">{item.id}</span>
                    <StatusBadge
                      status={item.sla === "urgent" ? "danger" : "pending"}
                      label={SLA_LABELS[item.sla]}
                    />
                  </div>
                  <strong className="mod-queue-item-title">
                    {item.reportedName}
                  </strong>
                  <span className="mod-queue-item-meta">
                    {item.reason} · {maskEmail(item.reportedEmail)}
                  </span>
                  <div className="mod-queue-item-top">
                    <span className="mod-queue-item-meta">{item.createdAt}</span>
                    {item.status === "resolved" && item.decision && (
                      <StatusBadge status="active" label={item.decision} />
                    )}
                  </div>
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
              title="Chưa chọn phiếu báo cáo"
              description="Chọn một báo cáo ở hàng đợi bên trái để kiểm tra bằng chứng và nhật ký tin nhắn."
            />
          </div>
        ) : (
          <>
            <header className="mod-workspace-header">
              <div className="mod-workspace-title-group">
                <h2>
                  {selected.id} — Đối tượng: {selected.reportedName}
                </h2>
                <span className="mod-queue-item-meta">
                  Email bị báo cáo: {maskEmail(selected.reportedEmail)} · Tạo lúc{" "}
                  {selected.createdAt}
                </span>
              </div>
              <div className="mod-workspace-badges">
                <StatusBadge
                  status={selected.sla === "urgent" ? "danger" : "pending"}
                  label={SLA_LABELS[selected.sla]}
                />
                <StatusBadge
                  status={selected.status === "resolved" ? "active" : "muted"}
                  label={
                    selected.status === "resolved"
                      ? `Đã xử lý: ${selected.decision}`
                      : selected.assignee === "me"
                        ? "Đang phụ trách"
                        : "Chưa phân công"
                  }
                />
              </div>
            </header>

            <div className="mod-workspace-content">
              <div className="mod-report-reasons-legend">
                <Tags
                  items={[...VIOLATION_REASONS]}
                  variant="readonly"
                  selected={[selected.reason]}
                />
              </div>

              <div className="mod-reports-grid">
                <article className="mod-report-card">
                  <h3>Chi tiết phiếu &amp; Nhật ký tin nhắn (chỉ đọc)</h3>

                  <dl className="mod-report-meta-grid">
                    <div className="mod-report-meta-item">
                      <dt>Lý do chuẩn hóa</dt>
                      <dd>{selected.reason}</dd>
                    </div>
                    <div className="mod-report-meta-item">
                      <dt>Mức độ SLA</dt>
                      <dd>{SLA_LABELS[selected.sla]}</dd>
                    </div>
                    <div className="mod-report-meta-item">
                      <dt>Người báo cáo</dt>
                      <dd>
                        {selected.reporterName} (
                        {maskEmail(selected.reporterEmail)})
                      </dd>
                    </div>
                    <div className="mod-report-meta-item">
                      <dt>Người bị báo cáo</dt>
                      <dd>
                        {selected.reportedName} (
                        {maskEmail(selected.reportedEmail)})
                      </dd>
                    </div>
                  </dl>

                  <p className="mod-report-summary">{selected.summary}</p>

                  <div
                    className="mod-report-messages"
                    role="region"
                    aria-label="Nhật ký tin nhắn (chỉ đọc)"
                  >
                    {selected.messages.map((msg) => (
                      <MessageBubble
                        key={msg.id}
                        sender={msg.sender === "reported" ? "other" : "me"}
                        body={`${msg.senderLabel}: ${msg.body}`}
                        timestamp={msg.time}
                      />
                    ))}
                  </div>
                </article>

                <article className="mod-report-card">
                  <h3>Ảnh bằng chứng</h3>
                  <div className="mod-evidence-list">
                    {selected.evidence.map((ev, index) => (
                      <figure key={index} className="mod-evidence-figure">
                        <img
                          src={ev.src}
                          alt={`Bằng chứng ${index + 1} của phiếu ${selected.id}`}
                        />
                        <figcaption>{ev.caption}</figcaption>
                      </figure>
                    ))}
                  </div>
                </article>
              </div>
            </div>

            <footer className="mod-decision-panel">
              {selected.assignee !== "me" ? (
                <div className="mod-claim-bar">
                  <span className="safe-caption">
                    <Lock size={16} aria-hidden="true" />
                    Phiếu chưa được phân công. Nhấn &ldquo;Nhận xử lý&rdquo; để
                    mở khóa các nút quyết định.
                  </span>
                  <Button
                    variant="adminPrimary"
                    size="md"
                    leftIcon={<HandHeart size={18} />}
                    onClick={handleClaim}
                  >
                    Nhận xử lý
                  </Button>
                </div>
              ) : selected.status === "resolved" ? (
                <div className="mod-notice-banner" role="status">
                  <ShieldAlert size={18} aria-hidden="true" />
                  <span>
                    Đã chốt quyết định <strong>{selected.decision}</strong> —{" "}
                    Giải trình: {selected.decisionNote}
                  </span>
                </div>
              ) : (
                <>
                  <div className="field">
                    <label htmlFor={noteFieldId}>
                      Ghi chú giải trình (bắt buộc)
                    </label>
                    <textarea
                      id={noteFieldId}
                      value={note}
                      aria-invalid={!!noteError}
                      aria-describedby={
                        noteError ? `${noteFieldId}-err` : undefined
                      }
                      placeholder="Nhập nhận định đối chiếu bằng chứng, mức độ vi phạm và căn cứ áp dụng biện pháp..."
                      onChange={(event) => {
                        setNote(event.target.value);
                        if (noteError) setNoteError("");
                      }}
                    />
                    {noteError && (
                      <small className="error" id={`${noteFieldId}-err`}>
                        {noteError}
                      </small>
                    )}
                  </div>

                  <div
                    className="mod-report-decision-actions"
                    role="group"
                    aria-label="5 quyết định xử lý báo cáo"
                  >
                    {REPORT_DECISIONS.map(({ value, variant }) => (
                      <Button
                        key={value}
                        variant={variant}
                        size="md"
                        onClick={() => handleDecision(value)}
                      >
                        {value}
                      </Button>
                    ))}
                  </div>
                </>
              )}
            </footer>
          </>
        )}
      </div>
    </section>
  );
}
