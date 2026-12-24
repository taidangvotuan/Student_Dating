import { z } from "zod";
import { AssetImage } from "./AssetImage";
import { useCallback, useState, type FormEvent } from "react";
import { Button, DateField, Field, Modal, SelectField } from "../components/ui";
import { dateLabel, todayIso } from "../services/dates";
import {
  acknowledgement,
  errorText,
  payload,
  reportResponse,
  reportsResponse,
} from "./api";
import { LoadFeedback } from "./Feedback";
import { usePilot } from "./PilotProvider";
import { reasonLabel } from "./ReportDialog";
import { useResource } from "./useResource";

const statusLabels: Record<string, string> = {
  CHO_DUYET: "Chờ duyệt",
  DANG_XU_LY: "Đang xử lý",
  DA_XU_LY: "Đã xử lý",
  BAC_BO: "Đã bác bỏ",
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Đã từ chối",
};
const statusTones: Record<string, string> = {
  CHO_DUYET: "warning",
  DANG_XU_LY: "warning",
  DA_XU_LY: "success",
  BAC_BO: "neutral",
  PENDING: "warning",
  APPROVED: "success",
  REJECTED: "danger",
};
const actionLabels: Record<string, string> = {
  CLOSE: "Đóng báo cáo",
  WARN: "Cảnh cáo",
  HIDE_CONTENT: "Ẩn nội dung",
  SUSPEND: "Tạm khóa tài khoản",
  BAN: "Cấm tài khoản",
};
const contextLabels: Record<string, string> = {
  PROFILE: "Hồ sơ",
  MESSAGE: "Tin nhắn",
  IMAGE: "Hình ảnh",
  CONVERSATION: "Cuộc trò chuyện",
};

function EvidenceSnapshot({ snapshot }: { snapshot: Record<string, unknown> }) {
  const object = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const message = object(snapshot.message),
    profile = object(snapshot.profile),
    asset = object(snapshot.asset);
  const assetId =
    typeof asset.id === "string"
      ? asset.id
      : typeof profile.avatarAssetId === "string"
        ? profile.avatarAssetId
        : null;
  return (
    <section
      className="admin-subsection admin-evidence"
      aria-label="Bằng chứng tại thời điểm báo cáo"
    >
      <h3>Bằng chứng lưu khi gửi báo cáo</h3>
      {typeof profile.displayName === "string" && <p>{profile.displayName}</p>}
      {typeof profile.bio === "string" && (
        <blockquote>{profile.bio}</blockquote>
      )}
      {typeof message.body === "string" && (
        <blockquote>{message.body}</blockquote>
      )}
      {typeof message.sentAt === "string" && (
        <p className="admin-secondary">Gửi lúc {dateLabel(message.sentAt)}</p>
      )}
      {Boolean(message.deletedAt) && (
        <p className="admin-secondary">
          Tin nhắn đã bị xóa sau khi lưu bằng chứng.
        </p>
      )}
      {assetId && (
        <AssetImage id={assetId} alt="Ảnh trong bằng chứng báo cáo" />
      )}
    </section>
  );
}

