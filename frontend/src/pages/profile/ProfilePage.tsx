import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  CheckCircle2,
  Clock,
  EyeOff,
  Heart,
  ImagePlus,
  LogOut,
  Plus,
  Save,
  Search,
  Star,
  X,
} from "lucide-react";
import { useDemo } from "../../app/DemoProvider";
import { avatars, faculties } from "../../mocks/data";
import {
  Button,
  Field,
  Modal,
  SelectField,
  StatusBadge,
  Tags,
  ToggleSwitch,
  VerifiedBadge,
} from "../../components/ui";
import { syncAccountProfile } from "../../services/accounts";
import { birthDateError } from "../../services/auth";
import {
  ageAt,
  profileSchema,
  type Profile,
  type ProfilePhoto,
} from "../../services/models";
import "./ProfilePage.css";

const MAX_PHOTOS = 6;
const MAX_DISPLAY_NAME_LENGTH = 50;
const MAX_BIO_LENGTH = 500;

const CONNECTION_GOALS = [
  "Mối quan hệ nghiêm túc",
  "Bạn bè",
  "Cùng khám phá",
  "Học nhóm",
];

const SEXUAL_ORIENTATIONS = [
  "Dị tính",
  "Đồng tính",
  "Song tính",
  "Toàn tính",
  "Vô tính",
  "Khác",
];

const INTEREST_CATEGORIES: ReadonlyArray<{
  title: string;
  items: readonly string[];
}> = [
  {
    title: "Âm nhạc",
    items: ["Âm nhạc", "Indie", "Nhạc Việt", "Guitar", "K-pop"],
  },
  {
    title: "Thể thao",
    items: ["Cầu lông", "Chạy bộ", "Bơi lội", "Bóng rổ"],
  },
  {
    title: "Học tập",
    items: ["Lập trình", "Ngoại ngữ", "Nghiên cứu", "Công nghệ", "Thiết kế"],
  },
  {
    title: "Phim ảnh",
    items: ["Điện ảnh", "Anime", "Phim Hàn", "Tài liệu"],
  },
  {
    title: "Đọc sách",
    items: ["Đọc sách", "Tiểu thuyết", "Sách kỹ năng", "Cà phê"],
  },
  {
    title: "Du lịch",
    items: ["Du lịch", "Khám phá", "Cắm trại", "Nhiếp ảnh"],
  },
  {
    title: "Trò chơi",
    items: ["Board game", "Trò chơi điện tử", "Nấu ăn"],
  },
];

const INTEREST_CATEGORY_TABS = [
  "Tất cả",
  ...INTEREST_CATEGORIES.map((group) => group.title),
] as const;

const KNOWN_INTERESTS = new Set(
  INTEREST_CATEGORIES.flatMap((group) => group.items),
);

function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

function getPhotos(profile: Profile): ProfilePhoto[] {
  if (profile.photos && profile.photos.length > 0) {
    return profile.photos.slice(0, MAX_PHOTOS);
  }
  return [{ url: profile.avatar, status: "approved" }];
}

