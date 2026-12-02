import { useMemo, useState } from "react";
import {
  AlertTriangle,
  FileText,
  Info,
  Plus,
  RotateCcw,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import {
  Button,
  Field,
  Modal,
  Pagination,
  SelectField,
  StatusBadge,
  ToggleSwitch,
} from "../../components/ui";
import {
  ADMIN_PROFILE,
  INITIAL_COMMUNITY_GUIDELINES,
  type BannedFilterType,
} from "../../mocks/adminData";
import { useAdmin } from "./AdminContext";
import { paginateItems } from "./adminLogic";
import "./AdminConfigPage.css";

type ConfigTab = "interests" | "filters" | "guidelines";
const TAGS_PAGE_SIZE = 6;

export default function AdminConfigPage() {
  const {
    categories,
    bannedFilters,
    auditLogs,
    maintenanceMode,
    maintenanceMessage,
    guidelines,
    guidelinesVersion,
    lastConfigUpdatedAt,
    toggleCategoryVisibility,
    addCategory,
    toggleInterestVisibility,
    addInterestTag,
    addBannedFilter,
    toggleBannedFilter,
    setMaintenanceMode,
    saveCommunityGuidelines,
    showNotice,
  } = useAdmin();

  const [activeTab, setActiveTab] = useState<ConfigTab>("interests");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(
    () => categories[0]?.id ?? "CAT-1",
  );
  const [tagPage, setTagPage] = useState(1);

  // Add Category Modal
  const [addCatOpen, setAddCatOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryError, setNewCategoryError] = useState("");

  // Add Tag Modal
  const [addTagOpen, setAddTagOpen] = useState(false);
  const [newTagName, setNewTagName] = useState("");
  const [newTagDesc, setNewTagDesc] = useState("");
  const [newTagError, setNewTagError] = useState("");

  // Banned keywords & URLs
  const [newPattern, setNewPattern] = useState("");
  const [newPatternType, setNewPatternType] =
    useState<BannedFilterType>("keyword");
  const [patternError, setPatternError] = useState("");

  // System & Guidelines tab
  const [draftMaintenanceMsg, setDraftMaintenanceMsg] =
    useState(maintenanceMessage);
  const [draftGuidelines, setDraftGuidelines] = useState(guidelines);

  const totalTagsCount = useMemo(
    () => categories.reduce((sum, cat) => sum + cat.tags.length, 0),
    [categories],
  );

  const selectedCategory = useMemo(
    () =>
      categories.find((cat) => cat.id === selectedCategoryId) ?? categories[0],
    [categories, selectedCategoryId],
  );

  const paginatedTags = useMemo(
    () => paginateItems(selectedCategory?.tags ?? [], tagPage, TAGS_PAGE_SIZE),
    [selectedCategory, tagPage],
  );

  const configAuditLogs = useMemo(
    () => auditLogs.filter((entry) => entry.category === "config").slice(0, 6),
    [auditLogs],
  );

  const handleAddCategorySubmit = () => {
    const clean = newCategoryName.trim();
    if (clean.length < 2) {
      setNewCategoryError("Tên danh mục phải có ít nhất 2 ký tự.");
      return;
    }
    if (
      categories.some((c) => c.name.toLowerCase() === clean.toLowerCase())
    ) {
      setNewCategoryError("Danh mục này đã tồn tại.");
      return;
    }
    addCategory(clean);
    setAddCatOpen(false);
    setNewCategoryName("");
  };

  const handleAddTagSubmit = () => {
    if (!selectedCategory) return;
    const clean = newTagName.trim();
    if (clean.length < 2) {
      setNewTagError("Tên sở thích phải có ít nhất 2 ký tự.");
      return;
    }
    if (
      selectedCategory.tags.some(
        (t) => t.name.toLowerCase() === clean.toLowerCase(),
      )
    ) {
      setNewTagError("Thẻ sở thích này đã tồn tại trong danh mục.");
      return;
    }
    addInterestTag(selectedCategory.id, {
      name: clean,
      description: newTagDesc,
    });
    setAddTagOpen(false);
    setNewTagName("");
    setNewTagDesc("");
  };

  const handleAddPattern = () => {
    const clean = newPattern.trim();
    if (clean.length < 3) {
      setPatternError("Vui lòng nhập từ khóa hoặc tên miền tối thiểu 3 ký tự.");
      return;
    }
    if (
      bannedFilters.some(
        (f) => f.pattern.toLowerCase() === clean.toLowerCase(),
      )
    ) {
      setPatternError("Nội dung này đã tồn tại trong danh sách chặn.");
      return;
    }
    addBannedFilter(clean, newPatternType);
    setNewPattern("");
    setPatternError("");
  };

  return (
    <div className="admin-config-page">
      <div className="admin-page-header">
        <div>
          <h1>Quản lý cấu hình &amp; Danh mục sở thích</h1>
          <p className="admin-page-subtitle">
            Đồng bộ 7 nhóm sở thích sinh viên, bộ lọc từ khóa/URL an toàn và
            trạng thái vận hành hệ thống.
          </p>
        </div>
      </div>

      {/* 3 Tabs */}
      <div className="admin-tabs" role="tablist" aria-label="Phân mục cấu hình hệ thống">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "interests"}
          className={`admin-tab ${activeTab === "interests" ? "active" : ""}`.trim()}
          onClick={() => setActiveTab("interests")}
        >
          Danh mục &amp; Sở thích ({categories.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "filters"}
          className={`admin-tab ${activeTab === "filters" ? "active" : ""}`.trim()}
          onClick={() => setActiveTab("filters")}
        >
          Từ khóa cấm &amp; URL độc hại ({bannedFilters.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "guidelines"}
          className={`admin-tab ${activeTab === "guidelines" ? "active" : ""}`.trim()}
          onClick={() => setActiveTab("guidelines")}
        >
          Quy định cộng đồng &amp; Trạng thái hệ thống
        </button>
      </div>

      {/* Tab 1: Danh mục & Sở thích (7 nhóm đồng bộ + Ẩn/Hiện thay vì xóa cứng) */}
      {activeTab === "interests" && (
        <div className="admin-interests-layout">
          <aside className="admin-card admin-cat-panel" aria-label="Nhóm sở thích">
            <div className="admin-cat-head">
              <h2>Danh mục sở thích</h2>
              <p>
                {categories.length} danh mục · {totalTagsCount} thẻ sở thích
              </p>
            </div>

            <div className="admin-cat-list">
              {categories.map((cat) => {
                const isSelected = selectedCategory?.id === cat.id;
                return (
                  <div
                    key={cat.id}
                    className={`admin-cat-row ${isSelected ? "selected" : ""} ${!cat.visible ? "is-hidden" : ""}`.trim()}
                  >
                    <button
                      type="button"
                      className="admin-cat-select"
                      aria-current={isSelected ? "true" : undefined}
                      onClick={() => {
                        setSelectedCategoryId(cat.id);
                        setTagPage(1);
                      }}
                    >
                      <strong>{cat.name}</strong>
                      <span>
                        {cat.tags.length} sở thích ·{" "}
                        {cat.visible ? "Đang hiện" : "Đang ẩn"}
                      </span>
                    </button>
                    <ToggleSwitch
                      checked={cat.visible}
                      hideLabel
                      tone="admin"
                      label={`Ẩn hoặc hiện danh mục ${cat.name}`}
                      onChange={() => toggleCategoryVisibility(cat.id)}
                    />
                  </div>
                );
              })}
            </div>

            <div className="admin-cat-footer">
              <Button
                variant="secondary"
                size="sm"
                fullWidth
                leftIcon={<Plus size={15} />}
                onClick={() => {
                  setNewCategoryName("");
                  setNewCategoryError("");
                  setAddCatOpen(true);
                }}
              >
                + Thêm danh mục
              </Button>
              <p className="admin-cat-hint">
                Tắt công tắc để ẩn danh mục khỏi bộ lọc khám phá.
              </p>
            </div>
          </aside>

          <section className="admin-table-card admin-tags-panel">
            <div className="admin-tags-head">
              <div>
                <h2>
                  Thẻ sở thích thuộc: {selectedCategory?.name ?? "Danh mục"}
                </h2>
                <p className="admin-widget-sub">
                  Quản lý nội dung hiển thị trên hồ sơ và bộ lọc khám phá sinh
                  viên
                </p>
              </div>
              <Button
                variant="adminPrimary"
                size="sm"
                leftIcon={<Plus size={15} />}
                onClick={() => {
                  setNewTagName("");
                  setNewTagDesc("");
                  setNewTagError("");
                  setAddTagOpen(true);
                }}
              >
                + Thêm sở thích
              </Button>
            </div>

            <div className="admin-soft-banner">
              <Info size={16} aria-hidden="true" />
              <span>
                Ẩn thay vì xóa cứng để bảo toàn dữ liệu hồ sơ sinh viên đã chọn
                sở thích trước đó.
              </span>
            </div>

            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Mã sở thích</th>
                    <th>Tên sở thích</th>
                    <th>Mô tả</th>
                    <th>Số SV đang chọn</th>
                    <th>Hiển thị</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedTags.items.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="admin-empty-cell">
                        Danh mục này chưa có thẻ sở thích nào. Hãy nhấn &ldquo;+
                        Thêm sở thích&rdquo;.
                      </td>
                    </tr>
                  ) : (
                    paginatedTags.items.map((tag) => (
                      <tr
                        key={tag.id}
                        className={!tag.visible ? "admin-row-dimmed" : ""}
                      >
                        <td>
                          <span className="admin-mono-code">{tag.code}</span>
                        </td>
                        <td>
                          <strong>{tag.name}</strong>
                        </td>
                        <td>{tag.description}</td>
                        <td>{tag.studentCount.toLocaleString("vi-VN")}</td>
                        <td>
                          <div className="admin-visibility-cell">
                            <ToggleSwitch
                              checked={tag.visible}
                              hideLabel
                              tone="admin"
                              label={`Ẩn hoặc hiện sở thích ${tag.name}`}
                              onChange={() =>
                                selectedCategory &&
                                toggleInterestVisibility(
                                  selectedCategory.id,
                                  tag.id,
                                )
                              }
                            />
                            <span className="admin-visibility-text">
                              {tag.visible ? "Đang hiện" : "Đang ẩn"}
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              currentPage={paginatedTags.page}
              totalPages={paginatedTags.totalPages}
              totalItems={paginatedTags.totalItems}
              pageSize={TAGS_PAGE_SIZE}
              itemLabel="sở thích"
              onPageChange={setTagPage}
            />
          </section>
        </div>
      )}

      {/* Tab 2: Từ khóa cấm & URL độc hại */}
      {activeTab === "filters" && (
        <div className="admin-filters-tab">
          <section className="admin-card">
            <div className="admin-section-intro">
              <h2>Từ khóa cấm &amp; URL độc hại</h2>
              <p className="admin-widget-sub">
                Chủ động bảo vệ cộng đồng khỏi nội dung lừa đảo và liên kết rủi
                ro trong hồ sơ và tin nhắn.
              </p>
            </div>

            <div className="admin-add-filter-bar">
              <Field
                label="Nội dung bộ lọc mới"
                placeholder="Nhập từ khóa hoặc tên miền cần chặn..."
                value={newPattern}
                error={patternError}
                onChange={(e) => {
                  setNewPattern(e.target.value);
                  setPatternError("");
                }}
              />

              <SelectField
                label="Loại bộ lọc"
                value={newPatternType}
                onChange={(e) =>
                  setNewPatternType(e.target.value as BannedFilterType)
                }
              >
                <option value="keyword">Từ khóa</option>
                <option value="url">URL độc hại</option>
              </SelectField>

              <Button
                variant="adminPrimary"
                size="md"
                leftIcon={<Plus size={16} />}
                onClick={handleAddPattern}
              >
                + Thêm bộ lọc
              </Button>
            </div>

            <div className="admin-table-card">
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Nội dung bộ lọc</th>
                      <th>Loại</th>
                      <th>Người thêm</th>
                      <th>Áp dụng</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bannedFilters.map((item) => (
                      <tr
                        key={item.id}
                        className={!item.active ? "admin-row-dimmed" : ""}
                      >
                        <td>
                          <strong>{item.pattern}</strong>
                        </td>
                        <td>
                          <span className="admin-role-pill">
                            {item.type === "url" ? "URL độc hại" : "Từ khóa"}
                          </span>
                        </td>
                        <td>
                          {item.addedBy} · {item.addedAt}
                        </td>
                        <td>
                          <div className="admin-visibility-cell">
                            <ToggleSwitch
                              checked={item.active}
                              hideLabel
                              tone="admin"
                              label={`Bật hoặc tắt bộ lọc ${item.pattern}`}
                              onChange={() => toggleBannedFilter(item.id)}
                            />
                            <span className="admin-visibility-text">
                              {item.active ? "Đang áp dụng" : "Tạm tắt"}
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <section className="admin-table-card">
            <div className="admin-card-header-row">
              <div>
                <h2>Nhật ký thay đổi cấu hình gần đây</h2>
                <p className="admin-widget-sub">
                  Tự động ghi nhận khi bật/tắt danh mục, sở thích hoặc bộ lọc an
                  toàn
                </p>
              </div>
            </div>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Người thực hiện</th>
                    <th>Thời điểm</th>
                    <th>Thay đổi</th>
                  </tr>
                </thead>
                <tbody>
                  {configAuditLogs.map((entry) => (
                    <tr key={entry.id}>
                      <td>
                        <strong>{entry.actor}</strong>
                      </td>
                      <td>{entry.time}</td>
                      <td>{entry.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Tab 3: Quy định cộng đồng & Trạng thái hệ thống */}
      {activeTab === "guidelines" && (
        <div className="admin-guidelines-layout">
          <section className="admin-card admin-maintenance-card">
            <div className="admin-widget-head">
              <div>
                <h2>Trạng thái hệ thống &amp; Chế độ bảo trì</h2>
                <p className="admin-widget-sub">
                  Điều phối khả năng truy cập toàn hệ thống khi nâng cấp hoặc xử
                  lý sự cố.
                </p>
              </div>
              <StatusBadge
                status={maintenanceMode ? "pending" : "active"}
                label={
                  maintenanceMode
                    ? "Đang bật bảo trì"
                    : "Đang hoạt động bình thường"
                }
              />
            </div>

            {maintenanceMode && (
              <div className="admin-maintenance-alert" role="status">
                <AlertTriangle size={18} aria-hidden="true" />
                <span>
                  Chế độ bảo trì đang được kích hoạt. Người dùng sinh viên sẽ
                  nhìn thấy thông báo bảo trì khi truy cập.
                </span>
              </div>
            )}

            <div className="admin-maintenance-toggle-box">
              <ToggleSwitch
                checked={maintenanceMode}
                tone="admin"
                label="Chế độ bảo trì hệ thống"
                description="Tạm ngưng đăng ký mới và khám phá hồ sơ trong thời gian bảo trì kỹ thuật"
                onChange={(checked) =>
                  setMaintenanceMode(checked, draftMaintenanceMsg)
                }
              />
            </div>

            <div className="field">
              <label htmlFor="admin-maintenance-msg">
                Thông báo bảo trì hiển thị cho sinh viên
              </label>
              <textarea
                id="admin-maintenance-msg"
                value={draftMaintenanceMsg}
                onChange={(e) => setDraftMaintenanceMsg(e.target.value)}
              />
            </div>

            <div className="admin-card-actions-end">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Wrench size={15} />}
                onClick={() => {
                  setMaintenanceMode(maintenanceMode, draftMaintenanceMsg);
                  showNotice("Đã cập nhật nội dung thông báo bảo trì.");
                }}
              >
                Lưu thông báo bảo trì
              </Button>
            </div>
          </section>

          <section className="admin-card admin-guidelines-card">
            <div className="admin-widget-head">
              <div>
                <h2>Khung chỉnh sửa Quy định cộng đồng</h2>
                <p className="admin-widget-sub">
                  Phiên bản hiện hành: <strong>v{guidelinesVersion}</strong> ·
                  Áp dụng trên màn hình đăng ký và báo cáo vi phạm
                </p>
              </div>
              <span className="admin-role-pill role-admin">
                <FileText size={13} aria-hidden="true" /> Phiên bản{" "}
                {guidelinesVersion}
              </span>
            </div>

            <div className="field">
              <label htmlFor="admin-guidelines-editor">
                Nội dung quy định cộng đồng
              </label>
              <textarea
                id="admin-guidelines-editor"
                className="admin-guidelines-textarea"
                value={draftGuidelines}
                onChange={(e) => setDraftGuidelines(e.target.value)}
              />
            </div>

            <div className="admin-card-actions-between">
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<RotateCcw size={15} />}
                onClick={() => setDraftGuidelines(INITIAL_COMMUNITY_GUIDELINES)}
              >
                Khôi phục mặc định
              </Button>
              <Button
                variant="adminPrimary"
                size="md"
                leftIcon={<ShieldAlert size={16} />}
                disabled={!draftGuidelines.trim()}
                onClick={() => saveCommunityGuidelines(draftGuidelines)}
              >
                Lưu quy định cộng đồng
              </Button>
            </div>
          </section>
        </div>
      )}

      <p className="admin-footer-note">
        Cập nhật gần nhất: {ADMIN_PROFILE.name} · {lastConfigUpdatedAt}
      </p>

      {/* Modal: Thêm danh mục */}
      {addCatOpen && (
        <Modal
          title="Thêm danh mục sở thích"
          description="Tạo nhóm sở thích mới đồng bộ với bộ lọc khám phá."
          icon={<Plus size={20} />}
          onClose={() => setAddCatOpen(false)}
          size="sm"
        >
          <Field
            label="Tên nhóm sở thích"
            placeholder="Ví dụ: Nghệ thuật"
            value={newCategoryName}
            error={newCategoryError}
            onChange={(e) => {
              setNewCategoryName(e.target.value);
              setNewCategoryError("");
            }}
          />
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setAddCatOpen(false)}>
              Hủy
            </Button>
            <Button variant="adminPrimary" onClick={handleAddCategorySubmit}>
              Thêm danh mục
            </Button>
          </div>
        </Modal>
      )}

      {/* Modal: Thêm thẻ sở thích */}
      {addTagOpen && (
        <Modal
          title={`Thêm sở thích vào "${selectedCategory?.name ?? ""}"`}
          description="Thẻ sở thích mới sẽ xuất hiện ngay trong hồ sơ sinh viên."
          icon={<Plus size={20} />}
          onClose={() => setAddTagOpen(false)}
          size="sm"
        >
          <Field
            label="Tên thẻ sở thích"
            placeholder="Ví dụ: Acoustic"
            value={newTagName}
            error={newTagError}
            onChange={(e) => {
              setNewTagName(e.target.value);
              setNewTagError("");
            }}
          />
          <Field
            label="Mô tả ngắn"
            placeholder="Giai điệu mộc mạc, thư giãn"
            value={newTagDesc}
            onChange={(e) => setNewTagDesc(e.target.value)}
          />
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setAddTagOpen(false)}>
              Hủy
            </Button>
            <Button variant="adminPrimary" onClick={handleAddTagSubmit}>
              Thêm sở thích
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
