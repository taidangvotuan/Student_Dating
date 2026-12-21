import {
  BadgeCheck,
  CalendarDays,
  Eye,
  EyeOff,
  GraduationCap,
  Mail,
  Search,
  Target,
  UserRound,
} from "lucide-react";
import { useCallback, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { z } from "zod";
import { Button, Field, SelectField } from "../components/ui";
import {
  acknowledgement,
  errorText,
  interestList,
  payload,
  profileResponse,
} from "./api";
import { AssetImage } from "./AssetImage";
import { LoadFeedback } from "./Feedback";
import { usePilot } from "./PilotProvider";
import { useResource } from "./useResource";

type ProfileData = z.infer<typeof profileResponse>;
const uploadResponse = payload(
  z.object({
    bucket: z.string(),
    path: z.string(),
    token: z.string(),
    assetId: z.string(),
  }),
);
const privacyLabels = {
  age: "Tuổi",
  gender: "Giới tính",
  faculty: "Khoa",
  cohort: "Khóa",
  interests: "Sở thích",
  connectionGoal: "Mục tiêu kết nối",
};

const revisionLabels: Record<string, string> = {
  CHO_DUYET: "Đang chờ duyệt",
  PENDING: "Đang chờ duyệt",
  DA_DUYET: "Đã duyệt",
  APPROVED: "Đã duyệt",
  TU_CHOI: "Cần chỉnh sửa lại",
  REJECTED: "Cần chỉnh sửa lại",
};

const pilotFolioStyles = `
  .pilot-folio-sheet {
    background: #fffdf9;
    border: 1px solid #dfd8cd;
    border-radius: 14px;
    padding: clamp(20px, 3vw, 30px);
    box-shadow: 0 12px 32px rgba(28, 34, 26, 0.045);
  }
  .pilot-folio-subhead {
    margin: 0;
    font-family: var(--font-ui);
    font-size: var(--type-section, 20px);
    font-weight: 600;
    letter-spacing: -0.015em;
    line-height: 1.2;
    color: var(--ink);
  }
  .pilot-folio-chip {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 7px 13px;
    border-radius: 9px;
    border: 1px solid #dcd5c8;
    background: #faf7f1;
    color: var(--ink);
    font-size: 13.5px;
    cursor: pointer;
    user-select: none;
    transition:
      transform 150ms cubic-bezier(0.22, 1, 0.36, 1),
      background-color 160ms ease,
      border-color 160ms ease,
      box-shadow 160ms ease;
  }
  .pilot-folio-chip:hover {
    transform: translateY(-1px);
    border-color: #bfb7a8;
    background: #f4efe6;
  }
  .pilot-folio-chip:active {
    transform: scale(0.965);
  }
  .pilot-folio-chip.is-checked {
    border-color: var(--green);
    background: #eaf0e6;
    font-weight: 500;
    box-shadow: 0 2px 6px rgba(44, 52, 38, 0.08);
  }
  @media (prefers-reduced-motion: reduce) {
    .pilot-folio-scope,
    .pilot-folio-scope * {
      animation: none !important;
      transition: none !important;
    }
  }
`;

function ProfileForm({
  profile,
  interests,
  onSaved,
}: {
  profile: ProfileData;
  interests: z.infer<typeof interestList>;
  onSaved: () => void;
}) {
  const { request, storage, session } = usePilot();
  const [draft, setDraft] = useState({
    displayName: profile.displayName || profile.fullName,
    phone: profile.phone,
    gender: profile.gender,
    faculty: profile.faculty,
    cohort: profile.cohort,
    bio: profile.pendingRevision?.bio ?? profile.bio,
    connectionGoal: profile.connectionGoal,
    visibility: profile.visibility === "BI_AN" ? "BI_AN" : "CON_HOAT_DONG",
    privacy: profile.privacy,
  });
  const [selected, setSelected] = useState(
    profile.profileInterests.map(({ interest }) => interest.id),
  );
  const [hiddenInterests, setHiddenInterests] = useState(
    profile.profileInterests
      .filter((item) => !item.isVisible)
      .map((item) => item.interest.id),
  );
  const [assetId, setAssetId] = useState<string | null>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [interestFilter, setInterestFilter] = useState("");

  async function upload(file: File | undefined) {
    if (!file) return;
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 5 * 1024 * 1024
    ) {
      setError("Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MB.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const ticket = await request("/media/upload-url", uploadResponse, {
        method: "POST",
        body: { contentType: file.type },
      });
      const result = await storage
        .from(ticket.bucket)
        .uploadToSignedUrl(ticket.path, ticket.token, file, {
          contentType: file.type,
        });
      if (result.error) throw result.error;
      await request("/media/finalize", acknowledgement, {
        method: "POST",
        body: { assetId: ticket.assetId },
      });
      setAssetId(ticket.assetId);
      setNotice("Đã tải ảnh. Lưu hồ sơ để gửi kiểm duyệt.");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { bio, ...fields } = draft;
      const previous = profile.pendingRevision ?? profile.approvedRevision;
      const submitBio = !previous || bio !== previous.bio;
      await request("/profile", acknowledgement, {
        method: "PATCH",
        body: {
          ...fields,
          ...(submitBio ? { bio } : {}),
          ...(assetId !== undefined ? { avatarAssetId: assetId } : {}),
        },
      });
      setAssetId(undefined);
      try {
        await request("/profile/interests", acknowledgement, {
          method: "PUT",
          body: {
            interestIds: selected,
            hiddenInterestIds: hiddenInterests.filter((id) =>
              selected.includes(id),
            ),
          },
        });
      } catch (err) {
        setError(
          `Thông tin hồ sơ đã lưu. Sở thích chưa được lưu. ${errorText(err)}`,
        );
        return;
      }
      setNotice(
        submitBio || assetId !== undefined
          ? "Đã lưu hồ sơ. Nội dung mới đang chờ kiểm duyệt viên xem xét."
          : "Đã lưu hồ sơ.",
      );
      onSaved();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const sectionStyle = {
    borderTop: "1px solid #e6e0d5",
    paddingTop: "24px",
    display: "grid",
    gap: "16px",
    minWidth: 0,
  } as const;

  const gridStyle = {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 210px), 1fr))",
    gap: "14px 16px",
    minWidth: 0,
  } as const;

  const selectedInterests = interests.filter((item) =>
    selected.includes(item.id),
  );
  const query = interestFilter.trim().toLowerCase();
  const catalog = query
    ? interests.filter((item) => item.name.toLowerCase().includes(query))
    : interests;
  const age = ageFrom(profile.birthDate);
  const previewAvatar =
    assetId ??
    (profile.pendingRevision?.avatarModerationHidden
      ? null
      : profile.pendingRevision?.avatarAssetId) ??
    (profile.approvedRevision?.avatarModerationHidden
      ? null
      : profile.approvedRevision?.avatarAssetId);
  const previewMeta = [
    draft.privacy.faculty && draft.faculty,
    draft.privacy.cohort && draft.cohort && `Khóa ${draft.cohort}`,
  ].filter(Boolean);

  return (
    <div className="pilot-folio-scope pilot-profile-layout">
      <style>{pilotFolioStyles}</style>
      <form
        className="pilot-form pilot-profile-form pilot-folio-sheet"
        onSubmit={save}
        style={{ gap: "28px" }}
      >
        <section style={{ display: "grid", gap: "16px", minWidth: 0 }}>
          <div>
            <h2 className="pilot-folio-subhead">Hồ sơ hiển thị</h2>
            <p className="muted pilot-folio-note">
              Kiểm duyệt viên sẽ xem xét ảnh đại diện và phần giới thiệu mới
              trước khi công khai. Hệ thống AI kiểm duyệt (có thể do bên thứ ba
              như Google cung cấp) có thể phân tích trước nội dung này.
            </p>
          </div>

          <div className="pilot-avatar-panel">
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "16px",
                alignItems: "center",
              }}
            >
              {profile.approvedRevision?.avatarModerationHidden ? (
                <p role="status" className="muted">
                  Kiểm duyệt viên đã ẩn ảnh đại diện. Bạn có thể gửi ảnh mới để
                  được duyệt.
                </p>
              ) : (
                <AssetImage
                  id={profile.approvedRevision?.avatarAssetId}
                  alt="Ảnh đại diện đã duyệt"
                />
              )}
              {assetId && <AssetImage id={assetId} alt="Ảnh vừa tải lên" />}
              {profile.pendingRevision?.avatarAssetId &&
                !profile.pendingRevision.avatarModerationHidden &&
                assetId === undefined && (
                  <AssetImage
                    id={profile.pendingRevision.avatarAssetId}
                    alt="Ảnh trong bản chỉnh sửa gần nhất"
                  />
                )}
              <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                <Field
                  label="Ảnh đại diện mới"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={busy}
                  onChange={(e) => void upload(e.target.files?.[0])}
                  hint="JPG, PNG hoặc WebP, tối đa 5 MB."
                />
              </div>
            </div>

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px 12px",
              }}
            >
              {profile.pendingRevision ? (
                <p role="status" className="pilot-folio-note">
                  Bản cập nhật #{profile.pendingRevision.version}:{" "}
                  {revisionLabels[profile.pendingRevision.status] ??
                    profile.pendingRevision.status}
                  {profile.pendingRevision.status === "PENDING" &&
                    profile.pendingRevision.aiStatus === "PENDING" &&
                    " (Hệ thống đang kiểm tra tự động...)"}
                  {profile.pendingRevision.reviewedByAi && " (AI)"}
                  {profile.pendingRevision.reason &&
                    ` — ${profile.pendingRevision.reason}`}
                </p>
              ) : (
                <span />
              )}
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  setAssetId(null);
                  setNotice(
                    "Ảnh sẽ được gỡ sau khi duyệt. Nhấn Lưu hồ sơ để xác nhận.",
                  );
                }}
              >
                Gỡ ảnh đại diện
              </Button>
            </div>
          </div>

          <div style={gridStyle}>
            <Field
              label="Tên hiển thị"
              value={draft.displayName}
              onChange={(e) =>
                setDraft({ ...draft, displayName: e.target.value })
              }
              required
              maxLength={80}
            />
            <SelectField
              label="Giới tính"
              value={draft.gender}
              onChange={(e) => setDraft({ ...draft, gender: e.target.value })}
            >
              <option value="">Không chia sẻ</option>
              <option>Nam</option>
              <option>Nữ</option>
              <option>Khác</option>
            </SelectField>
            <Field
              label="Khoa / ngành"
              value={draft.faculty}
              onChange={(e) => setDraft({ ...draft, faculty: e.target.value })}
              placeholder="Ví dụ: Công nghệ Phần mềm"
              maxLength={100}
            />
            <Field
              label="Khóa"
              value={draft.cohort}
              onChange={(e) => setDraft({ ...draft, cohort: e.target.value })}
              placeholder="Ví dụ: 2023"
              maxLength={50}
            />
            <Field
              label="Mục tiêu kết nối"
              value={draft.connectionGoal}
              onChange={(e) =>
                setDraft({ ...draft, connectionGoal: e.target.value })
              }
              placeholder="Bạn bè, tìm hiểu nghiêm túc…"
              maxLength={100}
            />
            <Field
              label="Số điện thoại riêng tư"
              type="tel"
              value={draft.phone}
              onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
              maxLength={30}
              hint="Chỉ dùng nội bộ, không hiển thị công khai."
            />
          </div>

          <label className="field">
            Giới thiệu bản thân
            <textarea
              value={draft.bio}
              onChange={(e) => setDraft({ ...draft, bio: e.target.value })}
              rows={4}
              maxLength={2000}
              placeholder="Viết đôi dòng tự nhiên về bạn…"
            />
          </label>
        </section>

        <section style={sectionStyle}>
          <div className="pilot-folio-row">
            <h2 className="pilot-folio-subhead">Sở thích</h2>
            <span className="muted pilot-folio-note">
              Đã chọn {selected.length}/20
            </span>
          </div>
          {selectedInterests.length > 0 && (
            <ul
              className="pilot-selected-interests"
              aria-label="Sở thích đã chọn"
            >
              {selectedInterests.map(({ id, name }) => {
                const isHidden = hiddenInterests.includes(id);
                return (
                  <li key={id} data-hidden={isHidden || undefined}>
                    <span>{name}</span>
                    <button
                      type="button"
                      aria-pressed={isHidden}
                      aria-label={isHidden ? `Hiện ${name}` : `Ẩn ${name}`}
                      title={
                        isHidden ? "Đang ẩn trên hồ sơ" : "Đang hiện trên hồ sơ"
                      }
                      onClick={() =>
                        setHiddenInterests(
                          isHidden
                            ? hiddenInterests.filter((value) => value !== id)
                            : [...hiddenInterests, id],
                        )
                      }
                    >
                      {isHidden ? (
                        <EyeOff size={15} aria-hidden="true" />
                      ) : (
                        <Eye size={15} aria-hidden="true" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <fieldset style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
            <legend className="sr-only">Chọn sở thích</legend>
            <label className="pilot-interest-search">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                aria-label="Lọc sở thích"
                placeholder="Tìm sở thích…"
                value={interestFilter}
                onChange={(e) => setInterestFilter(e.target.value)}
              />
            </label>
            <div className="pilot-interests" style={{ gap: "8px" }}>
              {catalog.map(({ id, name }) => {
                const isChecked = selected.includes(id);
                return (
                  <label
                    key={id}
                    className={`pilot-folio-chip ${isChecked ? "is-checked" : ""}`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      disabled={selected.length >= 20 && !isChecked}
                      style={{ accentColor: "var(--green)", margin: 0 }}
                      onChange={(e) =>
                        setSelected(
                          e.target.checked
                            ? [...selected, id]
                            : selected.filter((value) => value !== id),
                        )
                      }
                    />
                    {name}
                  </label>
                );
              })}
              {catalog.length === 0 && (
                <p className="muted pilot-folio-note">
                  Không có sở thích nào khớp “{interestFilter}”.
                </p>
              )}
            </div>
          </fieldset>
        </section>

        <section style={sectionStyle}>
          <fieldset style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
            <legend
              className="pilot-folio-subhead"
              style={{ marginBottom: "12px", padding: 0 }}
            >
              Quyền riêng tư & hiển thị
            </legend>
            <div className="pilot-interests" style={{ gap: "8px" }}>
              {(
                Object.keys(privacyLabels) as Array<keyof typeof privacyLabels>
              ).map((key) => {
                const visible = draft.privacy[key];
                return (
                  <label
                    key={key}
                    className={`pilot-folio-chip ${visible ? "is-checked" : ""}`}
                  >
                    <input
                      type="checkbox"
                      checked={visible}
                      style={{ accentColor: "var(--green)", margin: 0 }}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          privacy: {
                            ...draft.privacy,
                            [key]: e.target.checked,
                          },
                        })
                      }
                    />
                    {privacyLabels[key]}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <label className="checkbox-row" style={{ marginTop: "4px" }}>
            <input
              type="checkbox"
              checked={draft.visibility === "BI_AN"}
              style={{ accentColor: "var(--green)" }}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  visibility: e.target.checked ? "BI_AN" : "CON_HOAT_DONG",
                })
              }
            />
            Ẩn hồ sơ khỏi Khám phá
          </label>
        </section>

        {error && (
          <p role="alert" className="error" style={{ margin: 0 }}>
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="pilot-folio-success">
            {notice}
          </p>
        )}

        <div
          className="pilot-inline-actions"
          style={{
            borderTop: "1px solid var(--line)",
            paddingTop: "18px",
            justifyContent: "space-between",
          }}
        >
          <Button type="submit" disabled={busy}>
            Lưu hồ sơ
          </Button>
          <Link to="/settings" className="pilot-folio-link">
            Cài đặt tài khoản & danh sách chặn
          </Link>
        </div>
      </form>

      <aside
        className="pilot-profile-aside"
        aria-label="Xem trước và tài khoản"
      >
        <section className="pilot-folio-sheet pilot-profile-preview">
          <h2 className="pilot-folio-subhead">Người khác sẽ thấy</h2>
          <div className="pilot-preview-card">
            <div className="pilot-preview-photo">
              {previewAvatar ? (
                <AssetImage id={previewAvatar} alt="" />
              ) : (
                <UserRound size={56} aria-hidden="true" />
              )}
            </div>
            <div className="pilot-preview-body">
              <p className="pilot-preview-name">
                {draft.displayName || "Tên hiển thị"}
                {draft.privacy.age && age !== null && <span>, {age}</span>}
                <BadgeCheck
                  size={18}
                  aria-label="Đã xác thực email sinh viên"
                  role="img"
                />
              </p>
              {previewMeta.length > 0 && (
                <p className="pilot-preview-meta">
                  <GraduationCap size={15} aria-hidden="true" />
                  {previewMeta.join(" · ")}
                </p>
              )}
              {draft.privacy.connectionGoal && draft.connectionGoal && (
                <p className="pilot-preview-meta">
                  <Target size={15} aria-hidden="true" />
                  {draft.connectionGoal}
                </p>
              )}
              {draft.privacy.interests && (
                <ul className="pilot-preview-tags">
                  {selectedInterests
                    .filter((item) => !hiddenInterests.includes(item.id))
                    .slice(0, 6)
                    .map((item) => (
                      <li key={item.id}>{item.name}</li>
                    ))}
                </ul>
              )}
            </div>
          </div>
          <p className="muted pilot-folio-note">
            Ảnh và giới thiệu mới chỉ hiện sau khi được duyệt.
          </p>
        </section>

        <section className="pilot-folio-sheet pilot-account-facts">
          <h2 className="pilot-folio-subhead">Tài khoản</h2>
          <dl>
            <div>
              <dt>
                <UserRound size={16} aria-hidden="true" /> Họ và tên
              </dt>
              <dd>{profile.fullName}</dd>
            </div>
            <div>
              <dt>
                <Mail size={16} aria-hidden="true" /> Email sinh viên
              </dt>
              <dd>
                {session?.user.email}
                <span className="pilot-verified-pill">
                  <BadgeCheck size={14} aria-hidden="true" /> Đã xác thực
                </span>
              </dd>
            </div>
            <div>
              <dt>
                <CalendarDays size={16} aria-hidden="true" /> Ngày sinh
              </dt>
              <dd>{formatDate(profile.birthDate)}</dd>
            </div>
          </dl>
          <p className="muted pilot-folio-note">
            Họ tên, email và ngày sinh chỉ dùng để xác thực, không hiển thị cho
            người khác và không được dùng để lập danh sách người tham gia.
          </p>
        </section>
      </aside>
    </div>
  );
}

function ageFrom(birthDate: string): number | null {
  const born = new Date(`${birthDate.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(born.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - born.getFullYear();
  const beforeBirthday =
    today.getMonth() < born.getMonth() ||
    (today.getMonth() === born.getMonth() && today.getDate() < born.getDate());
  if (beforeBirthday) age -= 1;
  return age;
}

function formatDate(value: string): string {
  const [year, month, day] = value.slice(0, 10).split("-");
  return year && month && day ? `${day}/${month}/${year}` : value;
}

export function Profile() {
  const { request } = usePilot();
  const load = useCallback(
    async (signal: AbortSignal) => {
      const [profile, interests] = await Promise.all([
        request("/profile", profileResponse, { signal }),
        request("/profile/interests", interestList, { signal }),
      ]);
      return { profile, interests };
    },
    [request],
  );
  const resource = useResource(load);
  return (
    <>
      <div className="page-heading">
        <h1>Hồ sơ của tôi</h1>
      </div>
      <LoadFeedback
        {...resource}
        loading={resource.loading && !resource.data}
      />
      {resource.data && (
        <ProfileForm {...resource.data} onSaved={resource.retry} />
      )}
    </>
  );
}
