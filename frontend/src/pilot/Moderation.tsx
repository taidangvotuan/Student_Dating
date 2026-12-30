import { z } from "zod";
import { AssetImage } from "./AssetImage";
import { useCallback, useState, type FormEvent } from "react";
import { Button, DateField, Field, Modal, SelectField } from "../components/ui";
import { useI18n, type Locale } from "../i18n";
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

const statusLabelsVi: Record<string, string> = {
  CHO_DUYET: "Chờ duyệt",
  DANG_XU_LY: "Đang xử lý",
  DA_XU_LY: "Đã xử lý",
  BAC_BO: "Đã bác bỏ",
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Đã từ chối",
};
const statusLabelsEn: Record<string, string> = {
  CHO_DUYET: "Pending",
  DANG_XU_LY: "In review",
  DA_XU_LY: "Resolved",
  BAC_BO: "Dismissed",
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};
const statusLabel = (code: string, locale: Locale) =>
  (locale === "en" ? statusLabelsEn : statusLabelsVi)[code] ?? code;

const statusTones: Record<string, string> = {
  CHO_DUYET: "warning",
  DANG_XU_LY: "warning",
  DA_XU_LY: "success",
  BAC_BO: "neutral",
  PENDING: "warning",
  APPROVED: "success",
  REJECTED: "danger",
};
const actionLabelsVi: Record<string, string> = {
  CLOSE: "Đóng báo cáo",
  WARN: "Cảnh cáo",
  HIDE_CONTENT: "Ẩn nội dung",
  SUSPEND: "Tạm khóa tài khoản",
  BAN: "Cấm tài khoản",
};
const actionLabelsEn: Record<string, string> = {
  CLOSE: "Close report",
  WARN: "Warn",
  HIDE_CONTENT: "Hide content",
  SUSPEND: "Suspend account",
  BAN: "Ban account",
};
const actionLabel = (code: string, locale: Locale) =>
  (locale === "en" ? actionLabelsEn : actionLabelsVi)[code] ?? code;

const contextLabelsVi: Record<string, string> = {
  PROFILE: "Hồ sơ",
  MESSAGE: "Tin nhắn",
  IMAGE: "Hình ảnh",
  CONVERSATION: "Cuộc trò chuyện",
};
const contextLabelsEn: Record<string, string> = {
  PROFILE: "Profile",
  MESSAGE: "Message",
  IMAGE: "Image",
  CONVERSATION: "Conversation",
};
const contextLabel = (code: string, locale: Locale) =>
  (locale === "en" ? contextLabelsEn : contextLabelsVi)[code] ?? code;

