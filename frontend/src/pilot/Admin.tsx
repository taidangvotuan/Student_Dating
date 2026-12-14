import { useCallback, useState, type FormEvent, type ReactNode } from "react";
import { z } from "zod";
import { Button, Field, Modal, SelectField } from "../components/ui";
import { acknowledgement, errorText, payload } from "./api";
import { LoadFeedback } from "./Feedback";
import { usePilot } from "./PilotProvider";
import { useResource } from "./useResource";
import { reasonLabel } from "./ReportDialog";
import "./admin.css";

const roleLabels: Record<string, string> = {
  USER: "Sinh viên",
  MODERATOR: "Kiểm duyệt viên",
  ADMIN: "Quản trị viên",
};
const statusLabels: Record<string, string> = {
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
const dataLabels: Record<string, string> = {
  fullName: "Họ và tên",
  birthDate: "Ngày sinh",
  faculty: "Khoa",
  className: "Lớp",
  cohort: "Khóa",
  day: "Ngày",
  registered: "Đăng ký",
  verified: "Đã xác minh",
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
  activeConversations: "Hội thoại hoạt động",
  messages: "Tin nhắn",
  messagingUsers: "Người nhắn tin",
  studentId: "Mã tài khoản",
  reports: "Báo cáo",
  pending: "Đang xử lý",
  category: "Loại vi phạm",
  resolved: "Đã xử lý",
  rejected: "Đã bác bỏ",
  interestId: "Mã sở thích",
  name: "Tên",
  students: "Sinh viên",
  action: "Biện pháp",
  decisions: "Lượt xử lý",
  semesterId: "Mã học kỳ",
};

function displayValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number")
    return `${value.toLocaleString("vi-VN")}${key === "rate" || key === "matchRate" ? "%" : ""}`;
  if (typeof value === "boolean") return value ? "Có" : "Không";
  if (typeof value === "string") {
    if (
      (key === "birthDate" || key === "day") &&
      /^\d{4}-\d{2}-\d{2}$/.test(value)
    ) {
      const [year, month, day] = value.split("-");
      return `${day}/${month}/${year}`;
    }
    if (key === "status") return statusLabels[value] ?? value;
    if (key === "category") return reasonLabel(value);
    if (key === "dimension")
      return (
        dataLabels[value] ??
        (value === "interestGroup" ? "Nhóm sở thích" : value)
      );
    if (key === "action")
      return (
        (
          {
            WARN: "Cảnh báo",
            SUSPEND: "Tạm khóa",
            BAN: "Cấm tài khoản",
          } as Record<string, string>
        )[value] ?? value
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
        fullName: z.string(),
        email: z.string(),
        role: z.string(),
        accountStatus: z.string(),
        deactivatedAt: z.string().nullish(),
        moderationHidden: z.boolean().default(false),
      }),
    ),
    total: z.number(),
  }),
);
const rosterResponse = payload(
  z.object({
    items: z.array(
      z.object({
        studentNumber: z.string(),
        email: z.string(),
        fullName: z.string(),
        birthDate: z.string(),
        faculty: z.string().nullish(),
        className: z.string().nullish(),
        cohort: z.string().nullish(),
        active: z.boolean(),
      }),
    ),
    total: z.number(),
  }),
);
const importResponse = payload(
  z.object({
    valid: z.boolean(),
    rows: z.number(),
    errors: z.array(z.object({ row: z.number(), message: z.string() })),
    imported: z.number(),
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
    signupsOpen: z.boolean(),
    emailDomains: z.array(z.string()),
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
const identitiesResponse = payload(
  z.object({
    items: z.array(
      z.object({
        id: z.string(),
        studentId: z.string(),
        changes: z.record(z.string(), z.unknown()),
        reason: z.string(),
        status: z.string(),
        createdAt: z.string(),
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
  emptyMessage = "Chưa có dữ liệu.",
}: {
  headers: string[];
  children: ReactNode;
  label: string;
  empty?: boolean;
  emptyMessage?: string;
}) {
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
                {emptyMessage}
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
function useAction() {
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
        setNotice("Đã lưu thay đổi.");
        done();
      } catch (err) {
        setError(errorText(err));
      } finally {
        setBusy(false);
      }
    },
  };
}
function Accounts() {
  const { request } = usePilot();
  const [offset, setOffset] = useState(0);
  const [id, setId] = useState("");
  const [role, setRole] = useState("USER");
  const [reason, setReason] = useState("");
  const action = useAction();
  const load = useCallback(
    (signal: AbortSignal) =>
      request(`/admin/accounts?limit=50&offset=${offset}`, accountsResponse, {
        signal,
      }),
    [request, offset],
  );
  const r = useResource(load);
  return (
    <section className="admin-section">
      <header className="admin-section-header">
        <h2>Tài khoản và phân quyền</h2>
        {r.data && (
          <p className="admin-secondary">
            {r.data.total.toLocaleString("vi-VN")} tài khoản
          </p>
        )}
      </header>
      <LoadFeedback {...r} />
      <Feedback {...action} />
      {r.data && (
        <>
          <Table
            label="Tài khoản"
            headers={["Sinh viên", "Email", "Quyền", "Trạng thái", "Thao tác"]}
            empty={!r.data.items.length}
            emptyMessage="Chưa có tài khoản trong danh sách."
          >
            {r.data.items.map((item) => (
              <tr key={item.id}>
                <td className="admin-account-name">{item.fullName}</td>
                <td>{item.email}</td>
                <td>{roleLabels[item.role] ?? item.role}</td>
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
                      ? "Ngừng sử dụng"
                      : (statusLabels[item.accountStatus] ??
                        item.accountStatus)}
                  </span>
                  {item.moderationHidden && (
                    <small className="admin-secondary">
                      Hồ sơ bị ẩn do kiểm duyệt
                    </small>
                  )}
                </td>
                <td>
                  <Button
                    variant="secondary"
                    aria-label={`Chỉnh sửa tài khoản ${item.email}`}
                    onClick={() => {
                      setId(item.id);
                      setRole(item.role);
                      setReason("");
                    }}
                  >
                    Chỉnh sửa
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
              Trang trước
            </Button>
            <span>
              {r.data.total > 0
                ? `${offset + 1}–${Math.min(offset + r.data.items.length, r.data.total)} / ${r.data.total}`
                : "0 tài khoản"}
            </span>
            <Button
              variant="ghost"
              disabled={offset + 50 >= r.data.total}
              onClick={() => setOffset(offset + 50)}
            >
              Trang sau
            </Button>
          </div>
        </>
      )}
      {id && (
        <Modal
          title="Chỉnh sửa tài khoản"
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
              {r.data?.items.find((item) => item.id === id)?.email ?? id}
            </p>
            <SelectField
              label="Quyền mới"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              <option value="USER">Sinh viên</option>
              <option value="MODERATOR">Kiểm duyệt viên</option>
              <option value="ADMIN">Quản trị viên</option>
            </SelectField>
            <Field
              label="Lý do thay đổi tài khoản"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              maxLength={1000}
            />
            <Feedback {...action} />
            <div className="admin-form-actions">
              <Button type="submit" disabled={action.busy}>
                Lưu quyền
              </Button>
              {r.data?.items.find((item) => item.id === id)
                ?.moderationHidden && (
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
                  Hiện lại hồ sơ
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
                Khôi phục tài khoản
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
function Roster() {
  const { request } = usePilot();
  const [offset, setOffset] = useState(0);
  const load = useCallback(
    (signal: AbortSignal) =>
      request(`/admin/roster?limit=50&offset=${offset}`, rosterResponse, {
        signal,
      }),
    [request, offset],
  );
  const r = useResource(load);
  const [csv, setCsv] = useState("");
  const [validated, setValidated] = useState("");
  const [result, setResult] = useState<z.infer<typeof importResponse>>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(dryRun: boolean) {
    setError("");
    setBusy(true);
    try {
      const result = await request("/admin/roster/import", importResponse, {
        method: "POST",
        body: { csv, dryRun },
      });
      setResult(result);
      setValidated(result.valid && dryRun ? csv : "");
      if (!dryRun) r.retry();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="admin-section">
      <header className="admin-section-header">
        <h2>Danh sách sinh viên UIT</h2>
        {r.data && (
          <p className="admin-secondary">
            {r.data.total.toLocaleString("vi-VN")} sinh viên
          </p>
        )}
      </header>
      <div className="admin-split admin-roster-layout">
        <section className="admin-subsection">
          <div className="admin-section-header">
            <h3>Nhập danh sách CSV</h3>
            <details className="admin-csv-help">
              <summary>Định dạng CSV</summary>
              <code>
                studentNumber,email,fullName,birthDate,faculty,className,cohort
              </code>
              <p>Ngày sinh YYYY-MM-DD · tối đa 2 MB.</p>
            </details>
          </div>
          <Field
            label="Tệp CSV sinh viên"
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file?.size && file.size > 2_000_000) {
                setError("Tệp CSV tối đa 2 MB.");
                return;
              }
              if (file)
                void file.text().then(
                  (text) => {
                    setCsv(text);
                    setValidated("");
                    setResult(undefined);
                  },
                  () => setError("Không đọc được tệp CSV."),
                );
            }}
          />
          <label className="field admin-csv">
            Nội dung CSV
            <textarea
              rows={6}
              value={csv}
              onChange={(e) => {
                setCsv(e.target.value);
                setValidated("");
                setResult(undefined);
              }}
            />
          </label>
          <Feedback error={error} />
          <div className="admin-form-actions">
            <Button
              disabled={busy || !csv.trim()}
              onClick={() => void submit(true)}
            >
              Kiểm tra trước khi nhập
            </Button>
            <Button
              variant="secondary"
              disabled={busy || validated !== csv || !csv}
              onClick={() => void submit(false)}
            >
              Nhập danh sách đã kiểm tra
            </Button>
          </div>
          {result && (
            <div
              role="status"
              className="admin-feedback"
              data-tone={result.valid ? "success" : "danger"}
            >
              <p>
                {result.valid ? "Dữ liệu hợp lệ" : "Có lỗi dữ liệu"} ·{" "}
                {result.rows} dòng · Đã nhập {result.imported}
              </p>
              <ul>
                {result.errors.map((item, i) => (
                  <li key={i}>
                    Dòng {item.row}: {item.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
        <section className="admin-subsection">
          <h3>Sinh viên đã nhập</h3>
          <LoadFeedback {...r} />
          {r.data && (
            <>
              <Table
                label="Danh sách sinh viên"
                empty={!r.data.items.length}
                emptyMessage="Chưa có sinh viên. Nhập danh sách CSV để bắt đầu."
                headers={[
                  "MSSV",
                  "Họ tên",
                  "Email",
                  "Khoa / lớp / khóa",
                  "Hoạt động",
                ]}
              >
                {r.data.items.map((item) => (
                  <tr key={item.studentNumber}>
                    <td>{item.studentNumber}</td>
                    <td className="admin-account-name">{item.fullName}</td>
                    <td>{item.email}</td>
                    <td>
                      {[item.faculty, item.className, item.cohort]
                        .filter(Boolean)
                        .join(" / ") || "—"}
                    </td>
                    <td>
                      <span
                        className="admin-status"
                        data-tone={item.active ? "success" : "neutral"}
                      >
                        {item.active ? "Có" : "Không"}
                      </span>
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
                  Trang sinh viên trước
                </Button>
                <span>
                  {r.data.total > 0
                    ? `${offset + 1}–${Math.min(offset + r.data.items.length, r.data.total)} / ${r.data.total}`
                    : "0 sinh viên"}
                </span>
                <Button
                  variant="ghost"
                  disabled={offset + 50 >= r.data.total}
                  onClick={() => setOffset(offset + 50)}
                >
                  Trang sinh viên sau
                </Button>
              </div>
            </>
          )}
        </section>
      </div>
    </section>
  );
}
function Catalog() {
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
        <h2>Nhóm và sở thích</h2>
        {r.data && (
          <p className="admin-secondary">
            {r.data.groups.length} nhóm · {r.data.items.length} sở thích
          </p>
        )}
      </header>
      <Feedback {...action} />
      <LoadFeedback {...r} />
      <div className="admin-split">
        <section className="admin-subsection">
          <h3>Nhóm sở thích</h3>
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
              label="Tên nhóm mới"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              required
              maxLength={100}
            />
            <Button type="submit" disabled={action.busy}>
              Thêm nhóm
            </Button>
          </form>
          {r.data && !r.data.groups.length && (
            <p className="admin-empty">Chưa có nhóm sở thích.</p>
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
                      {item.isActive ? "Đang dùng" : "Ngừng dùng"}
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
                      Sửa nhóm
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
                      {item.isActive ? "Ngừng dùng nhóm" : "Mở lại nhóm"}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="admin-subsection">
          <h3>Sở thích</h3>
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
              label="Tên sở thích mới"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={100}
            />
            <SelectField
              label="Nhóm sở thích"
              value={group}
              onChange={(e) => setGroup(e.target.value)}
            >
              <option value="">Không nhóm</option>
              {r.data?.groups
                .filter((item) => item.isActive)
                .map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                  </option>
                ))}
            </SelectField>
            <Button type="submit" disabled={action.busy}>
              Thêm sở thích
            </Button>
          </form>
          {r.data && !r.data.items.length && (
            <p className="admin-empty">Chưa có sở thích.</p>
          )}
          {Boolean(r.data?.items.length) && (
            <div className="admin-list admin-list-bordered">
              {r.data?.items.map((item) => (
                <div className="admin-list-row" key={item.id}>
                  <div className="admin-list-body">
                    <strong>{item.name}</strong>
                    <span className="admin-secondary">
                      {r.data?.groups.find((entry) => entry.id === item.groupId)
                        ?.name ?? "Không nhóm"}
                    </span>
                    <span
                      className="admin-status"
                      data-tone={item.isActive ? "success" : "neutral"}
                    >
                      {item.isActive ? "Đang dùng" : "Ngừng dùng"}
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
                      Sửa sở thích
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
                        ? "Ngừng dùng sở thích"
                        : "Mở lại sở thích"}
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
          title={editing.kind === "interests" ? "Sửa sở thích" : "Sửa nhóm"}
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
              label="Tên danh mục"
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              required
              maxLength={100}
            />
            {editing.kind === "interests" && (
              <SelectField
                label="Chuyển nhóm"
                value={editing.groupId}
                onChange={(e) =>
                  setEditing({ ...editing, groupId: e.target.value })
                }
              >
                <option value="">Không nhóm</option>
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
                Lưu danh mục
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
  const [open, setOpen] = useState(data.signupsOpen);
  const [domains, setDomains] = useState(data.emailDomains.join(", "));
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
            signupsOpen: open,
            emailDomains: domains
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
            communityRules: rules,
            aiModerationConfig: aiConfig,
          },
          onSaved,
        );
      }}
    >
      <div className="admin-setting-bar">
        <label className="admin-checkbox">
          <input
            type="checkbox"
            checked={open}
            onChange={(e) => setOpen(e.target.checked)}
          />
          Mở đăng ký
        </label>
        <span className="admin-secondary">Phiên bản {data.version}</span>
      </div>
      <Field
        label="Tên miền email cho phép"
        value={domains}
        onChange={(e) => setDomains(e.target.value)}
        required
        hint="Phân cách bằng dấu phẩy."
      />
      <label className="field">
        Quy tắc cộng đồng
        <textarea
          rows={6}
          value={rules}
          onChange={(e) => setRules(e.target.value)}
          required
          maxLength={10000}
        />
      </label>
      <fieldset className="admin-subsection">
        <legend>Kiểm duyệt AI tự động (Gemini 3.5 Flash-Lite)</legend>
        <div className="admin-form-grid">
          <label className="admin-checkbox">
            <input
              type="checkbox"
              checked={aiConfig.enabled}
              onChange={(e) =>
                setAiConfig({ ...aiConfig, enabled: e.target.checked })
              }
            />
            Bật tiền kiểm AI cho ảnh &amp; hồ sơ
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
            Tự động từ chối vi phạm rõ ràng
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
            Tự động duyệt hồ sơ an toàn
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
            Bắt buộc ảnh có khuôn mặt người thật
          </label>
        </div>
        <div className="admin-form-grid">
          <Field
            label="Ngưỡng an toàn (0 - 1)"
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
            label="Ngưỡng tự động từ chối (0 - 1)"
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
          Lưu cấu hình
        </Button>
      </div>
    </form>
  );
}
function Settings() {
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
  const action = useAction();
  return (
    <section className="admin-section">
      <header className="admin-section-header">
        <h2>Cấu hình và học kỳ</h2>
      </header>
      <LoadFeedback {...r} />
      <div className="admin-split">
        <section className="admin-subsection">
          <h3>Đăng ký và quy tắc cộng đồng</h3>
          {r.data && (
            <SettingsForm
              key={r.data.settings.version}
              data={r.data.settings}
              onSaved={r.retry}
            />
          )}
        </section>
        <section className="admin-subsection">
          <h3>Học kỳ</h3>
          {r.data && !r.data.semesters.items.length && (
            <p className="admin-empty">Chưa có học kỳ.</p>
          )}
          {Boolean(r.data?.semesters.items.length) && (
            <div className="admin-list admin-list-bordered">
              {r.data?.semesters.items.map((item) => (
                <div className="admin-list-row" key={item.id}>
                  <strong>{item.name}</strong>
                  <span className="admin-secondary">
                    {item.startsOn.slice(0, 10)} – {item.endsOn.slice(0, 10)}
                  </span>
                </div>
              ))}
            </div>
          )}
          <form
            className="admin-form admin-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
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
                label="Tên học kỳ"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <Field
              label="Ngày bắt đầu học kỳ"
              type="date"
              value={startsOn}
              onChange={(e) => setStartsOn(e.target.value)}
              required
            />
            <Field
              label="Ngày kết thúc học kỳ"
              type="date"
              min={startsOn}
              value={endsOn}
              onChange={(e) => setEndsOn(e.target.value)}
              required
            />
            <div className="admin-field-wide">
              <Feedback {...action} />
            </div>
            <div className="admin-form-actions admin-field-wide">
              <Button type="submit" disabled={action.busy}>
                Thêm học kỳ
              </Button>
            </div>
          </form>
        </section>
      </div>
    </section>
  );
}
function Identities() {
  const { request } = usePilot();
  const [offset, setOffset] = useState(0);
  const load = useCallback(
    (signal: AbortSignal) =>
      request(
        `/admin/identity-requests?limit=50&offset=${offset}`,
        identitiesResponse,
        { signal },
      ),
    [request, offset],
  );
  const r = useResource(load);
  const action = useAction();
  const [reasons, setReasons] = useState<Record<string, string>>({});
  return (
    <section className="admin-section">
      <header className="admin-section-header">
        <h2>Yêu cầu sửa thông tin sinh viên</h2>
      </header>
      <LoadFeedback {...r} />
      <Feedback {...action} />
      {r.data && !r.data.items.length && (
        <p className="admin-empty">Chưa có yêu cầu sửa thông tin sinh viên.</p>
      )}
      {Boolean(r.data?.items.length) && (
        <div className="admin-list admin-list-bordered">
          {r.data?.items.map((item) => (
            <article className="admin-identity-request" key={item.id}>
              <header className="admin-request-heading">
                <div className="admin-request-meta">
                  <code className="admin-id">{item.studentId}</code>
                  <span className="admin-secondary">
                    ·{" "}
                    <time dateTime={item.createdAt}>
                      {new Date(item.createdAt).toLocaleString("vi-VN")}
                    </time>
                  </span>
                </div>
                <span
                  className="admin-status"
                  data-tone={
                    item.status === "PENDING"
                      ? "warning"
                      : item.status === "APPROVED"
                        ? "success"
                        : "neutral"
                  }
                >
                  {statusLabels[item.status] ?? item.status}
                </span>
              </header>
              <dl className="admin-definition-list">
                {Object.entries(item.changes).map(([key, value]) => (
                  <div key={key}>
                    <dt>{dataLabels[key] ?? key}</dt>
                    <dd>{displayValue(key, value)}</dd>
                  </div>
                ))}
                <div>
                  <dt>Lý do yêu cầu</dt>
                  <dd>{item.reason}</dd>
                </div>
              </dl>
              {item.status === "PENDING" && (
                <div className="admin-inline-review">
                  <Field
                    label="Lý do xử lý"
                    aria-label={`Lý do xử lý ${item.id}`}
                    value={reasons[item.id] ?? ""}
                    onChange={(e) =>
                      setReasons({ ...reasons, [item.id]: e.target.value })
                    }
                    required
                  />
                  <div className="admin-form-actions">
                    {["APPROVED", "REJECTED"].map((decision) => (
                      <Button
                        key={decision}
                        variant={
                          decision === "APPROVED" ? "primary" : "secondary"
                        }
                        disabled={action.busy || !reasons[item.id]?.trim()}
                        onClick={() =>
                          void action.run(
                            `/admin/identity-requests/${encodeURIComponent(item.id)}/review`,
                            "POST",
                            { decision, reason: reasons[item.id] },
                            r.retry,
                          )
                        }
                      >
                        {decision === "APPROVED" ? "Duyệt sửa" : "Từ chối"}
                      </Button>
                    ))}
                  </div>
                </div>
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
            Yêu cầu trước
          </Button>
          <span>Trang {offset / 50 + 1}</span>
          <Button
            variant="ghost"
            disabled={!r.data || r.data.items.length < 50}
            onClick={() => setOffset(offset + 50)}
          >
            Yêu cầu tiếp theo
          </Button>
        </div>
      )}
    </section>
  );
}
const filterLabels = {
  from: "Từ ngày",
  to: "Đến ngày",
  faculty: "Khoa",
  className: "Lớp",
  cohort: "Khóa",
  accountStatus: "Trạng thái tài khoản",
  semesterId: "Học kỳ",
};
function Analytics() {
  const { request, download } = usePilot();
  const [draft, setDraft] = useState({
    from: "",
    to: "",
    faculty: "",
    className: "",
    cohort: "",
    accountStatus: "",
    semesterId: "",
  });
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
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
      link.download = "uit-analytics.csv";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="admin-section">
      <header className="admin-section-header">
        <div className="admin-heading-group">
          <h2>Thống kê</h2>
          {r.data && (
            <p className="admin-secondary">
              Tính đến {new Date(r.data.asOf).toLocaleString("vi-VN")}
              {r.data.coverageStart &&
                ` · từ ${new Date(r.data.coverageStart).toLocaleDateString("vi-VN")}`}
            </p>
          )}
        </div>
        {r.data && (
          <Button
            variant="secondary"
            disabled={busy}
            aria-label="Tải CSV theo bộ lọc đang áp dụng"
            onClick={() => void exportCsv()}
          >
            Tải CSV
          </Button>
        )}
      </header>
      <form
        className="admin-form admin-form-grid admin-analytics-filters"
        onSubmit={(e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          setQuery(
            new URLSearchParams(
              Object.entries(draft).filter(([, value]) => value),
            ).toString(),
          );
        }}
      >
        {(["from", "to", "faculty", "className", "cohort"] as const).map(
          (key) => (
            <Field
              key={key}
              label={filterLabels[key]}
              type={key === "from" || key === "to" ? "date" : "text"}
              min={key === "to" ? draft.from : undefined}
              value={draft[key]}
              onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
            />
          ),
        )}
        <SelectField
          label="Trạng thái tài khoản"
          value={draft.accountStatus}
          onChange={(e) =>
            setDraft({ ...draft, accountStatus: e.target.value })
          }
        >
          <option value="">Tất cả</option>
          <option value="HOAT_DONG">Hoạt động</option>
          <option value="TAM_KHOA">Tạm khóa</option>
          <option value="KHOA_VINH_VIEN">Bị cấm</option>
          <option value="NGUNG_SU_DUNG">Ngừng sử dụng</option>
        </SelectField>
        <SelectField
          label="Học kỳ"
          value={draft.semesterId}
          onChange={(e) => setDraft({ ...draft, semesterId: e.target.value })}
        >
          <option value="">Tất cả</option>
          {semesters.data?.items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </SelectField>
        <div className="admin-filter-submit">
          <Button type="submit" aria-label="Áp dụng bộ lọc thống kê">
            Áp dụng bộ lọc
          </Button>
        </div>
      </form>
      <LoadFeedback {...r} />
      <Feedback error={error} />
      {r.data && (
        <>
          <dl className="admin-metrics">
            {Object.entries(r.data.summary).map(([key, value]) => (
              <div key={key} className="admin-metric">
                <dt>{dataLabels[key] ?? key}</dt>
                <dd>{displayValue(key, value)}</dd>
              </div>
            ))}
          </dl>
          <div className="admin-reports">
            {r.data.reports.map((report) => {
              const columns = Array.from(
                new Set(report.rows.flatMap((row) => Object.keys(row))),
              );
              return (
                <section key={report.key} className="admin-report">
                  <h3>{report.title}</h3>
                  {report.rows.length ? (
                    <Table
                      label={report.title}
                      headers={columns.map((key) => dataLabels[key] ?? key)}
                    >
                      {report.rows.map((row, i) => (
                        <tr key={i}>
                          {columns.map((key) => (
                            <td key={key}>{displayValue(key, row[key])}</td>
                          ))}
                        </tr>
                      ))}
                    </Table>
                  ) : (
                    <p className="admin-empty">
                      Không có dữ liệu trong phạm vi đã chọn.
                    </p>
                  )}
                </section>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
export function Admin() {
  const [tab, setTab] = useState("accounts");
  const tabs = {
    accounts: "Tài khoản",
    roster: "Sinh viên",
    catalog: "Sở thích",
    settings: "Cấu hình",
    identities: "Sửa định danh",
    analytics: "Thống kê",
  };
  return (
    <div className="admin-workspace">
      <header className="admin-page-header">
        <h1>Quản trị</h1>
      </header>
      <nav aria-label="Chức năng quản trị" className="admin-nav">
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
        ) : tab === "roster" ? (
          <Roster />
        ) : tab === "catalog" ? (
          <Catalog />
        ) : tab === "settings" ? (
          <Settings />
        ) : tab === "identities" ? (
          <Identities />
        ) : (
          <Analytics />
        )}
      </div>
    </div>
  );
}
