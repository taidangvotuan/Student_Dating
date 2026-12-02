import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ADMIN_PROFILE,
  INITIAL_ADMIN_USERS,
  INITIAL_AUDIT_LOGS,
  INITIAL_BANNED_FILTERS,
  INITIAL_COMMUNITY_GUIDELINES,
  INITIAL_INTEREST_CATEGORIES,
  INITIAL_MAINTENANCE_MESSAGE,
  type AdminAuditEntry,
  type AdminInterestCategory,
  type AdminUser,
  type AdminUserRole,
  type AdminUserStatus,
  type BannedFilterItem,
  type BannedFilterType,
} from "../../mocks/adminData";
import {
  ROLE_LABELS,
  USER_STATUS_LABELS,
  createAuditEntry,
  formatConfigDate,
} from "./adminLogic";

export type CreateBusinessUserInput = {
  fullName: string;
  email: string;
  role: Extract<AdminUserRole, "moderator" | "admin">;
  department: string;
};

type AdminContextValue = {
  users: AdminUser[];
  auditLogs: AdminAuditEntry[];
  categories: AdminInterestCategory[];
  bannedFilters: BannedFilterItem[];
  maintenanceMode: boolean;
  maintenanceMessage: string;
  guidelines: string;
  guidelinesVersion: string;
  lastConfigUpdatedAt: string;
  notice: string | null;
  createBusinessUser: (input: CreateBusinessUserInput) => void;
  changeUserRole: (userId: string, newRole: AdminUserRole) => void;
  updateUserStatus: (
    userId: string,
    newStatus: AdminUserStatus,
    reason: string,
  ) => void;
  toggleCategoryVisibility: (categoryId: string) => void;
  addCategory: (name: string) => void;
  toggleInterestVisibility: (categoryId: string, tagId: string) => void;
  addInterestTag: (
    categoryId: string,
    input: { name: string; description: string },
  ) => void;
  addBannedFilter: (pattern: string, type: BannedFilterType) => void;
  toggleBannedFilter: (filterId: string) => void;
  setMaintenanceMode: (enabled: boolean, message?: string) => void;
  saveCommunityGuidelines: (content: string) => void;
  logReportExport: (format: "CSV" | "PDF", filterSummary: string) => void;
  showNotice: (message: string) => void;
};

const AdminContext = createContext<AdminContextValue | null>(null);

