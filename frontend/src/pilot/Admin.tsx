import {
  Activity,
  CalendarRange,
  Download,
  Flag,
  Gavel,
  Heart,
  HeartHandshake,
  Lock,
  MailCheck,
  MessageCircle,
  Percent,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserPlus,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useState, type FormEvent, type ReactNode } from "react";
import { z } from "zod";
import { Button, DateField, Field, Modal, SelectField } from "../components/ui";
import {
  formatLocaleNumber,
  translateFaculty,
  translateInterest,
  useI18n,
  type Locale,
} from "../i18n";
import { dateLabel, dateTimeLabel, formatDay } from "../services/dates";
import { acknowledgement, errorText, payload } from "./api";
import { LoadFeedback } from "./Feedback";
import { StudyField } from "./StudyField";
import { AccountRequestQueue } from "./AccountSupport";
import { usePilot } from "./PilotProvider";
import { useResource } from "./useResource";
import { reasonLabel } from "./ReportDialog";
import "./admin.css";

const roleLabelsVi: Record<string, string> = {
  USER: "Sinh viên",
  MODERATOR: "Kiểm duyệt viên",
  ADMIN: "Quản trị viên",
};
const roleLabelsEn: Record<string, string> = {
  USER: "Student",
  MODERATOR: "Moderator",
  ADMIN: "Admin",
};
const roleLabel = (role: string, locale: Locale) =>
  (locale === "en" ? roleLabelsEn : roleLabelsVi)[role] ?? role;

const statusLabelsVi: Record<string, string> = {
  HOAT_DONG: "Hoạt động",
  TAM_KHOA: "Tạm khóa",
  KHOA_VINH_VIEN: "Bị cấm",
  NGUNG_SU_DUNG: "Ngừng sử dụng",
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Đã từ chối",
  ACTIVE: "Đang hiển thị",
  HIDDEN: "Đang ẩn",
  INCOMPLETE: "Chưa hoàn thiện",
  LOCKED: "Bị khóa",
  DEACTIVATED: "Ngừng sử dụng",
};
const statusLabelsEn: Record<string, string> = {
  HOAT_DONG: "Active",
  TAM_KHOA: "Suspended",
  KHOA_VINH_VIEN: "Banned",
  NGUNG_SU_DUNG: "Deactivated",
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  ACTIVE: "Visible",
  HIDDEN: "Hidden",
  INCOMPLETE: "Incomplete",
  LOCKED: "Locked",
  DEACTIVATED: "Deactivated",
};
const statusLabel = (code: string, locale: Locale) =>
  (locale === "en" ? statusLabelsEn : statusLabelsVi)[code] ?? code;

const dataLabelsVi: Record<string, string> = {
  faculty: "Khoa",
  cohort: "Khóa",
  day: "Ngày",
  registered: "Đăng ký",
  verified: "Đã xác thực email",
  likes: "Lượt thích",
  firstMatches: "Ghép đôi lần đầu",
  reconnections: "Kết nối lại",
  conversations: "Hội thoại",
  activeUsers: "Người hoạt động",
  matchRate: "Tỷ lệ ghép đôi",
  status: "Trạng thái",
  count: "Số lượng",
  dimension: "Phân nhóm",
  label: "Nhóm",
  likingUsers: "Người đã thích",
  matchedUsers: "Người đã ghép đôi",
  rate: "Tỷ lệ",
  createdConversations: "Hội thoại mới",
  messages: "Tin nhắn",
  messagingUsers: "Người nhắn tin",
  reportLevel: "Mức độ",
  accounts: "Số tài khoản",
  accountsPending: "Đang chờ xử lý",
  reports: "Báo cáo",
  pending: "Đang xử lý",
  category: "Loại vi phạm",
  resolved: "Đã xử lý",
  rejected: "Đã bác bỏ",
  name: "Tên",
  students: "Sinh viên",
  action: "Biện pháp",
  decisions: "Lượt xử lý",
};
const dataLabelsEn: Record<string, string> = {
  faculty: "Faculty",
  cohort: "Cohort",
  day: "Date",
  registered: "Registered",
  verified: "Email verified",
  likes: "Likes",
  firstMatches: "First matches",
  reconnections: "Reconnections",
  conversations: "Conversations",
  activeUsers: "Active users",
  matchRate: "Match rate",
  status: "Status",
  count: "Count",
  dimension: "Dimension",
  label: "Group",
  likingUsers: "Users who liked",
  matchedUsers: "Matched users",
  rate: "Rate",
  createdConversations: "New conversations",
  messages: "Messages",
  messagingUsers: "Messaging users",
  reportLevel: "Severity",
  accounts: "Accounts",
  accountsPending: "Pending",
  reports: "Reports",
  pending: "In review",
  category: "Category",
  resolved: "Resolved",
  rejected: "Dismissed",
  name: "Name",
  students: "Students",
  action: "Action",
  decisions: "Decisions",
};
const dataLabel = (key: string, locale: Locale) =>
  (locale === "en" ? dataLabelsEn : dataLabelsVi)[key] ?? key;

const reportTitlesEn: Record<string, string> = {
  registration: "Registrations & verification",
  profiles: "Profile statuses",
  connections: "Connections & matches",
  matchRates: "Match rates by group",
  conversations: "Conversation activity",
  reportedAccounts: "Reported accounts",
  violations: "Violation categories",
  interests: "Popular interests",
  sanctions: "Moderation sanctions",
  semesters: "Semester breakdown",
};