export default function ProfilePage() {
  const { state, update, notify } = useDemo();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const [draft, setDraft] = useState<Profile>(() =>
    structuredClone(state.profile),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [interestQuery, setInterestQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("Tất cả");
  const [pickerSlot, setPickerSlot] = useState<number | null>(null);
  const [pendingOnPick, setPendingOnPick] = useState(false);

  const visibility = {
    sexualOrientation: draft.publicVisibility?.sexualOrientation ?? false,
    connectionGoal: draft.publicVisibility?.connectionGoal ?? true,
    bio: draft.publicVisibility?.bio ?? true,
    interests: draft.publicVisibility?.interests ?? true,
  };

  function setVisibility(key: keyof typeof visibility, checked: boolean) {
    set("publicVisibility", { ...visibility, [key]: checked });
  }

  function handleToggleHiddenImmediate(checked: boolean) {
    setDraft((prev) => ({ ...prev, hidden: checked }));
    update((s) => {
      const nextProfile = { ...s.profile, hidden: checked };
      syncAccountProfile(window.localStorage, nextProfile);
      return { ...s, profile: nextProfile };
    });
    notify(
      checked
        ? "Đã tạm ẩn hồ sơ khỏi mục Khám phá (có hiệu lực ngay)."
        : "Đã bật hiển thị lại hồ sơ trên mục Khám phá.",
    );
  }

  const photos = useMemo(() => getPhotos(draft), [draft]);
  const pendingPhotoIndexes = useMemo(
    () =>
      photos
        .map((photo, index) => (photo.status === "pending" ? index + 1 : null))
        .filter((index): index is number => index !== null),
    [photos],
  );

  function set<K extends keyof Profile>(key: K, value: Profile[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
    setErrors((prev) => ({ ...prev, [key]: "" }));
  }

  function applyPhotos(nextPhotos: ProfilePhoto[]) {
    const normalized = nextPhotos.slice(0, MAX_PHOTOS);
    setDraft((prev) => ({
      ...prev,
      avatar: normalized[0]?.url || prev.avatar,
      photos: normalized,
    }));
    setSaved(false);
  }

  function openPhotoPicker(slotIndex: number) {
    const existing = photos[slotIndex];
    setPendingOnPick(slotIndex > 0 && existing?.status === "pending");
    setPickerSlot(slotIndex);
  }

  function handleSelectAvatar(avatarUrl: string) {
    if (pickerSlot === null) return;
    const status: ProfilePhoto["status"] =
      pickerSlot > 0 && pendingOnPick ? "pending" : "approved";
    if (pickerSlot < photos.length) {
      const next = photos.map((item, idx) =>
        idx === pickerSlot ? { url: avatarUrl, status } : item,
      );
      applyPhotos(next);
    } else {
      applyPhotos([...photos, { url: avatarUrl, status }]);
    }
    setPickerSlot(null);
  }

  function promotePhoto(index: number) {
    if (index <= 0 || index >= photos.length) return;
    const chosen: ProfilePhoto = { ...photos[index], status: "approved" };
    const rest = photos.filter((_, idx) => idx !== index);
    applyPhotos([chosen, ...rest]);
  }

  function togglePhotoStatus(index: number) {
    if (index <= 0 || index >= photos.length) return;
    const next = photos.map((item, idx) =>
      idx === index
        ? {
            ...item,
            status:
              item.status === "pending"
                ? ("approved" as const)
                : ("pending" as const),
          }
        : item,
    );
    applyPhotos(next);
  }

  function removePhoto(index: number) {
    if (photos.length <= 1) return;
    const next = photos.filter((_, idx) => idx !== index);
    if (next[0] && next[0].status === "pending") {
      next[0] = { ...next[0], status: "approved" };
    }
    applyPhotos(next);
  }

  function toggleInterest(interest: string) {
    const next = draft.interests.includes(interest)
      ? draft.interests.filter((item) => item !== interest)
      : [...draft.interests, interest];
    set("interests", next);
  }

  function handleReset() {
    setDraft(structuredClone(state.profile));
    setErrors({});
    setSaved(false);
    setInterestQuery("");
    setActiveCategory("Tất cả");
    notify("Đã hoàn tác các thay đổi chưa lưu.");
  }

  const normalizedQuery = normalizeSearchText(interestQuery);
  const filteredGroups = useMemo(() => {
    const customInterests = draft.interests.filter(
      (item) => !KNOWN_INTERESTS.has(item),
    );
    const groups = customInterests.length
      ? [...INTEREST_CATEGORIES, { title: "Khác", items: customInterests }]
      : INTEREST_CATEGORIES;

    return groups
      .filter(
        (group) =>
          activeCategory === "Tất cả" || group.title === activeCategory,
      )
      .map((group) => ({
        title: group.title,
        items: group.items.filter(
          (item) =>
            !normalizedQuery ||
            normalizeSearchText(item).includes(normalizedQuery),
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [draft.interests, normalizedQuery, activeCategory]);

  const steps = [
    !!draft.fullName && !!draft.birthDate,
    !!draft.gender && !!draft.faculty && !!draft.cohort,
    !!draft.bio.trim(),
    draft.interests.length > 0,
    !!draft.connectionGoal,
  ];
  const progress = steps.filter(Boolean).length * 20;

  function save(event: FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    const dateError = birthDateError(draft.birthDate);
    if (dateError) next.birthDate = dateError;
    const trimmedName = draft.fullName.trim();
    if (trimmedName.length < 2) {
      next.fullName = "Vui lòng nhập họ tên có ít nhất 2 ký tự.";
    } else if (trimmedName.length > MAX_DISPLAY_NAME_LENGTH) {
      next.fullName = `Tên hiển thị tối đa ${MAX_DISPLAY_NAME_LENGTH} ký tự.`;
    }
    if (!/^\d{4}$/.test(draft.cohort) && draft.cohort) {
      next.cohort = "Khóa học cần có 4 chữ số.";
    }
    const result = profileSchema.safeParse(draft);
    if (!result.success) {
      for (const issue of result.error.issues) {
        next[String(issue.path[0])] =
          issue.path[0] === "preferences"
            ? "Độ tuổi cần từ 18 đến 100 và tuổi tối thiểu không lớn hơn tối đa."
            : "Vui lòng kiểm tra lại thông tin.";
      }
    }
    setErrors(next);
    if (Object.keys(next).length || !result.success) return;
    update((s) => ({ ...s, profile: result.data }));
    syncAccountProfile(window.localStorage, result.data);
    setSaved(true);
    notify("Đã lưu hồ sơ của bạn thành công.");
  }

  const verifiedFaculty = draft.faculty || "Chưa xác minh";
  const verifiedClass =
    state.studentVerification?.className || draft.className || "KTPM2024";
  const verifiedCohort =
    state.studentVerification?.cohort ||
    (draft.cohort ? `Khóa ${draft.cohort}` : "Chưa xác minh");

  return (
    <div className="profile-page">
      <header className="profile-action-bar">
        <div className="profile-action-copy">
          <h1>
            {search.has("setup")
              ? "Làm quen một chút nhé"
              : "Chỉnh sửa hồ sơ cá nhân"}
          </h1>
          <p>Hãy để mọi người biết điều làm nên bạn.</p>
        </div>

        <div className="profile-action-controls">
          <div className="profile-action-buttons">
            <Button variant="secondary" onClick={handleReset}>
              Hủy
            </Button>
            <Button
              type="submit"
              form="profile-edit-form"
              variant="primary"
              leftIcon={<Save size={16} />}
            >
              Lưu hồ sơ
            </Button>
          </div>
        </div>
      </header>

      {draft.hidden && (
        <div className="profile-hidden-banner" role="status">
          <div className="profile-hidden-banner-copy">
            <EyeOff size={18} aria-hidden="true" />
            <span>
              Hồ sơ đang tạm ẩn khỏi mục Khám phá. Các kết nối và cuộc trò
              chuyện hiện có vẫn hoạt động bình thường.
            </span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => handleToggleHiddenImmediate(false)}
          >
            Bật hiển thị lại
          </Button>
        </div>
      )}

      <div className="profile-layout">
        <form
          id="profile-edit-form"
          className="profile-form"
          noValidate
          onSubmit={save}
        >
          <section className="panel profile-panel">
            <div className="profile-section-head">
              <span className="profile-step-badge">01</span>
              <div className="profile-section-copy">
                <h2>Ảnh hồ sơ</h2>
                <p>Tối thiểu 1 ảnh, tối đa 6 ảnh</p>
              </div>
            </div>

            <div className="photo-manager">
              <div className="photo-grid">
                {Array.from({ length: MAX_PHOTOS }, (_, slotIndex) => {
                  const photo = photos[slotIndex];
                  if (!photo) {
                    return (
                      <button
                        key={`empty-${slotIndex}`}
                        type="button"
                        className="photo-slot photo-slot-empty"
                        aria-label={`Thêm ảnh vào vị trí ${slotIndex + 1}`}
                        onClick={() => openPhotoPicker(slotIndex)}
                      >
                        <Plus size={22} aria-hidden="true" />
                        <span>Thêm ảnh</span>
                      </button>
                    );
                  }
                  const isPrimary = slotIndex === 0;
                  const isPending = photo.status === "pending";
                  return (
                    <div
                      key={`photo-${slotIndex}-${photo.url}`}
                      className={`photo-slot ${isPending ? "photo-slot-pending" : ""}`.trim()}
                    >
                      <img
                        className="photo-slot-img"
                        src={photo.url}
                        alt={
                          isPrimary
                            ? "Ảnh đại diện đã chọn"
                            : `Ảnh hồ sơ ${slotIndex + 1}`
                        }
                      />
                      {isPending && (
                        <div className="photo-slot-scrim" aria-hidden="true" />
                      )}
                      <div className="photo-slot-overlay">
                        <div className="photo-slot-top">
                          {!isPrimary && (
                            <span
                              className="photo-order-badge"
                              aria-hidden="true"
                            >
                              {slotIndex + 1}
                            </span>
                          )}
                          <button
                            type="button"
                            className="photo-icon-btn"
                            aria-label={
                              isPrimary
                                ? "Đổi ảnh đại diện"
                                : `Thay thế ảnh ${slotIndex + 1}`
                            }
                            title={
                              isPrimary
                                ? "Đổi ảnh đại diện"
                                : `Thay thế ảnh ${slotIndex + 1}`
                            }
                            onClick={() => openPhotoPicker(slotIndex)}
                          >
                            <ImagePlus size={14} aria-hidden="true" />
                          </button>
                          {!isPrimary && (
                            <>
                              <button
                                type="button"
                                className="photo-icon-btn"
                                aria-label={`Đặt ảnh ${slotIndex + 1} làm ảnh đại diện`}
                                title="Đặt làm ảnh đại diện"
                                onClick={() => promotePhoto(slotIndex)}
                              >
                                <Star size={14} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                className="photo-icon-btn"
                                aria-label={
                                  isPending
                                    ? `Duyệt hiển thị ảnh ${slotIndex + 1}`
                                    : `Chuyển ảnh ${slotIndex + 1} sang Chờ kiểm duyệt`
                                }
                                title={
                                  isPending
                                    ? "Chuyển sang Đã duyệt"
                                    : "Xem trước trạng thái Chờ kiểm duyệt"
                                }
                                onClick={() => togglePhotoStatus(slotIndex)}
                              >
                                <Clock size={14} aria-hidden="true" />
                              </button>
                            </>
                          )}
                          {photos.length > 1 && (
                            <button
                              type="button"
                              className="photo-icon-btn"
                              aria-label={`Xóa ảnh ${slotIndex + 1}`}
                              title={`Xóa ảnh ${slotIndex + 1}`}
                              onClick={() => removePhoto(slotIndex)}
                            >
                              <X size={14} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        <div className="photo-slot-bottom">
                          {isPending ? (
                            <StatusBadge
                              status="pending"
                              label="Chờ kiểm duyệt"
                            />
                          ) : (
                            isPrimary && (
                              <span className="photo-primary-pill">
                                Ảnh đại diện
                              </span>
                            )
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <aside className="photo-tips-card" aria-label="Gợi ý chọn ảnh">
                <h3>Là bạn, thật tự nhiên</h3>
                <p>Chọn ảnh rõ mặt, đủ sáng và chỉ có bạn.</p>
                <p>Ảnh đầu tiên sẽ là ảnh đại diện.</p>
                {pendingPhotoIndexes.length > 0 ? (
                  <p className="photo-tips-warning">
                    Ảnh {pendingPhotoIndexes.join(", ")} đang chờ kiểm duyệt —
                    hãy thay thế hoặc chờ phê duyệt để hiển thị.
                  </p>
                ) : (
                  <p>Nhấn vào ô trống để chọn thêm từ bộ ảnh mẫu của bạn.</p>
                )}
              </aside>
            </div>
          </section>

          <section className="panel profile-panel">
            <div className="profile-section-head">
              <span className="profile-step-badge">02</span>
              <div className="profile-section-copy">
                <h2>Thông tin cá nhân</h2>
                <p>Thể hiện cá tính theo cách riêng của bạn.</p>
              </div>
            </div>

            <Field
              label="Họ và tên"
              required
              value={draft.fullName}
              maxLength={MAX_DISPLAY_NAME_LENGTH}
              error={errors.fullName}
              hint={`Tên hiển thị trên hồ sơ · ${draft.fullName.length}/${MAX_DISPLAY_NAME_LENGTH} ký tự`}
              onChange={(e) => set("fullName", e.target.value)}
            />

            <div className="profile-verified-group">
              <div className="profile-verified-field">
                <Field
                  label="Khoa / Ngành học · Đã xác minh"
                  value={verifiedFaculty}
                  readOnly
                />
                <Link to="/verify-student" className="profile-verify-link">
                  Yêu cầu cập nhật qua xác minh
                </Link>
              </div>

              <div className="profile-verified-row">
                <div className="profile-verified-field">
                  <Field
                    label="Lớp · Đã xác minh"
                    value={verifiedClass}
                    readOnly
                  />
                  <Link to="/verify-student" className="profile-verify-link">
                    Yêu cầu cập nhật qua xác minh
                  </Link>
                </div>

                <div className="profile-verified-field">
                  <Field
                    label="Khóa học · Đã xác minh"
                    value={verifiedCohort}
                    readOnly
                  />
                  <Link to="/verify-student" className="profile-verify-link">
                    Yêu cầu cập nhật qua xác minh
                  </Link>
                </div>
              </div>
            </div>

            <div className="form-grid">
              <Field
                label="Ngày sinh"
                required
                type="date"
                value={draft.birthDate}
                error={errors.birthDate}
                onChange={(e) => set("birthDate", e.target.value)}
              />

              <SelectField
                label="Giới tính"
                value={draft.gender}
                onChange={(e) => set("gender", e.target.value)}
              >
                <option value="">Chưa chia sẻ</option>
                <option>Nam</option>
                <option>Nữ</option>
                <option>Khác</option>
              </SelectField>
            </div>

            <Field
              label="Email sinh viên"
              value={draft.email}
              readOnly
              hint="Email sinh viên đã đăng ký"
            />

            <div className="profile-optional-group">
              <SelectField
                label="Xu hướng tính dục (không bắt buộc)"
                value={draft.sexualOrientation ?? ""}
                onChange={(e) =>
                  set("sexualOrientation", e.target.value || undefined)
                }
              >
                <option value="">Không muốn chia sẻ</option>
                {SEXUAL_ORIENTATIONS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </SelectField>
              <ToggleSwitch
                checked={visibility.sexualOrientation}
                onChange={(checked) =>
                  setVisibility("sexualOrientation", checked)
                }
                label="Hiển thị trên hồ sơ công khai"
              />
              <p className="profile-visibility-status">
                {visibility.sexualOrientation
                  ? "Đang hiển thị trên hồ sơ công khai"
                  : "Đang ẩn trên hồ sơ công khai"}
              </p>
            </div>

            <fieldset className="profile-fieldset">
              <legend>Định hướng kết nối</legend>
              <Tags
                items={CONNECTION_GOALS}
                variant="selectable"
                selected={draft.connectionGoal ? [draft.connectionGoal] : []}
                onToggle={(item) => set("connectionGoal", item)}
              />
              <ToggleSwitch
                checked={visibility.connectionGoal}
                onChange={(checked) => setVisibility("connectionGoal", checked)}
                label="Hiển thị trên hồ sơ công khai"
              />
            </fieldset>

            <div className="profile-optional-group">
              <div className="field bio-field">
                <label htmlFor="bio">Giới thiệu bản thân</label>
                <textarea
                  id="bio"
                  rows={4}
                  maxLength={MAX_BIO_LENGTH}
                  value={draft.bio}
                  onChange={(e) => set("bio", e.target.value)}
                  placeholder="Một điều bạn thích, một câu chuyện muốn kể…"
                />
                <div className="bio-footer">
                  <small className="bio-counter">
                    {draft.bio.length}/{MAX_BIO_LENGTH} ký tự
                  </small>
                </div>
              </div>
              <ToggleSwitch
                checked={visibility.bio}
                onChange={(checked) => setVisibility("bio", checked)}
                label="Hiển thị trên hồ sơ công khai"
              />
            </div>
          </section>

          <section className="panel profile-panel">
            <div className="profile-section-head">
              <span className="profile-step-badge">03</span>
              <div className="profile-section-copy">
                <h2>Sở thích</h2>
                <p>Chọn điều bạn yêu thích để dễ gặp người đồng điệu.</p>
              </div>
            </div>

            <ToggleSwitch
              checked={visibility.interests}
              onChange={(checked) => setVisibility("interests", checked)}
              label="Hiển thị trên hồ sơ công khai"
            />

            <div
              className="interest-category-tabs"
              role="tablist"
              aria-label="Nhóm sở thích"
            >
              {INTEREST_CATEGORY_TABS.map((category) => {
                const isActive = activeCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-controls="interest-groups-panel"
                    className={`interest-category-tab ${isActive ? "selected" : ""}`.trim()}
                    onClick={() => setActiveCategory(category)}
                  >
                    {category}
                  </button>
                );
              })}
            </div>

            <div className="field">
              <label htmlFor="interest-search">Tìm sở thích</label>
              <div className="interest-search-wrap">
                <Search
                  size={18}
                  className="interest-search-icon"
                  aria-hidden="true"
                />
                <input
                  id="interest-search"
                  className="interest-search-input"
                  type="search"
                  value={interestQuery}
                  onChange={(e) => setInterestQuery(e.target.value)}
                  placeholder="Tìm kiếm sở thích..."
                />
                {interestQuery && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="interest-search-clear"
                    aria-label="Xóa từ khóa tìm kiếm sở thích"
                    onClick={() => setInterestQuery("")}
                  >
                    <X size={16} aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>

            {filteredGroups.length > 0 ? (
              <div
                id="interest-groups-panel"
                role="tabpanel"
                aria-label="Danh sách sở thích"
                className="interest-groups"
              >
                {filteredGroups.map((group) => (
                  <div key={group.title}>
                    <h3 className="interest-group-title">{group.title}</h3>
                    <Tags
                      items={[...group.items]}
                      variant="selectable"
                      selected={draft.interests}
                      onToggle={toggleInterest}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div
                id="interest-groups-panel"
                role="tabpanel"
                aria-label="Danh sách sở thích"
                className="interest-empty"
              >
                <span>Không tìm thấy sở thích phù hợp với “{interestQuery}”.</span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setInterestQuery("");
                    setActiveCategory("Tất cả");
                  }}
                >
                  Xóa bộ lọc
                </Button>
              </div>
            )}
          </section>

          <section className="panel profile-panel">
            <div className="profile-section-head">
              <span className="profile-step-badge">04</span>
              <div className="profile-section-copy">
                <h2>Tiêu chí tìm kiếm</h2>
                <p>Thiết lập độ tuổi và khoa phù hợp với mong muốn của bạn.</p>
              </div>
            </div>

            <div className="form-grid">
              <Field
                label="Tuổi tối thiểu"
                type="number"
                min={18}
                max={100}
                value={draft.preferences.minAge}
                onChange={(e) =>
                  set("preferences", {
                    ...draft.preferences,
                    minAge: Number(e.target.value),
                  })
                }
              />
              <Field
                label="Tuổi tối đa"
                type="number"
                min={18}
                max={100}
                value={draft.preferences.maxAge}
                onChange={(e) =>
                  set("preferences", {
                    ...draft.preferences,
                    maxAge: Number(e.target.value),
                  })
                }
              />
              <SelectField
                label="Giới tính muốn gặp"
                value={draft.preferences.preferredGender}
                onChange={(e) =>
                  set("preferences", {
                    ...draft.preferences,
                    preferredGender: e.target.value,
                  })
                }
              >
                <option value="">Tất cả</option>
                <option>Nam</option>
                <option>Nữ</option>
                <option>Khác</option>
              </SelectField>
              <SelectField
                label="Khoa muốn gặp"
                value={draft.preferences.preferredFaculty}
                onChange={(e) =>
                  set("preferences", {
                    ...draft.preferences,
                    preferredFaculty: e.target.value,
                  })
                }
              >
                <option value="">Tất cả các khoa</option>
                {faculties.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </SelectField>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={draft.preferences.verifiedOnly}
                onChange={(e) =>
                  set("preferences", {
                    ...draft.preferences,
                    verifiedOnly: e.target.checked,
                  })
                }
              />
              Chỉ hồ sơ đã xác thực
            </label>

            {errors.preferences && (
              <p role="alert" className="error">
                {errors.preferences}
              </p>
            )}
          </section>

          <div className="profile-form-footer">
            <p className="profile-privacy-note">
              Chỉ những thông tin bạn chọn công khai mới hiển thị trên hồ sơ.
            </p>
            {saved && (
              <span className="profile-saved-pill" role="status">
                <CheckCircle2 size={15} aria-hidden="true" />
                Đã lưu thành công
              </span>
            )}
          </div>
        </form>

        <aside className="profile-preview">
          <section
            className="panel profile-privacy-card"
            aria-labelledby="privacy-card-title"
          >
            <h2 id="privacy-card-title">Quyền riêng tư</h2>
            <ToggleSwitch
              checked={!!draft.hidden}
              onChange={handleToggleHiddenImmediate}
              label="Tạm ẩn hồ sơ"
            />
            <p className="profile-privacy-caption">
              Có hiệu lực ngay lập tức. Khi bật, hồ sơ của bạn sẽ tạm ẩn khỏi
              mục Khám phá.
            </p>
          </section>

          <section className="panel completion-panel">
            <span className="eyebrow">SẴN SÀNG ĐỂ KẾT NỐI</span>
            <div className="completion-number">
              {progress}
              <span>%</span>
              <ImagePlus size={24} aria-hidden="true" />
            </div>
            <progress
              value={progress}
              max={100}
              aria-label="Tiến độ thiết lập hồ sơ"
            />
            <p>
              {progress === 100
                ? "Hồ sơ đã sẵn sàng. Hãy để một kết nối mới tìm thấy bạn!"
                : "Thêm vài điều về bạn để hồ sơ trọn vẹn hơn."}
            </p>
            <div className="completion-steps">
              {[
                "Họ tên và ngày sinh",
                "Thông tin sinh viên",
                "Giới thiệu bản thân",
                "Sở thích",
                "Mong muốn kết nối",
              ].map((label, i) => (
                <div
                  className={`completion-step ${steps[i] ? "done" : ""}`.trim()}
                  key={label}
                >
                  <CheckCircle2 size={16} aria-hidden="true" />
                  <span>{label}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="panel preview-card">
            <span className="eyebrow">XEM TRƯỚC HỒ SƠ</span>
            <div className="preview-photo-wrap">
              <img
                src={draft.avatar}
                alt={`Ảnh đại diện của ${draft.fullName || "bạn"}`}
              />
              {draft.hidden && (
                <StatusBadge
                  status="pending"
                  label="Đang tạm ẩn"
                  className="preview-hidden-chip"
                />
              )}
            </div>
            <div className="preview-identity">
              <h2>
                <span>
                  {draft.fullName || "Tên hiển thị"},{" "}
                  {ageAt(draft.birthDate) || "—"}
                </span>
                <VerifiedBadge size="sm" />
              </h2>
              <p>
                {draft.faculty || "Chưa chọn khoa"}
                {draft.cohort ? ` · K${draft.cohort}` : ""}
                {visibility.sexualOrientation && draft.sexualOrientation
                  ? ` · ${draft.sexualOrientation}`
                  : ""}
              </p>
            </div>
            {visibility.bio && draft.bio.trim() && (
              <p className="preview-bio">{draft.bio}</p>
            )}
            {visibility.interests && draft.interests.length > 0 && (
              <Tags items={draft.interests} />
            )}
            <span className="preview-goal">
              <Heart size={15} aria-hidden="true" />
              {visibility.connectionGoal
                ? draft.connectionGoal || "Chưa chọn định hướng"
                : "Đang ẩn định hướng kết nối"}
            </span>
          </section>
        </aside>
      </div>

      <section className="panel mobile-account-controls">
        <h2>Tài khoản</h2>
        <p>Quản lý phiên đăng nhập trên thiết bị này.</p>
        <div className="account-control-buttons">
          <Button
            variant="secondary"
            leftIcon={<LogOut size={16} />}
            onClick={() => {
              update((s) => ({ ...s, session: false }));
              navigate("/login");
            }}
          >
            Đăng xuất
          </Button>
        </div>
      </section>

      {pickerSlot !== null && (
        <Modal
          title={
            pickerSlot < photos.length
              ? `Thay đổi ảnh ${pickerSlot + 1}`
              : `Thêm ảnh vào vị trí ${pickerSlot + 1}`
          }
          description="Chọn ảnh từ bộ sưu tập mẫu để cập nhật hồ sơ của bạn."
          onClose={() => setPickerSlot(null)}
        >
          <div className="avatar-picker-grid">
            {avatars.map((avatarUrl, index) => {
              const isChosen = photos[pickerSlot]?.url === avatarUrl;
              return (
                <button
                  key={avatarUrl}
                  type="button"
                  aria-label={`Chọn ảnh mẫu ${index + 1}`}
                  aria-pressed={isChosen}
                  className={`avatar-picker-option ${isChosen ? "chosen" : ""}`.trim()}
                  onClick={() => handleSelectAvatar(avatarUrl)}
                >
                  <img src={avatarUrl} alt="" />
                  <span>Ảnh mẫu {index + 1}</span>
                </button>
              );
            })}
          </div>
          {pickerSlot > 0 && (
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={pendingOnPick}
                onChange={(e) => setPendingOnPick(e.target.checked)}
              />
              Đánh dấu ảnh ở trạng thái Chờ kiểm duyệt
            </label>
          )}
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setPickerSlot(null)}>
              Đóng
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
