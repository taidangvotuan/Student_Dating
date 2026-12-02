import { useMemo, useState } from "react";
import {
  Lock,
  ShieldCheck,
  Unlock,
  UserCog,
  UserPlus,
} from "lucide-react";
import {
  Button,
  Field,
  Modal,
  Pagination,
  SelectField,
  StatusBadge,
} from "../../components/ui";
import type {
  AdminAuditCategory,
  AdminUser,
  AdminUserRole,
  AdminUserStatus,
} from "../../mocks/adminData";
import { useAdmin } from "./AdminContext";
import {
  AUDIT_CATEGORY_LABELS,
  ROLE_LABELS,
  USER_STATUS_LABELS,
  filterAdminUsers,
  isValidBusinessEmail,
  paginateItems,
} from "./adminLogic";
import "./AdminUsersPage.css";

type UsersTab = "accounts" | "audit";
const USERS_PAGE_SIZE = 6;
const AUDIT_PAGE_SIZE = 8;

export default function AdminUsersPage() {
  const {
    users,
    auditLogs,
    createBusinessUser,
    changeUserRole,
    updateUserStatus,
  } = useAdmin();

  const [activeTab, setActiveTab] = useState<UsersTab>("accounts");
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | AdminUserRole>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | AdminUserStatus>(
    "all",
  );
  const [page, setPage] = useState(1);

  const [auditQuery, setAuditQuery] = useState("");
  const [auditCategory, setAuditCategory] = useState<
    "all" | AdminAuditCategory
  >("all");
  const [auditPage, setAuditPage] = useState(1);

  // Create account modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<"moderator" | "admin">("moderator");
  const [newDept, setNewDept] = useState("");
  const [createError, setCreateError] = useState("");

  // Role modal
  const [roleTarget, setRoleTarget] = useState<AdminUser | null>(null);
  const [draftRole, setDraftRole] = useState<AdminUserRole>("moderator");

  // Lock/Unlock modal
  const [statusTarget, setStatusTarget] = useState<AdminUser | null>(null);
  const [draftStatus, setDraftStatus] =
    useState<AdminUserStatus>("temp_locked");
  const [statusReason, setStatusReason] = useState("");
  const [statusError, setStatusError] = useState("");

  const filteredUsers = useMemo(
    () => filterAdminUsers(users, searchQuery, roleFilter, statusFilter),
    [users, searchQuery, roleFilter, statusFilter],
  );

  const paginatedUsers = useMemo(
    () => paginateItems(filteredUsers, page, USERS_PAGE_SIZE),
    [filteredUsers, page],
  );

  const filteredAuditLogs = useMemo(() => {
    const q = auditQuery.trim().toLowerCase();
    return auditLogs.filter((entry) => {
      if (auditCategory !== "all" && entry.category !== auditCategory) {
        return false;
      }
      if (!q) return true;
      return `${entry.actor} ${entry.target} ${entry.summary}`
        .toLowerCase()
        .includes(q);
    });
  }, [auditLogs, auditCategory, auditQuery]);

  const paginatedAuditLogs = useMemo(
    () => paginateItems(filteredAuditLogs, auditPage, AUDIT_PAGE_SIZE),
    [filteredAuditLogs, auditPage],
  );

  const recentRoleAuditPreview = useMemo(
    () => auditLogs.filter((item) => item.category === "role" || item.category === "status").slice(0, 3),
    [auditLogs],
  );

  const openCreateModal = () => {
    setNewName("");
    setNewEmail("");
    setNewRole("moderator");
    setNewDept("");
    setCreateError("");
    setCreateOpen(true);
  };

  const handleCreateSubmit = () => {
    if (newName.trim().length < 2) {
      setCreateError("Vui lòng nhập họ và tên tối thiểu 2 ký tự.");
      return;
    }
    if (!isValidBusinessEmail(newEmail)) {
      setCreateError("Vui lòng nhập địa chỉ email nghiệp vụ hợp lệ.");
      return;
    }
    if (
      users.some(
        (u) => u.email.toLowerCase() === newEmail.trim().toLowerCase(),
      )
    ) {
      setCreateError("Email này đã tồn tại trong danh sách tài khoản.");
      return;
    }
    createBusinessUser({
      fullName: newName,
      email: newEmail,
      role: newRole,
      department: newDept,
    });
    setPage(1);
    setCreateOpen(false);
  };

  const openRoleModal = (user: AdminUser) => {
    setRoleTarget(user);
    setDraftRole(user.role);
  };

  const handleRoleSave = () => {
    if (!roleTarget) return;
    changeUserRole(roleTarget.id, draftRole);
    setRoleTarget(null);
  };

  const openStatusModal = (user: AdminUser) => {
    const isLocked =
      user.status === "temp_locked" || user.status === "perm_locked";
    setStatusTarget(user);
    setDraftStatus(isLocked ? "active" : "temp_locked");
    setStatusReason("");
    setStatusError("");
  };

  const handleStatusSave = () => {
    if (!statusTarget) return;
    if (!statusReason.trim()) {
      setStatusError("Vui lòng nhập lý do thao tác để lưu vào nhật ký kiểm toán.");
      return;
    }
    updateUserStatus(statusTarget.id, draftStatus, statusReason);
    setStatusTarget(null);
  };

  return (
    <div className="admin-users-page">
      <div className="admin-page-header">
        <div>
          <h1>Quản lý người dùng &amp; Phân quyền</h1>
          <p className="admin-page-subtitle">
            Quản trị tài khoản sinh viên, kiểm duyệt viên, quản trị viên và
            theo dõi nhật ký kiểm toán.
          </p>
        </div>
        <Button
          variant="adminPrimary"
          size="md"
          leftIcon={<UserPlus size={16} />}
          onClick={openCreateModal}
        >
          + Tạo tài khoản nghiệp vụ
        </Button>
      </div>

      {/* Tabs */}
      <div className="admin-tabs" role="tablist" aria-label="Phân mục quản lý tài khoản">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "accounts"}
          className={`admin-tab ${activeTab === "accounts" ? "active" : ""}`.trim()}
          onClick={() => setActiveTab("accounts")}
        >
          <span>Danh sách tài khoản</span>
          <span className="admin-tab-count">{users.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "audit"}
          className={`admin-tab ${activeTab === "audit" ? "active" : ""}`.trim()}
          onClick={() => setActiveTab("audit")}
        >
          <span>Lịch sử kiểm toán (Audit Log)</span>
          <span className="admin-tab-count">{auditLogs.length}</span>
        </button>
      </div>

      {activeTab === "accounts" ? (
        <>
          <section
            className="admin-users-filters"
            aria-label="Tìm kiếm và lọc tài khoản"
          >
            <Field
              label="Tìm kiếm tài khoản"
              placeholder="Tìm theo tên, email, MSSV..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
            />

            <SelectField
              label="Vai trò"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value as "all" | AdminUserRole);
                setPage(1);
              }}
            >
              <option value="all">Tất cả vai trò</option>
              <option value="student">Sinh viên</option>
              <option value="moderator">Kiểm duyệt viên</option>
              <option value="admin">Quản trị viên</option>
            </SelectField>

            <SelectField
              label="Trạng thái"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as "all" | AdminUserStatus);
                setPage(1);
              }}
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="active">Hoạt động</option>
              <option value="warned">Cảnh cáo</option>
              <option value="temp_locked">Tạm khóa</option>
              <option value="perm_locked">Khóa vĩnh viễn</option>
              <option value="hidden">Tạm ẩn</option>
            </SelectField>
          </section>

          <article className="admin-table-card">
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Tài khoản</th>
                    <th>Vai trò</th>
                    <th>Xác thực SV</th>
                    <th>Trạng thái</th>
                    <th>Đăng nhập gần nhất</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedUsers.items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="admin-empty-cell">
                        Không tìm thấy tài khoản phù hợp với điều kiện lọc.
                      </td>
                    </tr>
                  ) : (
                    paginatedUsers.items.map((user) => {
                      const statusMeta = USER_STATUS_LABELS[user.status];
                      const isLocked =
                        user.status === "temp_locked" ||
                        user.status === "perm_locked";
                      return (
                        <tr key={user.id}>
                          <td>
                            <div className="admin-user-cell">
                              <strong>{user.fullName}</strong>
                              <span>{user.email}</span>
                            </div>
                          </td>
                          <td>
                            <span
                              className={`admin-role-pill role-${user.role}`.trim()}
                            >
                              {ROLE_LABELS[user.role]}
                            </span>
                          </td>
                          <td>
                            {user.verified === true
                              ? "Đã xác thực"
                              : user.verified === false
                                ? "Chờ xác thực"
                                : "—"}
                          </td>
                          <td>
                            <StatusBadge
                              status={statusMeta.badge}
                              label={statusMeta.label}
                            />
                          </td>
                          <td>
                            <div className="admin-login-cell">
                              <span>{user.lastLoginDate}</span>
                              <small>{user.lastLoginTime}</small>
                            </div>
                          </td>
                          <td>
                            <div className="admin-row-actions">
                              <Button
                                variant="secondary"
                                size="sm"
                                leftIcon={<UserCog size={14} />}
                                onClick={() => openRoleModal(user)}
                              >
                                Phân quyền
                              </Button>
                              <Button
                                variant={isLocked ? "adminPrimary" : "ghost"}
                                size="sm"
                                leftIcon={
                                  isLocked ? (
                                    <Unlock size={14} />
                                  ) : (
                                    <Lock size={14} />
                                  )
                                }
                                onClick={() => openStatusModal(user)}
                              >
                                {isLocked ? "Mở khóa" : "Khóa"}
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              currentPage={paginatedUsers.page}
              totalPages={paginatedUsers.totalPages}
              totalItems={paginatedUsers.totalItems}
              pageSize={USERS_PAGE_SIZE}
              itemLabel="tài khoản"
              onPageChange={setPage}
            />
          </article>

          <p className="admin-footer-note">
            Mọi thay đổi quyền và trạng thái đều được ghi lại trong lịch sử
            kiểm toán.
          </p>
        </>
      ) : (
        <>
          <section
            className="admin-audit-filters"
            aria-label="Lọc lịch sử kiểm toán"
          >
            <Field
              label="Tìm trong nhật ký"
              placeholder="Tìm theo người thực hiện, đối tượng hoặc nội dung..."
              value={auditQuery}
              onChange={(e) => {
                setAuditQuery(e.target.value);
                setAuditPage(1);
              }}
            />

            <SelectField
              label="Phân loại"
              value={auditCategory}
              onChange={(e) => {
                setAuditCategory(
                  e.target.value as "all" | AdminAuditCategory,
                );
                setAuditPage(1);
              }}
            >
              <option value="all">Tất cả phân loại</option>
              <option value="role">Phân quyền</option>
              <option value="status">Trạng thái tài khoản</option>
              <option value="account">Tạo tài khoản</option>
              <option value="config">Cấu hình hệ thống</option>
              <option value="report">Xuất báo cáo</option>
            </SelectField>
          </section>

          <article className="admin-table-card">
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Mã bản ghi</th>
                    <th>Người thực hiện</th>
                    <th>Thời điểm</th>
                    <th>Phân loại</th>
                    <th>Đối tượng</th>
                    <th>Chi tiết thay đổi</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedAuditLogs.items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="admin-empty-cell">
                        Chưa có bản ghi kiểm toán khớp với từ khóa tìm kiếm.
                      </td>
                    </tr>
                  ) : (
                    paginatedAuditLogs.items.map((entry) => (
                      <tr key={entry.id}>
                        <td>
                          <span className="admin-mono-code">{entry.id}</span>
                        </td>
                        <td>
                          <strong>{entry.actor}</strong>
                        </td>
                        <td>{entry.time}</td>
                        <td>
                          <span className="admin-role-pill">
                            {AUDIT_CATEGORY_LABELS[entry.category]}
                          </span>
                        </td>
                        <td>{entry.target}</td>
                        <td>{entry.summary}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              currentPage={paginatedAuditLogs.page}
              totalPages={paginatedAuditLogs.totalPages}
              totalItems={paginatedAuditLogs.totalItems}
              pageSize={AUDIT_PAGE_SIZE}
              itemLabel="bản ghi"
              onPageChange={setAuditPage}
            />
          </article>
        </>
      )}

      {/* Modal: Tạo tài khoản nghiệp vụ */}
      {createOpen && (
        <Modal
          title="Tạo tài khoản nghiệp vụ"
          description="Cấp tài khoản nội bộ cho Kiểm duyệt viên hoặc Quản trị viên mới."
          icon={<UserPlus size={20} />}
          onClose={() => setCreateOpen(false)}
          size="md"
        >
          <div className="admin-modal-form">
            <Field
              label="Họ và tên"
              placeholder="Ví dụ: Trần Minh Khoa"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                setCreateError("");
              }}
            />
            <Field
              label="Email công vụ"
              type="email"
              placeholder="khoa.tm@hust.edu.vn"
              value={newEmail}
              onChange={(e) => {
                setNewEmail(e.target.value);
                setCreateError("");
              }}
            />
            <div className="admin-modal-row-2">
              <SelectField
                label="Vai trò nghiệp vụ"
                value={newRole}
                onChange={(e) =>
                  setNewRole(e.target.value as "moderator" | "admin")
                }
              >
                <option value="moderator">Kiểm duyệt viên</option>
                <option value="admin">Quản trị viên</option>
              </SelectField>
              <Field
                label="Đơn vị công tác"
                placeholder="Tổ Kiểm duyệt An toàn"
                value={newDept}
                onChange={(e) => setNewDept(e.target.value)}
              />
            </div>
            {createError && (
              <p className="error" role="alert">
                {createError}
              </p>
            )}
          </div>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Hủy
            </Button>
            <Button variant="adminPrimary" onClick={handleCreateSubmit}>
              Tạo tài khoản
            </Button>
          </div>
        </Modal>
      )}

      {/* Modal: Phân quyền (UC17_AuditLog_Modal) */}
      {roleTarget && (
        <Modal
          title="Thay đổi vai trò tài khoản"
          description="Phân quyền theo đúng phạm vi công việc được giao."
          icon={<ShieldCheck size={20} />}
          onClose={() => setRoleTarget(null)}
          size="md"
        >
          <div className="admin-role-modal-box">
            <div className="admin-role-target-info">
              <span className="admin-field-caption">Tài khoản</span>
              <strong>{roleTarget.fullName}</strong>
              <span>{roleTarget.email}</span>
            </div>
            <SelectField
              label="Vai trò mới"
              value={draftRole}
              onChange={(e) => setDraftRole(e.target.value as AdminUserRole)}
            >
              <option value="student">Sinh viên</option>
              <option value="moderator">Kiểm duyệt viên</option>
              <option value="admin">Quản trị viên</option>
            </SelectField>
          </div>

          <div className="admin-privilege-warning">
            Vai trò mới sẽ quyết định quyền truy cập cấu hình hệ thống, xử lý
            báo cáo và quản lý tài khoản. Thay đổi sẽ được ghi vào nhật ký kiểm
            toán.
          </div>

          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setRoleTarget(null)}>
              Hủy
            </Button>
            <Button
              variant="adminPrimary"
              disabled={draftRole === roleTarget.role}
              onClick={handleRoleSave}
            >
              Lưu thay đổi
            </Button>
          </div>

          <div className="admin-audit-preview">
            <h3>Lịch sử kiểm toán gần đây</h3>
            <div className="admin-table-wrap">
              <table className="admin-table admin-preview-table">
                <thead>
                  <tr>
                    <th>Người thực hiện</th>
                    <th>Thời điểm</th>
                    <th>Hành động</th>
                  </tr>
                </thead>
                <tbody>
                  {recentRoleAuditPreview.map((item) => (
                    <tr key={item.id}>
                      <td>{item.actor}</td>
                      <td>{item.time}</td>
                      <td>{item.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Khóa / Mở khóa tài khoản */}
      {statusTarget && (
        <Modal
          title={
            statusTarget.status === "temp_locked" ||
            statusTarget.status === "perm_locked"
              ? "Mở khóa tài khoản"
              : "Cập nhật trạng thái tài khoản"
          }
          description={`Tài khoản: ${statusTarget.fullName} (${statusTarget.email})`}
          icon={
            statusTarget.status === "temp_locked" ||
            statusTarget.status === "perm_locked" ? (
              <Unlock size={20} />
            ) : (
              <Lock size={20} />
            )
          }
          onClose={() => setStatusTarget(null)}
          size="md"
        >
          <div className="admin-modal-form">
            <SelectField
              label="Trạng thái áp dụng"
              value={draftStatus}
              onChange={(e) =>
                setDraftStatus(e.target.value as AdminUserStatus)
              }
            >
              <option value="active">Hoạt động (Mở khóa)</option>
              <option value="warned">Cảnh cáo</option>
              <option value="temp_locked">Tạm khóa</option>
              <option value="perm_locked">Khóa vĩnh viễn</option>
              <option value="hidden">Tạm ẩn</option>
            </SelectField>

            <div className="field">
              <label htmlFor="admin-status-reason">Lý do cập nhật</label>
              <textarea
                id="admin-status-reason"
                placeholder="Ghi rõ căn cứ xử lý hoặc xác minh để lưu vào Audit Log..."
                value={statusReason}
                onChange={(e) => {
                  setStatusReason(e.target.value);
                  setStatusError("");
                }}
              />
            </div>

            {statusError && (
              <p className="error" role="alert">
                {statusError}
              </p>
            )}
          </div>

          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setStatusTarget(null)}>
              Hủy
            </Button>
            <Button
              variant={
                draftStatus === "perm_locked" ? "danger" : "adminPrimary"
              }
              onClick={handleStatusSave}
            >
              Xác nhận cập nhật
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