function Review({
  id,
  onClose,
  onSaved,
}: {
  id: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { request } = usePilot();
  const path = `/reports/${encodeURIComponent(id)}`;
  const load = useCallback(
    (signal: AbortSignal) => request(path, reportResponse, { signal }),
    [path, request],
  );
  const resource = useResource(load);
  const [action, setAction] = useState("CLOSE");
  /** The last day of a suspension (yyyy-mm-dd) and the time it ends that day. */
  const [endsOn, setEndsOn] = useState("");
  const [endsTime, setEndsTime] = useState("23:59");
  const [reject, setReject] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const report = resource.data;
  const pending =
    report?.status === "CHO_DUYET" || report?.status === "DANG_XU_LY";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason.trim()) return setError("Vui lòng nhập lý do xử lý.");
    const suspend = action === "SUSPEND" && !reject;
    const endsAt = new Date(`${endsOn}T${endsTime}`);
    if (suspend && !/^\d{4}-\d{2}-\d{2}$/.test(endsOn))
      return setError("Nhập ngày tạm khóa theo dạng dd/mm/yyyy.");
    if (suspend && !(endsAt.getTime() > Date.now()))
      return setError("Thời điểm hết tạm khóa phải ở tương lai.");
    setBusy(true);
    setError("");
    try {
      await request(`${path}/status`, acknowledgement, {
        method: "PATCH",
        body: {
          status: reject ? "BAC_BO" : "DA_XU_LY",
          version: report?.updatedAt,
          ...(suspend ? { endsAt: endsAt.toISOString() } : {}),
          ...(!reject ? { moderationAction: action } : {}),
          decision: reason.trim(),
        },
      });
      onSaved();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Chi tiết báo cáo" className="admin-modal" onClose={onClose}>
      <LoadFeedback {...resource} />
      {report && (
        <div className="admin-review-detail">
          <div className="admin-section-header">
            <div className="admin-heading-group">
              <h3>{reasonLabel(report.reasonCategory)}</h3>
              <p className="admin-secondary">
                <time dateTime={report.createdAt}>
                  {dateLabel(report.createdAt)}
                </time>
              </p>
            </div>
            <span
              className="admin-status"
              data-tone={statusTones[report.status] ?? "neutral"}
            >
              {statusLabels[report.status] ?? report.status}
            </span>
          </div>
          <dl className="admin-definition-list">
            <div>
              <dt>Tài khoản bị báo cáo</dt>
              <dd>
                <code>{report.reportedStudentId}</code>
              </dd>
            </div>
            {report.context && (
              <div>
                <dt>Nguồn báo cáo</dt>
                <dd>
                  {contextLabels[report.context.type] ?? report.context.type}
                  {report.context.id && (
                    <code className="admin-secondary">{report.context.id}</code>
                  )}
                </dd>
              </div>
            )}
            {report.reasonNote && (
              <div>
                <dt>Nội dung báo cáo</dt>
                <dd>{report.reasonNote}</dd>
              </div>
            )}
          </dl>
          {report.snapshot && <EvidenceSnapshot snapshot={report.snapshot} />}
          {report.contextMessage?.body && (
            <blockquote className="admin-evidence">
              {report.contextMessage.body}
            </blockquote>
          )}
          {report.evidenceUrls.length > 0 && (
            <ul className="admin-evidence-links">
              {report.evidenceUrls.map((url) => (
                <li key={url}>{url}</li>
              ))}
            </ul>
          )}
          {report.history.length > 0 && (
            <section
              className="admin-subsection"
              aria-label="Lịch sử kiểm duyệt"
            >
              <h3>Lịch sử xử lý</h3>
              <ul className="admin-history">
                {report.history.map((item) => (
                  <li key={item.id}>
                    <div className="admin-history-meta">
                      {item.action && (
                        <strong>
                          {actionLabels[item.action] ?? item.action}
                        </strong>
                      )}
                      <time
                        className="admin-secondary"
                        dateTime={item.processedAt}
                      >
                        {dateLabel(item.processedAt)}
                      </time>
                    </div>
                    {item.decision && <p>{item.decision}</p>}
                    {item.note && <p>{item.note}</p>}
                    {item.reviewerId && (
                      <p className="admin-secondary">
                        Người xử lý: {item.reviewerId}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {pending && (
            <form
              className="admin-form admin-subsection admin-decision-form"
              onSubmit={submit}
            >
              <h3>Quyết định kiểm duyệt</h3>
              <div className="admin-form-grid">
                <SelectField
                  label="Quyết định"
                  value={action}
                  onChange={(event) => setAction(event.target.value)}
                >
                  <option value="CLOSE">Đóng báo cáo</option>
                  <option value="WARN">Cảnh cáo</option>
                  <option value="HIDE_CONTENT">Ẩn nội dung</option>
                  <option value="SUSPEND">Tạm khóa tài khoản</option>
                  <option value="BAN">Cấm tài khoản</option>
                </SelectField>
                {action === "SUSPEND" && !reject && (
                  <>
                    <DateField
                      label="Tạm khóa đến"
                      value={endsOn}
                      onChange={setEndsOn}
                      min={todayIso()}
                      required
                    />
                    <Field
                      label="Hết tạm khóa lúc"
                      type="time"
                      value={endsTime}
                      onChange={(e) => setEndsTime(e.target.value)}
                      required
                    />
                  </>
                )}
              </div>
              <label className="admin-checkbox">
                <input
                  type="checkbox"
                  checked={reject}
                  onChange={(e) => setReject(e.target.checked)}
                />
                Bác bỏ báo cáo
              </label>
              <Field
                label="Lý do xử lý"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                required
                maxLength={2000}
              />
              {error && (
                <p
                  role="alert"
                  className="error admin-feedback"
                  data-tone="danger"
                >
                  {error}
                </p>
              )}
              <div className="admin-form-actions admin-modal-footer">
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={resource.retry}
                >
                  Tải lại phiên bản báo cáo
                </Button>
                <div className="admin-action-cluster">
                  <Button variant="secondary" onClick={onClose}>
                    Hủy
                  </Button>
                  <Button
                    variant={
                      !reject && (action === "SUSPEND" || action === "BAN")
                        ? "danger"
                        : "primary"
                    }
                    type="submit"
                    disabled={busy}
                  >
                    Xác nhận
                  </Button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}
    </Modal>
  );
}

function ReportQueue() {
  const { request } = usePilot();
  const [scope, setScope] = useState("mine");
  const [claimError, setClaimError] = useState("");
  const [claimBusy, setClaimBusy] = useState(false);
  const [status, setStatus] = useState("CHO_DUYET");
  const [selected, setSelected] = useState("");
  const [notice, setNotice] = useState("");
  const [pageCursor, setPageCursor] = useState("");
  const load = useCallback(
    (signal: AbortSignal) =>
      request(
        `/reports?scope=${scope}&status=${encodeURIComponent(status)}${pageCursor ? `&cursor=${encodeURIComponent(pageCursor)}` : ""}`,
        reportsResponse,
        { signal },
      ),
    [pageCursor, request, status, scope],
  );
  const resource = useResource(load);
  return (
    <section className="admin-section">
      <header className="admin-section-header">
        <h2>Báo cáo vi phạm</h2>
      </header>
      <div className="admin-toolbar admin-form-grid">
        <SelectField
          label="Phân công"
          value={scope}
          onChange={(e) => {
            setScope(e.target.value);
            setPageCursor("");
          }}
        >
          <option value="mine">Đã nhận xử lý</option>
          <option value="unassigned">Chưa phân công</option>
        </SelectField>
        <SelectField
          label="Trạng thái báo cáo"
          value={status}
          onChange={(event) => {
            setPageCursor("");
            setStatus(event.target.value);
          }}
        >
          <option value="CHO_DUYET">Chờ duyệt</option>
          <option value="DANG_XU_LY">Đang xử lý</option>
          <option value="DA_XU_LY">Đã xử lý</option>
          <option value="BAC_BO">Bác bỏ</option>
        </SelectField>
      </div>
      {notice && (
        <p className="admin-feedback" role="status">
          {notice}
        </p>
      )}
      {claimError && (
        <p role="alert" className="error">
          {claimError}
        </p>
      )}
      <LoadFeedback
        {...resource}
        loading={resource.loading && !resource.data}
      />
      {resource.data && (
        <section className="admin-queue-block" aria-label="Danh sách báo cáo">
          {resource.data.items.length ? (
            <div className="admin-list admin-list-bordered">
              {resource.data.items.map((report) => (
                <Button
                  variant="ghost"
                  className="admin-list-row admin-queue-row"
                  key={report.id}
                  disabled={claimBusy}
                  onClick={() => {
                    setNotice("");
                    setClaimError("");
                    if (scope === "unassigned") {
                      setClaimBusy(true);
                      void request(
                        `/reports/${encodeURIComponent(report.id)}/claim`,
                        acknowledgement,
                        { method: "POST" },
                      )
                        .then(
                          () => {
                            setScope("mine");
                            setStatus(report.status);
                            setSelected(report.id);
                            resource.retry();
                          },
                          (err) => setClaimError(errorText(err)),
                        )
                        .finally(() => setClaimBusy(false));
                    } else setSelected(report.id);
                  }}
                >
                  <span className="admin-list-copy">
                    <strong>{reasonLabel(report.reasonCategory)}</strong>
                    <time
                      className="admin-secondary"
                      dateTime={report.createdAt}
                    >
                      {dateLabel(report.createdAt)}
                    </time>
                  </span>
                  <span className="admin-row-meta">
                    <span
                      className="admin-status"
                      data-tone={statusTones[report.status] ?? "neutral"}
                    >
                      {statusLabels[report.status] ?? report.status}
                    </span>
                    {scope === "unassigned" && (
                      <span className="admin-row-cta">Nhận xử lý</span>
                    )}
                  </span>
                </Button>
              ))}
            </div>
          ) : (
            <p className="admin-empty">Không có báo cáo ở trạng thái này.</p>
          )}
          {(pageCursor || resource.data.nextCursor) && (
            <div className="admin-pagination">
              {pageCursor && (
                <Button variant="ghost" onClick={() => setPageCursor("")}>
                  Về đầu danh sách
                </Button>
              )}
              {resource.data.nextCursor && (
                <Button
                  variant="secondary"
                  onClick={() => setPageCursor(resource.data?.nextCursor ?? "")}
                >
                  Trang tiếp theo
                </Button>
              )}
            </div>
          )}
        </section>
      )}
      {selected && (
        <Review
          key={selected}
          id={selected}
          onClose={() => setSelected("")}
          onSaved={() => {
            setSelected("");
            setNotice("Đã lưu quyết định.");
            resource.retry();
          }}
        />
      )}
    </section>
  );
}

const aiStatusLabels: Record<string, string> = {
  PENDING: "AI: Đang quét",
  SAFE: "AI: An toàn",
  REVIEW: "AI: Cần xem xét",
  REJECT: "AI: Nguy cơ cao",
  FAILED: "AI: Lỗi quét",
  SKIPPED: "AI: Đã bỏ qua",
};
const aiStatusTones: Record<string, string> = {
  PENDING: "neutral",
  SAFE: "success",
  REVIEW: "warning",
  REJECT: "danger",
  FAILED: "neutral",
  SKIPPED: "neutral",
};

const profilesResponse = payload(
  z.object({
    items: z.array(
      z.object({
        id: z.string(),
        studentId: z.string(),
        displayName: z.string().nullish(),
        bio: z.string().nullish(),
        avatarAssetId: z.string().nullish(),
        status: z.string(),
        version: z.number(),
        assignedTo: z.string().nullish(),
        aiStatus: z.string().nullish(),
        aiRiskScore: z.number().nullish(),
        aiSummary: z.string().nullish(),
        aiCategories: z.array(z.string()).nullish(),
        reviewedByAi: z.boolean().nullish(),
        createdAt: z.string(),
      }),
    ),
    total: z.number(),
  }),
);
function ProfileQueue() {
  const { request, session } = usePilot();
  const [scope, setScope] = useState("unassigned");
  const [offset, setOffset] = useState(0);
  const [status, setStatus] = useState("PENDING");
  const [reason, setReason] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(
    (signal: AbortSignal) =>
      request(
        `/moderation/profiles?status=${status}&scope=${scope}&limit=50&offset=${offset}`,
        profilesResponse,
        { signal },
      ),
    [request, status, scope, offset],
  );
  const r = useResource(load);
  async function act(id: string, body?: object) {
    setBusy(true);
    setError("");
    try {
      await request(
        `/moderation/profiles/${encodeURIComponent(id)}/${body ? "review" : "claim"}`,
        acknowledgement,
        { method: "POST", ...(body ? { body } : {}) },
      );
      if (!body) {
        setScope("mine");
        setOffset(0);
      }
      r.retry();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="admin-section">
      <header className="admin-section-header">
        <h2>Duyệt hồ sơ</h2>
        {r.data && <p className="admin-secondary">{r.data.total} hồ sơ</p>}
      </header>
      <div className="admin-toolbar admin-form-grid">
        <SelectField
          label="Phân công hồ sơ"
          value={scope}
          onChange={(e) => {
            setScope(e.target.value);
            setOffset(0);
          }}
        >
          <option value="unassigned">Chưa phân công</option>
          <option value="mine">Đã nhận duyệt</option>
        </SelectField>
        <SelectField
          label="Trạng thái phiên bản"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setOffset(0);
          }}
        >
          <option value="PENDING">Chờ duyệt</option>
          <option value="APPROVED">Đã duyệt</option>
          <option value="REJECTED">Đã từ chối</option>
        </SelectField>
      </div>
      <LoadFeedback {...r} />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {r.data && !r.data.items.length && (
        <p className="admin-empty">Không có hồ sơ ở trạng thái này.</p>
      )}
      {Boolean(r.data?.items.length) && (
        <div className="admin-list admin-list-bordered">
          {r.data?.items.map((item) => (
            <article className="admin-review-item" key={item.id}>
              <header className="admin-section-header">
                <div className="admin-heading-group">
                  <h3>{item.displayName || "Hồ sơ chờ phân công"}</h3>
                  <p className="admin-secondary">
                    Phiên bản {item.version} ·{" "}
                    <time dateTime={item.createdAt}>
                      {dateLabel(item.createdAt)}
                    </time>
                  </p>
                </div>
                <div className="admin-form-actions">
                  {item.aiStatus && (
                    <span
                      className="admin-status"
                      data-tone={aiStatusTones[item.aiStatus] ?? "neutral"}
                    >
                      {aiStatusLabels[item.aiStatus] ?? item.aiStatus}
                      {typeof item.aiRiskScore === "number"
                        ? ` · ${Math.round(item.aiRiskScore * 100)}%`
                        : ""}
                    </span>
                  )}
                  <span
                    className="admin-status"
                    data-tone={statusTones[item.status] ?? "neutral"}
                  >
                    {statusLabels[item.status] ?? item.status}
                  </span>
                </div>
              </header>
              {item.assignedTo === session?.user.id ? (
                <>
                  {(item.aiSummary ||
                    (item.aiCategories && item.aiCategories.length > 0)) && (
                    <div className="admin-subsection">
                      <p className="admin-secondary">
                        <strong>Gợi ý từ AI:</strong>{" "}
                        {item.aiSummary || "Không có mô tả"}
                        {item.aiCategories && item.aiCategories.length > 0
                          ? ` (${item.aiCategories.join(", ")})`
                          : ""}
                      </p>
                      {item.status === "PENDING" && item.aiSummary && (
                        <Button
                          variant="ghost"
                          type="button"
                          onClick={() =>
                            setReason({
                              ...reason,
                              [item.id]: item.aiSummary ?? "",
                            })
                          }
                        >
                          Điền nhanh lý do theo AI
                        </Button>
                      )}
                    </div>
                  )}
                  <div className="admin-profile-content">
                    <AssetImage
                      id={item.avatarAssetId}
                      alt="Ảnh hồ sơ cần duyệt"
                    />
                    <p>{item.bio || "Chưa có giới thiệu"}</p>
                  </div>
                  {item.status === "PENDING" && (
                    <div className="admin-inline-review">
                      <Field
                        label="Lý do duyệt hồ sơ"
                        aria-label={`Lý do duyệt hồ sơ ${item.id}`}
                        value={reason[item.id] ?? ""}
                        onChange={(e) =>
                          setReason({ ...reason, [item.id]: e.target.value })
                        }
                        required
                        maxLength={2000}
                      />
                      <div className="admin-form-actions">
                        {["APPROVED", "REJECTED"].map((decision) => (
                          <Button
                            key={decision}
                            variant={
                              decision === "APPROVED" ? "primary" : "secondary"
                            }
                            disabled={busy || !reason[item.id]?.trim()}
                            onClick={() =>
                              void act(item.id, {
                                version: item.version,
                                decision,
                                reason: reason[item.id],
                              })
                            }
                          >
                            {decision === "APPROVED"
                              ? "Duyệt hồ sơ"
                              : "Từ chối hồ sơ"}
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : !item.assignedTo && item.status === "PENDING" ? (
                <div className="admin-form-actions">
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void act(item.id)}
                  >
                    Nhận duyệt hồ sơ
                  </Button>
                </div>
              ) : (
                <p className="admin-secondary">
                  Đã phân công cho kiểm duyệt viên khác.
                </p>
              )}
            </article>
          ))}
        </div>
      )}
      {Boolean(r.data && (r.data.items.length > 0 || offset > 0)) && (
        <div className="admin-pagination">
          <Button
            variant="ghost"
            disabled={!offset}
            onClick={() => setOffset(Math.max(0, offset - 50))}
          >
            Trang hồ sơ trước
          </Button>
          <Button
            variant="ghost"
            disabled={!r.data || offset + 50 >= r.data.total}
            onClick={() => setOffset(offset + 50)}
          >
            Trang hồ sơ sau
          </Button>
        </div>
      )}
    </section>
  );
}
export function Moderation() {
  const [profiles, setProfiles] = useState(false);
  return (
    <div className="admin-workspace">
      <header className="admin-page-header">
        <h1>Kiểm duyệt</h1>
      </header>
      <nav className="admin-nav" aria-label="Chức năng kiểm duyệt">
        <Button
          variant="ghost"
          aria-current={!profiles ? "page" : undefined}
          onClick={() => setProfiles(false)}
        >
          Báo cáo
        </Button>
        <Button
          variant="ghost"
          aria-current={profiles ? "page" : undefined}
          onClick={() => setProfiles(true)}
        >
          Phiên bản hồ sơ
        </Button>
      </nav>
      <div className="admin-content">
        {profiles ? <ProfileQueue /> : <ReportQueue />}
      </div>
    </div>
  );
}