function displayValue(
  key: string,
  value: unknown,
  locale: Locale = "vi",
): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number")
    return `${formatLocaleNumber(value, locale)}${key === "rate" || key === "matchRate" ? "%" : ""}`;
  if (typeof value === "boolean")
    return value
      ? locale === "en"
        ? "Yes"
        : "Có"
      : locale === "en"
        ? "No"
        : "Không";
  if (typeof value === "string") {
    if (
      (key === "birthDate" || key === "day") &&
      /^\d{4}-\d{2}-\d{2}$/.test(value)
    )
      return formatDay(value);
    if (key === "status") return statusLabel(value, locale);
    if (key === "category") return reasonLabel(value, locale);
    if (key === "faculty") return translateFaculty(value, locale);
    if (key === "name") return translateInterest(value, locale);
    if (key === "reportLevel" && locale === "en")
      return value.replace(/\bbáo cáo\b/g, (match) =>
        value.trim().startsWith("1 ") ? "report" : match ? "reports" : match,
      );
    if (key === "dimension")
      return value === "interestGroup"
        ? locale === "en"
          ? "Interest group"
          : "Nhóm sở thích"
        : dataLabel(value, locale);
    if (key === "action")
      return (
        (locale === "en"
          ? ({
              WARN: "Warning",
              SUSPEND: "Suspension",
              BAN: "Ban",
            } as Record<string, string>)
          : ({
              WARN: "Cảnh báo",
              SUSPEND: "Tạm khóa",
              BAN: "Cấm tài khoản",
            } as Record<string, string>))[value] ?? value
      );
    return value;
  }
  return JSON.stringify(value);
}

const accountsResponse = payload(
  z.object({
    items: z.array(
      z.object({
        id: z.string(),
        email: z.string(),
        role: z.string(),
        accountStatus: z.string(),
        deactivatedAt: z.string().nullish(),
        moderationHidden: z.boolean().default(false),
        hiddenImages: z
          .array(
            z.object({
              assetId: z.uuid(),
              uploadedAt: z.string(),
              isCurrent: z.boolean(),
            }),
          )
          .default([]),
      }),
    ),
    total: z.number(),
  }),
);
const catalogResponse = payload(
  z.object({
    items: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        groupId: z.string().nullish(),
        isActive: z.boolean(),
      }),
    ),
    groups: z.array(
      z.object({ id: z.string(), name: z.string(), isActive: z.boolean() }),
    ),
  }),
);
const aiModerationConfigSchema = z.object({
  enabled: z.boolean().default(true),
  autoApproveEnabled: z.boolean().default(false),
  autoRejectEnabled: z.boolean().default(true),
  lowRiskThreshold: z.number().min(0).max(1).default(0.2),
  highRiskThreshold: z.number().min(0).max(1).default(0.85),
  requireHumanFace: z.boolean().default(false),
});

const settingsResponse = payload(
  z.object({
    version: z.number(),
    communityRules: z.string(),
    aiModerationConfig: aiModerationConfigSchema.nullish(),
  }),
);
const semestersResponse = payload(
  z.object({
    items: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        startsOn: z.string(),
        endsOn: z.string(),
      }),
    ),
  }),
);
const analyticsResponse = payload(
  z.object({
    asOf: z.string(),
    coverageStart: z.string().nullish(),
    summary: z.record(z.string(), z.number()),
    reports: z.array(
      z.object({
        key: z.string(),
        title: z.string(),
        rows: z.array(z.record(z.string(), z.unknown())),
      }),
    ),
  }),
);