function EvidenceSnapshot({ snapshot }: { snapshot: Record<string, unknown> }) {
  const { t } = useI18n();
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
      aria-label={t("mod.evidenceAria")}
    >
      <h3>{t("mod.evidenceHeading")}</h3>
      {typeof profile.displayName === "string" && <p>{profile.displayName}</p>}
      {typeof profile.bio === "string" && (
        <blockquote>{profile.bio}</blockquote>
      )}
      {typeof message.body === "string" && (
        <blockquote>{message.body}</blockquote>
      )}
      {typeof message.sentAt === "string" && (
        <p className="admin-secondary">
          {t("mod.evidenceSentAt", { date: dateLabel(message.sentAt) })}
        </p>
      )}
      {Boolean(message.deletedAt) && (
        <p className="admin-secondary">{t("mod.evidenceDeleted")}</p>
      )}
      {assetId && <AssetImage id={assetId} alt={t("mod.evidenceAlt")} />}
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
  const { locale, t } = useI18n();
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
    if (!reason.trim()) return setError(t("mod.decisionRequired"));
    const suspend = action === "SUSPEND" && !reject;
    const endsAt = new Date(`${endsOn}T${endsTime}`);
    if (suspend && !/^\d{4}-\d{2}-\d{2}$/.test(endsOn))
      return setError(t("mod.suspendDateInvalid"));
    if (suspend && !(endsAt.getTime() > Date.now()))
      return setError(t("mod.suspendFutureError"));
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
      setError(errorText(err, locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={t("mod.reviewTitle")}
      className="admin-modal"
      onClose={onClose}
    >
      <LoadFeedback {...resource} />
      {report && (
        <div className="admin-review-detail">
          <div className="admin-section-header">
            <div className="admin-heading-group">
              <h3>{reasonLabel(report.reasonCategory, locale)}</h3>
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
              {statusLabel(report.status, locale)}
            </span>
          </div>
          <dl className="admin-definition-list">
            <div>
              <dt>{t("mod.reportedAccount")}</dt>
              <dd>
                <code>{report.reportedStudentId}</code>
              </dd>
            </div>
            {report.context && (
              <div>
                <dt>{t("mod.reportSource")}</dt>
                <dd>
                  {contextLabel(report.context.type, locale)}
                  {report.context.id && (
                    <code className="admin-secondary">{report.context.id}</code>
                  )}
                </dd>
              </div>
            )}
            {report.reasonNote && (
              <div>
                <dt>{t("mod.reportContent")}</dt>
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
              aria-label={t("mod.historyAria")}
            >
              <h3>{t("mod.historyTitle")}</h3>
              <ul className="admin-history">
                {report.history.map((item) => (
                  <li key={item.id}>
                    <div className="admin-history-meta">
                      {item.action && (
                        <strong>{actionLabel(item.action, locale)}</strong>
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
                        {t("mod.reviewerLabel", { id: item.reviewerId })}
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
              <h3>{t("mod.decisionHeading")}</h3>
              <div className="admin-form-grid">
                <SelectField
                  label={t("mod.decisionLabel")}
                  value={action}
                  onChange={(event) => setAction(event.target.value)}
                >
                  <option value="CLOSE">{t("mod.actionClose")}</option>
                  <option value="WARN">{t("mod.actionWarn")}</option>
                  <option value="HIDE_CONTENT">
                    {t("mod.actionHideContent")}
                  </option>
                  <option value="SUSPEND">{t("mod.actionSuspend")}</option>
                  <option value="BAN">{t("mod.actionBan")}</option>
                </SelectField>
                {action === "SUSPEND" && !reject && (
                  <>
                    <DateField
                      label={t("mod.suspendUntil")}
                      value={endsOn}
                      onChange={setEndsOn}
                      min={todayIso()}
                      required
                    />
                    <Field
                      label={t("mod.suspendEndsTime")}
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
                {t("mod.dismissCheckbox")}
              </label>
              <Field
                label={t("mod.decisionReasonLabel")}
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
                  {t("mod.reloadReport")}
                </Button>
                <div className="admin-action-cluster">
                  <Button variant="secondary" onClick={onClose}>
                    {t("common.cancel")}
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
                    {t("common.confirm")}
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
  const { locale, t } = useI18n();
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
        <h2>{t("mod.reportsHeading")}</h2>
      </header>
      <div className="admin-toolbar admin-form-grid">
        <SelectField
          label={t("mod.assignmentLabel")}
          value={scope}
          onChange={(e) => {
            setScope(e.target.value);
            setPageCursor("");
          }}
        >
          <option value="mine">{t("mod.scopeMine")}</option>
          <option value="unassigned">{t("mod.scopeUnassigned")}</option>
        </SelectField>
        <SelectField
          label={t("mod.reportStatusLabel")}
          value={status}
          onChange={(event) => {
            setPageCursor("");
            setStatus(event.target.value);
          }}
        >
          <option value="CHO_DUYET">{t("mod.statusPending")}</option>
          <option value="DANG_XU_LY">{t("mod.statusInReview")}</option>
          <option value="DA_XU_LY">{t("mod.statusResolved")}</option>
          <option value="BAC_BO">{t("mod.statusDismissedOption")}</option>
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
        <section
          className="admin-queue-block"
          aria-label={t("mod.reportsListAria")}
        >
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
                          (err) => setClaimError(errorText(err, locale)),
                        )
                        .finally(() => setClaimBusy(false));
                    } else setSelected(report.id);
                  }}
                >
                  <span className="admin-list-copy">
                    <strong>
                      {reasonLabel(report.reasonCategory, locale)}
                    </strong>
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
                      {statusLabel(report.status, locale)}
                    </span>
                    {scope === "unassigned" && (
                      <span className="admin-row-cta">
                        {t("mod.assignToMe")}
                      </span>
                    )}
                  </span>
                </Button>
              ))}
            </div>
          ) : (
            <p className="admin-empty">{t("mod.emptyReportsStatus")}</p>
          )}
          {(pageCursor || resource.data.nextCursor) && (
            <div className="admin-pagination">
              {pageCursor && (
                <Button variant="ghost" onClick={() => setPageCursor("")}>
                  {t("mod.backToStart")}
                </Button>
              )}
              {resource.data.nextCursor && (
                <Button
                  variant="secondary"
                  onClick={() => setPageCursor(resource.data?.nextCursor ?? "")}
                >
                  {t("mod.nextPage")}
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
            setNotice(t("mod.decisionSaved"));
            resource.retry();
          }}
        />
      )}
    </section>
  );
}

const aiStatusLabelsVi: Record<string, string> = {
  PENDING: "AI: Đang quét",
  SAFE: "AI: An toàn",
  REVIEW: "AI: Cần xem xét",
  REJECT: "AI: Nguy cơ cao",
  FAILED: "AI: Lỗi quét",
  SKIPPED: "AI: Đã bỏ qua",
};
const aiStatusLabelsEn: Record<string, string> = {
  PENDING: "AI: Scanning",
  SAFE: "AI: Safe",
  REVIEW: "AI: Needs review",
  REJECT: "AI: High risk",
  FAILED: "AI: Scan failed",
  SKIPPED: "AI: Skipped",
};
const aiStatusLabel = (code: string, locale: Locale) =>
  (locale === "en" ? aiStatusLabelsEn : aiStatusLabelsVi)[code] ?? code;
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
  const { locale, t } = useI18n();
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
      setError(errorText(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="admin-section">
      <header className="admin-section-header">
        <h2>{t("mod.profileQueueHeading")}</h2>
        {r.data && <p className="admin-secondary">{r.data.total}</p>}
      </header>
      <div className="admin-toolbar admin-form-grid">
        <SelectField
          label={t("mod.profileAssignmentLabel")}
          value={scope}
          onChange={(e) => {
            setScope(e.target.value);
            setOffset(0);
          }}
        >
          <option value="unassigned">{t("mod.scopeUnassigned")}</option>
          <option value="mine">{t("mod.profileScopeMine")}</option>
        </SelectField>
        <SelectField
          label={t("mod.revisionStatusLabel")}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setOffset(0);
          }}
        >
          <option value="PENDING">{t("mod.statusPending")}</option>
          <option value="APPROVED">{t("mod.statusApproved")}</option>
          <option value="REJECTED">{t("mod.statusRejected")}</option>
        </SelectField>
      </div>
      <LoadFeedback {...r} />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {r.data && !r.data.items.length && (
        <p className="admin-empty">{t("mod.emptyProfilesStatus")}</p>
      )}
      {Boolean(r.data?.items.length) && (
        <div className="admin-list admin-list-bordered">
          {r.data?.items.map((item) => (
            <article className="admin-review-item" key={item.id}>
              <header className="admin-section-header">
                <div className="admin-heading-group">
                  <h3>{item.displayName || t("mod.unassignedProfileTitle")}</h3>
                  <p className="admin-secondary">
                    {t("mod.versionNumber", { version: item.version })} ·{" "}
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
                      {aiStatusLabel(item.aiStatus, locale)}
                      {typeof item.aiRiskScore === "number"
                        ? ` · ${Math.round(item.aiRiskScore * 100)}%`
                        : ""}
                    </span>
                  )}
                  <span
                    className="admin-status"
                    data-tone={statusTones[item.status] ?? "neutral"}
                  >
                    {statusLabel(item.status, locale)}
                  </span>
                </div>
              </header>
              {item.assignedTo === session?.user.id ? (
                <>
                  {(item.aiSummary ||
                    (item.aiCategories && item.aiCategories.length > 0)) && (
                    <div className="admin-subsection">
                      <p className="admin-secondary">
                        <strong>{t("mod.aiSuggestion")}</strong>{" "}
                        {item.aiSummary || t("mod.aiNoDescription")}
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
                          {t("mod.fillReasonFromAi")}
                        </Button>
                      )}
                    </div>
                  )}
                  <div className="admin-profile-content">
                    <AssetImage
                      id={item.avatarAssetId}
                      alt={t("mod.profileAvatarAlt")}
                    />
                    <p>{item.bio || t("mod.noBioYet")}</p>
                  </div>
                  {item.status === "PENDING" && (
                    <div className="admin-inline-review">
                      <Field
                        label={t("mod.profileReasonLabel")}
                        aria-label={t("mod.profileReasonAria", { id: item.id })}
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
                              ? t("mod.approveProfile")
                              : t("mod.rejectProfile")}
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
                    {t("mod.claimProfile")}
                  </Button>
                </div>
              ) : (
                <p className="admin-secondary">{t("mod.assignedToOther")}</p>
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
            {t("mod.prevProfilesPage")}
          </Button>
          <Button
            variant="ghost"
            disabled={!r.data || offset + 50 >= r.data.total}
            onClick={() => setOffset(offset + 50)}
          >
            {t("mod.nextProfilesPage")}
          </Button>
        </div>
      )}
    </section>
  );
}
export function Moderation() {
  const { t } = useI18n();
  const [profiles, setProfiles] = useState(false);
  return (
    <div className="admin-workspace">
      <header className="admin-page-header">
        <h1>{t("mod.title")}</h1>
      </header>
      <nav className="admin-nav" aria-label={t("mod.navAria")}>
        <Button
          variant="ghost"
          aria-current={!profiles ? "page" : undefined}
          onClick={() => setProfiles(false)}
        >
          {t("mod.tabReports")}
        </Button>
        <Button
          variant="ghost"
          aria-current={profiles ? "page" : undefined}
          onClick={() => setProfiles(true)}
        >
          {t("mod.profileVersionsTab")}
        </Button>
      </nav>
      <div className="admin-content">
        {profiles ? <ProfileQueue /> : <ReportQueue />}
      </div>
    </div>
  );
}