export function AdminProvider({ children }: { children: ReactNode }) {
  const [users, setUsers] = useState<AdminUser[]>(() => INITIAL_ADMIN_USERS);
  const [auditLogs, setAuditLogs] = useState<AdminAuditEntry[]>(
    () => INITIAL_AUDIT_LOGS,
  );
  const [categories, setCategories] = useState<AdminInterestCategory[]>(
    () => INITIAL_INTEREST_CATEGORIES,
  );
  const [bannedFilters, setBannedFilters] = useState<BannedFilterItem[]>(
    () => INITIAL_BANNED_FILTERS,
  );
  const [maintenanceMode, setMaintenanceState] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState(
    INITIAL_MAINTENANCE_MESSAGE,
  );
  const [guidelines, setGuidelines] = useState(INITIAL_COMMUNITY_GUIDELINES);
  const [guidelinesVersion, setGuidelinesVersion] = useState("2.1");
  const [lastConfigUpdatedAt, setLastConfigUpdatedAt] = useState(
    "30/11/2026, 09:20",
  );
  const [notice, setNotice] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setNotice(null);
    }, 3200);
  }, []);

  const prependAudit = useCallback(
    (
      category: AdminAuditEntry["category"],
      target: string,
      summary: string,
    ) => {
      const entry = createAuditEntry({
        actor: ADMIN_PROFILE.name,
        category,
        target,
        summary,
      });
      setAuditLogs((prev) => [entry, ...prev]);
    },
    [],
  );

  const createBusinessUser = useCallback(
    (input: CreateBusinessUserInput) => {
      const cleanName = input.fullName.trim();
      const cleanEmail = input.email.trim().toLowerCase();
      const cleanDept = input.department.trim() || "Ban Điều hành Hệ thống";
      const now = new Date();
      const dd = String(now.getDate()).padStart(2, "0");
      const mo = String(now.getMonth() + 1).padStart(2, "0");
      const hh = String(now.getHours()).padStart(2, "0");
      const mm = String(now.getMinutes()).padStart(2, "0");
      const newUser: AdminUser = {
        id: `U-${now.getTime().toString().slice(-4)}`,
        fullName: cleanName,
        email: cleanEmail,
        department: cleanDept,
        role: input.role,
        verified: null,
        status: "active",
        lastLoginDate: `${dd}/${mo}/${now.getFullYear()}`,
        lastLoginTime: `${hh}:${mm}`,
      };
      setUsers((prev) => [newUser, ...prev]);
      prependAudit(
        "account",
        cleanName,
        `Tạo mới tài khoản nghiệp vụ vai trò ${ROLE_LABELS[input.role]} (${cleanDept})`,
      );
      showNotice(
        `Đã tạo tài khoản ${ROLE_LABELS[input.role]} cho ${cleanName}.`,
      );
    },
    [prependAudit, showNotice],
  );

  const changeUserRole = useCallback(
    (userId: string, newRole: AdminUserRole) => {
      const target = users.find((u) => u.id === userId);
      if (!target || target.role === newRole) return;
      const oldLabel = ROLE_LABELS[target.role];
      const newLabel = ROLE_LABELS[newRole];
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, role: newRole } : u)),
      );
      prependAudit(
        "role",
        target.fullName,
        `${target.fullName}: ${oldLabel} → ${newLabel}`,
      );
      showNotice(`Đã cập nhật vai trò ${target.fullName} thành ${newLabel}.`);
    },
    [users, prependAudit, showNotice],
  );

  const updateUserStatus = useCallback(
    (userId: string, newStatus: AdminUserStatus, reason: string) => {
      const target = users.find((u) => u.id === userId);
      if (!target) return;
      const statusText = USER_STATUS_LABELS[newStatus].label;
      const cleanReason =
        reason.trim() || `Cập nhật trạng thái thành ${statusText}`;
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, status: newStatus } : u)),
      );
      prependAudit(
        "status",
        target.fullName,
        `${statusText} tài khoản ${target.fullName} — Lý do: ${cleanReason}`,
      );
      showNotice(
        `Đã chuyển trạng thái ${target.fullName} sang ${statusText}.`,
      );
    },
    [users, prependAudit, showNotice],
  );

  const toggleCategoryVisibility = useCallback(
    (categoryId: string) => {
      const target = categories.find((c) => c.id === categoryId);
      if (!target) return;
      const nextVisible = !target.visible;
      setCategories((prev) =>
        prev.map((c) =>
          c.id === categoryId ? { ...c, visible: nextVisible } : c,
        ),
      );
      setLastConfigUpdatedAt(formatConfigDate());
      prependAudit(
        "config",
        `Danh mục ${target.name}`,
        `${nextVisible ? "Hiển thị" : "Ẩn"} danh mục sở thích "${target.name}"`,
      );
      showNotice(
        `${nextVisible ? "Đã bật hiển thị" : "Đã ẩn"} danh mục "${target.name}".`,
      );
    },
    [categories, prependAudit, showNotice],
  );

  const addCategory = useCallback(
    (name: string) => {
      const cleanName = name.trim();
      if (!cleanName) return;
      const newCategory: AdminInterestCategory = {
        id: `CAT-${Date.now().toString().slice(-4)}`,
        name: cleanName,
        visible: true,
        tags: [],
      };
      setCategories((prev) => [...prev, newCategory]);
      setLastConfigUpdatedAt(formatConfigDate());
      prependAudit(
        "config",
        "Danh mục sở thích",
        `Thêm nhóm sở thích mới "${cleanName}"`,
      );
      showNotice(`Đã thêm danh mục "${cleanName}".`);
    },
    [prependAudit, showNotice],
  );

  const toggleInterestVisibility = useCallback(
    (categoryId: string, tagId: string) => {
      const cat = categories.find((c) => c.id === categoryId);
      const tag = cat?.tags.find((t) => t.id === tagId);
      if (!cat || !tag) return;
      const nextVisible = !tag.visible;
      setCategories((prev) =>
        prev.map((c) =>
          c.id === categoryId
            ? {
                ...c,
                tags: c.tags.map((t) =>
                  t.id === tagId ? { ...t, visible: nextVisible } : t,
                ),
              }
            : c,
        ),
      );
      setLastConfigUpdatedAt(formatConfigDate());
      prependAudit(
        "config",
        `Sở thích ${tag.name}`,
        `${nextVisible ? "Hiện" : "Ẩn"} thẻ sở thích "${tag.name}" (${tag.code}) thuộc ${cat.name}`,
      );
      showNotice(
        `${nextVisible ? "Đã hiển thị" : "Đã ẩn"} thẻ "${tag.name}" (dữ liệu hồ sơ được giữ nguyên).`,
      );
    },
    [categories, prependAudit, showNotice],
  );

  const addInterestTag = useCallback(
    (categoryId: string, input: { name: string; description: string }) => {
      const cleanName = input.name.trim();
      const cat = categories.find((c) => c.id === categoryId);
      if (!cat || !cleanName) return;
      const totalTags = categories.reduce((s, c) => s + c.tags.length, 0);
      const code = `ST${String(totalTags + 1).padStart(3, "0")}`;
      const newTag = {
        id: code,
        code,
        name: cleanName,
        description:
          input.description.trim() || `Sở thích thuộc nhóm ${cat.name}`,
        studentCount: 0,
        visible: true,
      };
      setCategories((prev) =>
        prev.map((c) =>
          c.id === categoryId ? { ...c, tags: [...c.tags, newTag] } : c,
        ),
      );
      setLastConfigUpdatedAt(formatConfigDate());
      prependAudit(
        "config",
        `Danh mục ${cat.name}`,
        `Thêm thẻ sở thích "${cleanName}" (${code}) vào nhóm ${cat.name}`,
      );
      showNotice(`Đã thêm sở thích "${cleanName}" vào ${cat.name}.`);
    },
    [categories, prependAudit, showNotice],
  );

  const addBannedFilter = useCallback(
    (pattern: string, type: BannedFilterType) => {
      const cleanPattern = pattern.trim();
      if (!cleanPattern) return;
      const now = new Date();
      const dd = String(now.getDate()).padStart(2, "0");
      const mo = String(now.getMonth() + 1).padStart(2, "0");
      const item: BannedFilterItem = {
        id: `BF-${Date.now().toString().slice(-4)}`,
        pattern: cleanPattern,
        type,
        active: true,
        addedBy: ADMIN_PROFILE.name,
        addedAt: `${dd}/${mo}/${now.getFullYear()}`,
      };
      setBannedFilters((prev) => [item, ...prev]);
      setLastConfigUpdatedAt(formatConfigDate());
      prependAudit(
        "config",
        type === "url" ? "URL độc hại" : "Từ khóa cấm",
        `Thêm ${type === "url" ? "URL" : "từ khóa"} "${cleanPattern}"`,
      );
      showNotice(`Đã thêm bộ lọc "${cleanPattern}".`);
    },
    [prependAudit, showNotice],
  );

  const toggleBannedFilter = useCallback(
    (filterId: string) => {
      const target = bannedFilters.find((f) => f.id === filterId);
      if (!target) return;
      const nextActive = !target.active;
      setBannedFilters((prev) =>
        prev.map((f) =>
          f.id === filterId ? { ...f, active: nextActive } : f,
        ),
      );
      setLastConfigUpdatedAt(formatConfigDate());
      prependAudit(
        "config",
        target.pattern,
        `${nextActive ? "Bật áp dụng" : "Tạm tắt"} bộ lọc "${target.pattern}"`,
      );
      showNotice(
        `${nextActive ? "Đã bật" : "Đã tắt"} áp dụng "${target.pattern}".`,
      );
    },
    [bannedFilters, prependAudit, showNotice],
  );

  const setMaintenanceMode = useCallback(
    (enabled: boolean, message?: string) => {
      setMaintenanceState(enabled);
      if (message !== undefined && message.trim()) {
        setMaintenanceMessage(message.trim());
      }
      setLastConfigUpdatedAt(formatConfigDate());
      prependAudit(
        "config",
        "Trạng thái hệ thống",
        enabled
          ? "Bật chế độ bảo trì toàn hệ thống"
          : "Tắt chế độ bảo trì — hệ thống hoạt động bình thường",
      );
      showNotice(
        enabled
          ? "Đã bật chế độ bảo trì hệ thống."
          : "Đã tắt chế độ bảo trì — hệ thống hoạt động ổn định.",
      );
    },
    [prependAudit, showNotice],
  );

  const saveCommunityGuidelines = useCallback(
    (content: string) => {
      const clean = content.trim();
      if (!clean) return;
      const parts = guidelinesVersion.split(".");
      const minor = Number(parts[1] ?? "1") + 1;
      const nextVer = `${parts[0] ?? "2"}.${minor}`;
      setGuidelines(clean);
      setGuidelinesVersion(nextVer);
      setLastConfigUpdatedAt(formatConfigDate());
      prependAudit(
        "config",
        "Quy định cộng đồng",
        `Cập nhật quy định cộng đồng lên phiên bản ${nextVer}`,
      );
      showNotice(`Đã lưu Quy định cộng đồng (Phiên bản ${nextVer}).`);
    },
    [guidelinesVersion, prependAudit, showNotice],
  );

  const logReportExport = useCallback(
    (format: "CSV" | "PDF", filterSummary: string) => {
      prependAudit(
        "report",
        `Báo cáo ${format}`,
        `Xuất báo cáo thống kê định dạng ${format} (${filterSummary})`,
      );
      showNotice(`Đã xuất báo cáo thống kê định dạng ${format} (demo).`);
    },
    [prependAudit, showNotice],
  );

  const value = useMemo<AdminContextValue>(
    () => ({
      users,
      auditLogs,
      categories,
      bannedFilters,
      maintenanceMode,
      maintenanceMessage,
      guidelines,
      guidelinesVersion,
      lastConfigUpdatedAt,
      notice,
      createBusinessUser,
      changeUserRole,
      updateUserStatus,
      toggleCategoryVisibility,
      addCategory,
      toggleInterestVisibility,
      addInterestTag,
      addBannedFilter,
      toggleBannedFilter,
      setMaintenanceMode,
      saveCommunityGuidelines,
      logReportExport,
      showNotice,
    }),
    [
      users,
      auditLogs,
      categories,
      bannedFilters,
      maintenanceMode,
      maintenanceMessage,
      guidelines,
      guidelinesVersion,
      lastConfigUpdatedAt,
      notice,
      createBusinessUser,
      changeUserRole,
      updateUserStatus,
      toggleCategoryVisibility,
      addCategory,
      toggleInterestVisibility,
      addInterestTag,
      addBannedFilter,
      toggleBannedFilter,
      setMaintenanceMode,
      saveCommunityGuidelines,
      logReportExport,
      showNotice,
    ],
  );

  return (
    <AdminContext.Provider value={value}>{children}</AdminContext.Provider>
  );
}

export function useAdmin(): AdminContextValue {
  const ctx = useContext(AdminContext);
  if (!ctx) {
    throw new Error("useAdmin must be used within AdminProvider");
  }
  return ctx;
}