function Feedback({ error, notice }: { error: string; notice?: string }) {
  return (
    <>
      {error && (
        <p role="alert" className="error admin-feedback" data-tone="danger">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="admin-feedback" data-tone="success">
          {notice}
        </p>
      )}
    </>
  );
}
function Table({
  headers,
  children,
  label,
  empty = false,
  emptyMessage,
}: {
  headers: string[];
  children: ReactNode;
  label: string;
  empty?: boolean;
  emptyMessage?: string;
}) {
  const { t } = useI18n();
  return (
    <div
      className="pilot-table-scroll admin-table-wrap"
      tabIndex={0}
      role="region"
      aria-label={label}
    >
      <table className="pilot-table admin-table">
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {empty ? (
            <tr>
              <td className="admin-empty" colSpan={headers.length}>
                {emptyMessage ?? t("admin.emptyData")}
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
  );
}
/**
 * Checks two typed dates (yyyy-mm-dd once valid). Returns the message to show, or "" when
 * the range can be sent.
 */
function dayRangeError(
  from: string,
  to: string,
  required: boolean,
  locale: Locale,
): string {
  const valid = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (
    (required && !from) ||
    (from && !valid(from)) ||
    (required && !to) ||
    (to && !valid(to))
  )
    return locale === "en"
      ? "Enter dates as dd/mm/yyyy, for example 01/09/2026."
      : "Nhập ngày theo dạng dd/mm/yyyy, ví dụ 01/09/2026.";
  if (from && to && to < from)
    return locale === "en"
      ? "End date must be on or after start date."
      : "Ngày kết thúc phải từ ngày bắt đầu trở đi.";
  return "";
}

function useAction() {
  const { locale, t } = useI18n();
  const { request } = usePilot();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  return {
    error,
    notice,
    busy,
    run: async (
      path: string,
      method: "POST" | "PUT" | "PATCH",
      body: object,
      done: () => void,
    ) => {
      setBusy(true);
      setError("");
      setNotice("");
      try {
        await request(path, acknowledgement, { method, body });
        setNotice(t("admin.changesSaved"));
        done();
      } catch (err) {
        setError(errorText(err, locale));
      } finally {
        setBusy(false);
      }
    },
  };
}
/** What to look up: a whole address or a whole account ID, or null for anything else. */
function accountLookup(
  text: string,
): { id: string } | { email: string } | null {
  const value = text.trim().toLowerCase();
  if (z.uuid().safeParse(value).success) return { id: value };
  if (z.email().safeParse(value).success) return { email: value };
  return null;
}
/** The start of the account ID, which tells apart rows whose masked addresses look the same. */
const accountCode = (id: string) => `#${id.slice(0, 6)}`;

function Accounts() {
  const { locale, t, formatNumber } = useI18n();
  const { request, session } = usePilot();
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState("");
  const [searchError, setSearchError] = useState("");
  const [lookup, setLookup] = useState<ReturnType<typeof accountLookup>>(null);
  const [id, setId] = useState("");
  const [role, setRole] = useState("USER");
  const [reason, setReason] = useState("");
  const action = useAction();
  const load = useCallback(
    (signal: AbortSignal) =>
      lookup
        ? request("/admin/accounts/lookup", accountsResponse, {
            method: "POST",
            body: lookup,
            signal,
          })
        : request(
            `/admin/accounts?limit=50&offset=${offset}`,
            accountsResponse,
            { signal },
          ),
    [request, offset, lookup],
  );
  const r = useResource(load);
  const editing = r.data?.items.find((item) => item.id === id);
  return (
    <section className="admin-section">
      <header className="admin-section-header">
        <h2>{t("admin.accountsHeading")}</h2>
        {r.data && (
          <p className="admin-secondary">
            {t("admin.totalAccounts", { count: formatNumber(r.data.total) })}
          </p>
        )}
      </header>
      <p className="admin-privacy-note">
        <Lock size={16} aria-hidden="true" />
        <span>{t("admin.privacyNoteAccounts")}</span>
      </p>
      <form
        className="admin-search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          const next = accountLookup(search);
          const invalid = Boolean(search.trim()) && !next;
          setSearchError(invalid ? t("admin.searchAccountInvalid") : "");
          if (invalid) return;
          setOffset(0);
          setLookup(next);
        }}
      >
        <Field
          label={t("admin.searchAccount")}
          placeholder={t("admin.searchEmailPlaceholder")}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={!!searchError}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Button type="submit" variant="secondary">
          <Search size={16} aria-hidden="true" /> {t("admin.searchButton")}
        </Button>
        {lookup && (
          <Button
            variant="ghost"
            onClick={() => {
              setSearch("");
              setSearchError("");
              setLookup(null);
              setOffset(0);
            }}
          >
            {t("admin.viewAll")}
          </Button>
        )}
      </form>
      <Feedback error={searchError} />
      <LoadFeedback {...r} />
      <Feedback {...action} />
      {r.data && (
        <>
          <Table
            label={t("admin.tableAccountsLabel")}
            headers={[
              t("admin.colAccount"),
              t("admin.colRole"),
              t("admin.colStatus"),
              t("admin.colActions"),
            ]}
            empty={!r.data.items.length}
            emptyMessage={
              lookup ? t("admin.noAccountFound") : t("admin.noAccountsYet")
            }
          >
            {r.data.items.map((item) => (
              <tr key={item.id}>
                <td className="admin-account-name">
                  <span>
                    <UserRound size={16} aria-hidden="true" />
                    {item.email}{" "}
                    <code className="admin-account-code">
                      {accountCode(item.id)}
                    </code>
                  </span>
                </td>
                <td>
                  <span className="admin-role" data-role={item.role}>
                    {roleLabel(item.role, locale)}
                  </span>
                </td>
                <td>
                  <span
                    className="admin-status"
                    data-tone={
                      item.deactivatedAt
                        ? "neutral"
                        : item.accountStatus === "HOAT_DONG"
                          ? "success"
                          : "danger"
                    }
                  >
                    {item.deactivatedAt
                      ? t("admin.statusDeactivated")
                      : statusLabel(item.accountStatus, locale)}
                  </span>
                  {item.moderationHidden && (
                    <small className="admin-secondary">
                      {t("admin.moderationHiddenNote")}
                    </small>
                  )}
                  {item.hiddenImages.length > 0 && (
                    <small className="admin-secondary">
                      {t("admin.hiddenImages", {
                        count: formatNumber(item.hiddenImages.length),
                      })}
                    </small>
                  )}
                </td>
                <td>
                  <Button
                    variant="secondary"
                    aria-label={t("admin.editAccountAria", {
                      email: item.email,
                      code: accountCode(item.id),
                    })}
                    onClick={() => {
                      setId(item.id);
                      setRole(item.role);
                      setReason("");
                    }}
                  >
                    {t("admin.edit")}
                  </Button>
                </td>
              </tr>
            ))}
          </Table>
          <div className="admin-pagination">
            <Button
              variant="ghost"
              disabled={!offset}
              onClick={() => setOffset(Math.max(0, offset - 50))}
            >
              {t("admin.prevPage")}
            </Button>
            <span>
              {r.data.total > 0
                ? `${formatNumber(offset + 1)}–${formatNumber(Math.min(offset + r.data.items.length, r.data.total))} / ${formatNumber(r.data.total)}`
                : t("admin.zeroAccounts")}
            </span>
            <Button
              variant="ghost"
              disabled={offset + 50 >= r.data.total}
              onClick={() => setOffset(offset + 50)}
            >
              {t("admin.nextPage")}
            </Button>
          </div>
        </>
      )}
      {id && (
        <Modal
          title={t("admin.editAccountTitle")}
          className="admin-modal"
          onClose={() => setId("")}
        >
          <form
            className="admin-form"
            onSubmit={(e) => {
              e.preventDefault();
              void action.run(
                `/admin/accounts/${encodeURIComponent(id)}/role`,
                "PUT",
                { role, reason },
                r.retry,
              );
            }}
          >
            <p className="admin-account-name">
              {editing?.email}{" "}
              <code className="admin-account-code">{accountCode(id)}</code>
            </p>
            <SelectField
              label={t("admin.newRoleLabel")}
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              <option value="USER">{t("admin.roleUser")}</option>
              <option value="MODERATOR">{t("admin.roleModerator")}</option>
              <option value="ADMIN">{t("admin.roleAdmin")}</option>
            </SelectField>
            <Field
              label={t("admin.accountChangeReason")}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              maxLength={1000}
            />
            <Feedback {...action} />
            <div className="admin-form-actions">
              <Button type="submit" disabled={action.busy}>
                {t("admin.saveRole")}
              </Button>
              {editing?.moderationHidden && session?.user.id !== id && (
                <Button
                  variant="secondary"
                  disabled={action.busy || !reason.trim()}
                  onClick={() =>
                    void action.run(
                      `/admin/accounts/${encodeURIComponent(id)}/restore-profile`,
                      "POST",
                      { reason },
                      r.retry,
                    )
                  }
                >
                  {t("admin.restoreProfile")}
                </Button>
              )}
              <Button
                variant="secondary"
                disabled={action.busy || !reason.trim()}
                onClick={() =>
                  void action.run(
                    `/admin/accounts/${encodeURIComponent(id)}/restore`,
                    "POST",
                    { reason },
                    r.retry,
                  )
                }
              >
                {t("admin.restoreAccount")}
              </Button>
            </div>
            {editing &&
              editing.hiddenImages.length > 0 &&
              session?.user.id !== id && (
                <section>
                  <h3>
                    {t("admin.hiddenImages", {
                      count: formatNumber(editing.hiddenImages.length),
                    })}
                  </h3>
                  {editing.hiddenImages.map(
                    ({ assetId, uploadedAt, isCurrent }) => {
                      const code = `#${assetId.slice(0, 8)}`;
                      return (
                        <div className="admin-inline-review" key={assetId}>
                          <div className="admin-list-copy">
                            <code title={assetId}>{code}</code>
                            <time dateTime={uploadedAt}>
                              {dateTimeLabel(uploadedAt)}
                            </time>
                            {isCurrent && (
                              <strong>{t("admin.currentAvatar")}</strong>
                            )}
                          </div>
                          <Button
                            variant="secondary"
                            aria-label={t("admin.restoreImageAria", { code })}
                            disabled={action.busy || !reason.trim()}
                            onClick={() =>
                              void action.run(
                                `/admin/accounts/${encodeURIComponent(id)}/restore-image`,
                                "POST",
                                { assetId, reason: reason.trim() },
                                () => {
                                  setReason("");
                                  r.retry();
                                },
                              )
                            }
                          >
                            {t("admin.restoreImage")}
                          </Button>
                        </div>
                      );
                    },
                  )}
                </section>
              )}
          </form>
        </Modal>
      )}
    </section>
  );
}
function Catalog() {
  const { locale, t, formatNumber } = useI18n();
  const { request } = usePilot();
  const load = useCallback(
    (signal: AbortSignal) =>
      request("/admin/interests", catalogResponse, { signal }),
    [request],
  );
  const r = useResource(load);
  const action = useAction();
  const [name, setName] = useState("");
  const [group, setGroup] = useState("");
  const [groupName, setGroupName] = useState("");
  const [editing, setEditing] = useState<{
    id: string;
    kind: "interest-groups" | "interests";
    name: string;
    groupId: string;
  } | null>(null);
  return (
    <section className="admin-section">
      <header className="admin-section-header">
        <h2>{t("admin.catalogHeading")}</h2>
        {r.data && (
          <p className="admin-secondary">
            {t("admin.catalogCount", {
              groups: formatNumber(r.data.groups.length),
              items: formatNumber(r.data.items.length),
            })}
          </p>
        )}
      </header>
      <Feedback {...action} />
      <LoadFeedback {...r} />
      <div className="admin-split">
        <section className="admin-subsection">
          <h3>{t("admin.interestGroupsHeading")}</h3>
          <form
            className="admin-inline-create"
            onSubmit={(e) => {
              e.preventDefault();
              void action.run(
                "/admin/interest-groups",
                "POST",
                { name: groupName },
                () => {
                  setGroupName("");
                  r.retry();
                },
              );
            }}
          >
            <Field
              label={t("admin.newGroupName")}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              required
              maxLength={100}
            />
            <Button type="submit" disabled={action.busy}>
              {t("admin.addGroup")}
            </Button>
          </form>
          {r.data && !r.data.groups.length && (
            <p className="admin-empty">{t("admin.noGroups")}</p>
          )}
          {Boolean(r.data?.groups.length) && (
            <div className="admin-list admin-list-bordered">
              {r.data?.groups.map((item) => (
                <div className="admin-list-row" key={item.id}>
                  <div className="admin-list-body">
                    <strong>{item.name}</strong>
                    <span
                      className="admin-status"
                      data-tone={item.isActive ? "success" : "neutral"}
                    >
                      {item.isActive
                        ? t("admin.activeBadge")
                        : t("admin.inactiveBadge")}
                    </span>
                  </div>
                  <div className="admin-form-actions">
                    <Button
                      variant="secondary"
                      onClick={() =>
                        setEditing({
                          id: item.id,
                          kind: "interest-groups",
                          name: item.name,
                          groupId: "",
                        })
                      }
                    >
                      {t("admin.editGroup")}
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={action.busy}
                      onClick={() =>
                        void action.run(
                          `/admin/interest-groups/${encodeURIComponent(item.id)}`,
                          "PATCH",
                          { isActive: !item.isActive },
                          r.retry,
                        )
                      }
                    >
                      {item.isActive
                        ? t("admin.deactivateGroup")
                        : t("admin.reactivateGroup")}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="admin-subsection">
          <h3>{t("admin.interestsHeading")}</h3>
          <form
            className="admin-inline-create admin-inline-create-pair"
            onSubmit={(e) => {
              e.preventDefault();
              void action.run(
                "/admin/interests",
                "POST",
                { name, ...(group ? { groupId: group } : {}) },
                () => {
                  setName("");
                  r.retry();
                },
              );
            }}
          >
            <Field
              label={t("admin.newInterestName")}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={100}
            />
            <SelectField
              label={t("admin.interestGroupLabel")}
              value={group}
              onChange={(e) => setGroup(e.target.value)}
            >
              <option value="">{t("admin.noGroupOption")}</option>
              {r.data?.groups
                .filter((item) => item.isActive)
                .map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                  </option>
                ))}
            </SelectField>
            <Button type="submit" disabled={action.busy}>
              {t("admin.addInterest")}
            </Button>
          </form>
          {r.data && !r.data.items.length && (
            <p className="admin-empty">{t("admin.noInterests")}</p>
          )}
          {Boolean(r.data?.items.length) && (
            <div className="admin-list admin-list-bordered">
              {r.data?.items.map((item) => (
                <div className="admin-list-row" key={item.id}>
                  <div className="admin-list-body">
                    <strong>{translateInterest(item.name, locale)}</strong>
                    <span className="admin-secondary">
                      {r.data?.groups.find((entry) => entry.id === item.groupId)
                        ?.name ?? t("admin.noGroupOption")}
                    </span>
                    <span
                      className="admin-status"
                      data-tone={item.isActive ? "success" : "neutral"}
                    >
                      {item.isActive
                        ? t("admin.activeBadge")
                        : t("admin.inactiveBadge")}
                    </span>
                  </div>
                  <div className="admin-form-actions">
                    <Button
                      variant="secondary"
                      onClick={() =>
                        setEditing({
                          id: item.id,
                          kind: "interests",
                          name: item.name,
                          groupId: item.groupId ?? "",
                        })
                      }
                    >
                      {t("admin.editInterest")}
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={action.busy}
                      onClick={() =>
                        void action.run(
                          `/admin/interests/${encodeURIComponent(item.id)}`,
                          "PATCH",
                          { isActive: !item.isActive },
                          r.retry,
                        )
                      }
                    >
                      {item.isActive
                        ? t("admin.deactivateInterest")
                        : t("admin.reactivateInterest")}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
      {editing && (
        <Modal
          title={
            editing.kind === "interests"
              ? t("admin.editInterest")
              : t("admin.editGroup")
          }
          onClose={() => setEditing(null)}
          className="admin-modal"
        >
          <form
            className="admin-form"
            onSubmit={(e) => {
              e.preventDefault();
              void action.run(
                `/admin/${editing.kind}/${encodeURIComponent(editing.id)}`,
                "PATCH",
                {
                  name: editing.name,
                  ...(editing.kind === "interests"
                    ? { groupId: editing.groupId || null }
                    : {}),
                },
                () => {
                  setEditing(null);
                  r.retry();
                },
              );
            }}
          >
            <Field
              label={t("admin.catalogNameLabel")}
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              required
              maxLength={100}
            />
            {editing.kind === "interests" && (
              <SelectField
                label={t("admin.moveGroupLabel")}
                value={editing.groupId}
                onChange={(e) =>
                  setEditing({ ...editing, groupId: e.target.value })
                }
              >
                <option value="">{t("admin.noGroupOption")}</option>
                {r.data?.groups
                  .filter((item) => item.isActive)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </SelectField>
            )}
            <Feedback {...action} />
            <div className="admin-form-actions">
              <Button type="submit" disabled={action.busy}>
                {t("admin.saveCatalog")}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
function SettingsForm({
  data,
  onSaved,
}: {
  data: z.infer<typeof settingsResponse>;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [rules, setRules] = useState(data.communityRules);
  const [aiConfig, setAiConfig] = useState({
    enabled: data.aiModerationConfig?.enabled ?? true,
    autoApproveEnabled: data.aiModerationConfig?.autoApproveEnabled ?? false,
    autoRejectEnabled: data.aiModerationConfig?.autoRejectEnabled ?? true,
    lowRiskThreshold: data.aiModerationConfig?.lowRiskThreshold ?? 0.2,
    highRiskThreshold: data.aiModerationConfig?.highRiskThreshold ?? 0.85,
    requireHumanFace: data.aiModerationConfig?.requireHumanFace ?? false,
  });
  const action = useAction();
  return (
    <form
      className="admin-form"
      onSubmit={(e) => {
        e.preventDefault();
        void action.run(
          "/admin/settings",
          "PUT",
          {
            version: data.version,
            communityRules: rules,
            aiModerationConfig: aiConfig,
          },
          onSaved,
        );
      }}
    >
      <div className="admin-setting-bar">
        <p className="admin-secondary admin-inline-note">
          <ShieldCheck size={16} aria-hidden="true" />
          <span>
            {t("admin.openSignupNotePrefix")} <strong>.edu.vn</strong>{" "}
            {t("admin.openSignupNoteSuffix")}
          </span>
        </p>
        <span className="admin-secondary">
          {t("admin.versionLabel", { version: data.version })}
        </span>
      </div>
      <label className="field">
        {t("admin.communityRulesLabel")}
        <textarea
          rows={6}
          value={rules}
          onChange={(e) => setRules(e.target.value)}
          required
          maxLength={10000}
        />
      </label>
      <fieldset className="admin-subsection">
        <legend>{t("admin.aiConfigLegend")}</legend>
        <div className="admin-form-grid">
          <label className="admin-checkbox">
            <input
              type="checkbox"
              checked={aiConfig.enabled}
              onChange={(e) =>
                setAiConfig({ ...aiConfig, enabled: e.target.checked })
              }
            />
            {t("admin.aiEnable")}
          </label>
          <label className="admin-checkbox">
            <input
              type="checkbox"
              checked={aiConfig.autoRejectEnabled}
              onChange={(e) =>
                setAiConfig({
                  ...aiConfig,
                  autoRejectEnabled: e.target.checked,
                })
              }
            />
            {t("admin.aiAutoReject")}
          </label>
          <label className="admin-checkbox">
            <input
              type="checkbox"
              checked={aiConfig.autoApproveEnabled}
              onChange={(e) =>
                setAiConfig({
                  ...aiConfig,
                  autoApproveEnabled: e.target.checked,
                })
              }
            />
            {t("admin.aiAutoApprove")}
          </label>
          <label className="admin-checkbox">
            <input
              type="checkbox"
              checked={aiConfig.requireHumanFace}
              onChange={(e) =>
                setAiConfig({
                  ...aiConfig,
                  requireHumanFace: e.target.checked,
                })
              }
            />
            {t("admin.aiRequireFace")}
          </label>
        </div>
        <div className="admin-form-grid">
          <Field
            label={t("admin.aiLowThreshold")}
            type="number"
            step="0.05"
            min="0"
            max="0.95"
            value={String(aiConfig.lowRiskThreshold)}
            onChange={(e) =>
              setAiConfig({
                ...aiConfig,
                lowRiskThreshold: Number(e.target.value) || 0,
              })
            }
          />
          <Field
            label={t("admin.aiHighThreshold")}
            type="number"
            step="0.05"
            min="0.05"
            max="1"
            value={String(aiConfig.highRiskThreshold)}
            onChange={(e) =>
              setAiConfig({
                ...aiConfig,
                highRiskThreshold: Number(e.target.value) || 0.85,
              })
            }
          />
        </div>
      </fieldset>
      <Feedback {...action} />
      <div className="admin-form-actions">
        <Button type="submit" disabled={action.busy}>
          {t("admin.saveSettings")}
        </Button>
      </div>
    </form>
  );
}
function Settings() {
  const { locale, t } = useI18n();
  const { request } = usePilot();
  const load = useCallback(
    async (signal: AbortSignal) => {
      const [settings, semesters] = await Promise.all([
        request("/admin/settings", settingsResponse, { signal }),
        request("/admin/semesters", semestersResponse, { signal }),
      ]);
      return { settings, semesters };
    },
    [request],
  );
  const r = useResource(load);
  const [name, setName] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [rangeError, setRangeError] = useState("");
  const action = useAction();
  return (
    <section className="admin-section">
      <header className="admin-section-header">
        <h2>{t("admin.settingsHeading")}</h2>
      </header>
      <LoadFeedback {...r} />
      <div className="admin-split">
        <section className="admin-subsection">
          <h3>{t("admin.communityRulesSection")}</h3>
          {r.data && (
            <SettingsForm
              key={r.data.settings.version}
              data={r.data.settings}
              onSaved={r.retry}
            />
          )}
        </section>
        <section className="admin-subsection">
          <h3>{t("admin.semestersHeading")}</h3>
          {r.data && !r.data.semesters.items.length && (
            <p className="admin-empty">{t("admin.noSemesters")}</p>
          )}
          {Boolean(r.data?.semesters.items.length) && (
            <div className="admin-list admin-list-bordered">
              {r.data?.semesters.items.map((item) => (
                <div className="admin-list-row" key={item.id}>
                  <strong>{item.name}</strong>
                  <span className="admin-secondary">
                    {formatDay(item.startsOn)} – {formatDay(item.endsOn)}
                  </span>
                </div>
              ))}
            </div>
          )}
          <form
            className="admin-form admin-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              const problem = dayRangeError(startsOn, endsOn, true, locale);
              setRangeError(problem);
              if (problem) return;
              void action.run(
                "/admin/semesters",
                "POST",
                { name, startsOn, endsOn },
                r.retry,
              );
            }}
          >
            <div className="admin-field-wide">
              <Field
                label={t("admin.semesterName")}
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <DateField
              label={t("admin.semesterStart")}
              value={startsOn}
              onChange={setStartsOn}
              required
            />
            <DateField
              label={t("admin.semesterEnd")}
              min={startsOn}
              value={endsOn}
              onChange={setEndsOn}
              required
            />
            <div className="admin-field-wide">
              <Feedback {...action} error={rangeError || action.error} />
            </div>
            <div className="admin-form-actions admin-field-wide">
              <Button type="submit" disabled={action.busy}>
                {t("admin.addSemester")}
              </Button>
            </div>
          </form>
        </section>
      </div>
    </section>
  );
}
const metricIcons: Record<string, LucideIcon> = {
  registered: UserPlus,
  verified: MailCheck,
  likes: Heart,
  firstMatches: HeartHandshake,
  reconnections: RefreshCw,
  conversations: MessageCircle,
  activeUsers: Activity,
  matchRate: Percent,
};
const reportIcons: Record<string, LucideIcon> = {
  registration: UserPlus,
  profiles: UserRound,
  connections: HeartHandshake,
  matchRates: Percent,
  conversations: MessageCircle,
  reportedAccounts: Flag,
  violations: ShieldAlert,
  interests: Sparkles,
  sanctions: Gavel,
  semesters: CalendarRange,
};
/** Reports grouped by topic so related tables sit side by side. */
const reportGroups: {
  titleKey:
    | "admin.groupUsersConnections"
    | "admin.groupMatchRates"
    | "admin.groupSafety";
  keys: string[];
}[] = [
  {
    titleKey: "admin.groupUsersConnections",
    keys: ["registration", "connections", "conversations", "profiles"],
  },
  {
    titleKey: "admin.groupMatchRates",
    keys: ["matchRates", "interests", "semesters"],
  },
  {
    titleKey: "admin.groupSafety",
    keys: ["violations", "reportedAccounts", "sanctions"],
  },
];
function groupReports(reports: Map<string, unknown>) {
  const known = new Set(reportGroups.flatMap((group) => group.keys));
  const others = [...reports.keys()].filter((key) => !known.has(key));
  return [
    ...reportGroups,
    { titleKey: "admin.groupOther" as const, keys: others },
  ].filter((group) => group.keys.some((key) => reports.has(key)));
}
function Analytics() {
  const { locale, t, formatNumber } = useI18n();
  const { request, download } = usePilot();
  const [draft, setDraft] = useState({
    from: "",
    to: "",
    faculty: "",
    cohort: "",
    accountStatus: "",
    semesterId: "",
  });
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [filterError, setFilterError] = useState("");
  const [busy, setBusy] = useState(false);
  const filterLabels = {
    from: t("admin.filterFrom"),
    to: t("admin.filterTo"),
    faculty: t("admin.filterFaculty"),
    cohort: t("admin.filterCohort"),
  };
  const load = useCallback(
    (signal: AbortSignal) =>
      request(
        `/admin/analytics${query ? `?${query}` : ""}`,
        analyticsResponse,
        { signal },
      ),
    [request, query],
  );
  const semestersLoad = useCallback(
    (signal: AbortSignal) =>
      request("/admin/semesters", semestersResponse, { signal }),
    [request],
  );
  const semesters = useResource(semestersLoad);
  const r = useResource(load);
  async function exportCsv() {
    setBusy(true);
    setError("");
    try {
      const blob = await download(
        `/admin/analytics/export${query ? `?${query}` : ""}`,
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "student-dating-analytics.csv";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(errorText(err, locale));
    } finally {
      setBusy(false);
    }
  }
  const reports = new Map(r.data?.reports.map((item) => [item.key, item]));
  return (
    <section className="admin-section">
      <header className="admin-section-header">
        <div className="admin-heading-group">
          <h2>{t("admin.analyticsTab")}</h2>
          {r.data && (
            <p className="admin-secondary">
              {t("admin.analyticsAsOf", { date: dateTimeLabel(r.data.asOf) })}
              {r.data.coverageStart &&
                t("admin.analyticsCoverageFrom", {
                  date: dateLabel(r.data.coverageStart),
                })}
            </p>
          )}
        </div>
        {r.data && (
          <Button
            variant="secondary"
            disabled={busy}
            aria-label={t("admin.downloadCsvAria")}
            onClick={() => void exportCsv()}
          >
            <Download size={16} aria-hidden="true" /> {t("admin.downloadCsv")}
          </Button>
        )}
      </header>
      <p className="admin-privacy-note">
        <Lock size={16} aria-hidden="true" />
        <span>{t("admin.privacyNoteAnalytics")}</span>
      </p>
      <form
        className="admin-form admin-analytics-filters"
        onSubmit={(e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          const problem = dayRangeError(draft.from, draft.to, false, locale);
          setFilterError(problem);
          if (problem) return;
          setQuery(
            new URLSearchParams(
              Object.entries(draft).filter(([, value]) => value),
            ).toString(),
          );
        }}
      >
        {(["from", "to"] as const).map((key) => (
          <DateField
            key={key}
            label={filterLabels[key]}
            min={key === "to" ? draft.from : undefined}
            value={draft[key]}
            onChange={(value) => setDraft({ ...draft, [key]: value })}
          />
        ))}
        {(["faculty", "cohort"] as const).map((key) => (
          <StudyField
            kind={key}
            key={key}
            label={filterLabels[key]}
            value={draft[key]}
            onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
          />
        ))}
        <SelectField
          label={t("admin.filterAccountStatus")}
          value={draft.accountStatus}
          onChange={(e) =>
            setDraft({ ...draft, accountStatus: e.target.value })
          }
        >
          <option value="">{t("admin.allStatuses")}</option>
          <option value="HOAT_DONG">{t("admin.statusActive")}</option>
          <option value="TAM_KHOA">{t("admin.statusSuspended")}</option>
          <option value="KHOA_VINH_VIEN">{t("admin.statusBanned")}</option>
          <option value="NGUNG_SU_DUNG">{t("admin.statusDeactivated")}</option>
        </SelectField>
        <SelectField
          label={t("admin.filterSemester")}
          value={draft.semesterId}
          onChange={(e) => setDraft({ ...draft, semesterId: e.target.value })}
        >
          <option value="">{t("admin.rangeAll")}</option>
          {semesters.data?.items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </SelectField>
        <div className="admin-filter-submit">
          <Button type="submit" aria-label={t("admin.applyFiltersAria")}>
            {t("admin.applyFilters")}
          </Button>
        </div>
      </form>
      <Feedback error={filterError} />
      <LoadFeedback {...r} />
      <Feedback error={error} />
      {r.data && (
        <>
          <dl className="admin-metrics">
            {Object.entries(r.data.summary).map(([key, value]) => {
              const Icon = metricIcons[key] ?? Activity;
              return (
                <div key={key} className="admin-metric" data-metric={key}>
                  <dt>
                    <span className="admin-metric-icon" aria-hidden="true">
                      <Icon size={18} />
                    </span>
                    {dataLabel(key, locale)}
                  </dt>
                  <dd>{displayValue(key, value, locale)}</dd>
                </div>
              );
            })}
          </dl>
          {groupReports(reports).map((group) => (
            <section key={group.titleKey} className="admin-report-group">
              <h3 className="admin-report-group-title">{t(group.titleKey)}</h3>
              <div className="admin-reports">
                {group.keys.map((key) => {
                  const report = reports.get(key);
                  if (!report) return null;
                  const Icon = reportIcons[key] ?? Activity;
                  const title =
                    locale === "en"
                      ? (reportTitlesEn[key] ?? report.title)
                      : report.title;
                  const columns = Array.from(
                    new Set(report.rows.flatMap((row) => Object.keys(row))),
                  );
                  return (
                    <section key={key} className="admin-report">
                      <header className="admin-report-header">
                        <span className="admin-metric-icon" aria-hidden="true">
                          <Icon size={18} />
                        </span>
                        <h4>{title}</h4>
                        <span className="admin-report-count">
                          {t("admin.rowCount", {
                            count: formatNumber(report.rows.length),
                          })}
                        </span>
                      </header>
                      {report.rows.length ? (
                        <Table
                          label={title}
                          headers={columns.map((col) => dataLabel(col, locale))}
                        >
                          {report.rows.map((row, i) => (
                            <tr key={i}>
                              {columns.map((col) => (
                                <td
                                  key={col}
                                  data-numeric={
                                    typeof row[col] === "number" || undefined
                                  }
                                >
                                  {displayValue(col, row[col], locale)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </Table>
                      ) : (
                        <p className="admin-empty">
                          {t("admin.emptyReportRange")}
                        </p>
                      )}
                    </section>
                  );
                })}
              </div>
            </section>
          ))}
        </>
      )}
    </section>
  );
}
export function Admin() {
  const { t } = useI18n();
  const [tab, setTab] = useState("accounts");
  const tabs = {
    accounts: t("admin.tabUsers"),
    requests: t("help.queue"),
    analytics: t("admin.analyticsTab"),
    catalog: t("admin.catalogTab"),
    settings: t("admin.settingsTab"),
  };
  return (
    <div className="admin-workspace">
      <header className="admin-page-header">
        <h1>{t("admin.title")}</h1>
      </header>
      <nav aria-label={t("admin.navAria")} className="admin-nav">
        {Object.entries(tabs).map(([key, label]) => (
          <Button
            key={key}
            variant="ghost"
            aria-current={tab === key ? "page" : undefined}
            onClick={() => setTab(key)}
          >
            {label}
          </Button>
        ))}
      </nav>
      <div className="admin-content">
        {tab === "accounts" ? (
          <Accounts />
        ) : tab === "requests" ? (
          <AccountRequestQueue />
        ) : tab === "catalog" ? (
          <Catalog />
        ) : tab === "settings" ? (
          <Settings />
        ) : (
          <Analytics />
        )}
      </div>
    </div>
  );
}
