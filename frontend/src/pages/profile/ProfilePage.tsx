import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { Check } from "lucide-react";
import { useDemo } from "../../app/DemoProvider";
import { avatars, faculties, interests } from "../../mocks/data";
import { Button, Field, SelectField, Tags } from "../../components/ui";
import { birthDateError } from "../../services/auth";
import { ageAt, profileSchema, type Profile } from "../../services/models";
import DemoControls from "../../components/DemoControls";

const folioStyles = `
  .folio-sheet {
    background: #fffdf9;
    border: 1px solid #dfd8cd;
    border-radius: 14px;
    padding: clamp(20px, 3vw, 30px);
    box-shadow: 0 12px 32px rgba(28, 34, 26, 0.045);
  }
  .folio-subhead {
    margin: 0;
    font-family: var(--font-display);
    font-size: 22px;
    font-weight: 600;
    letter-spacing: -0.015em;
    line-height: 1.2;
    color: var(--ink);
  }
  .folio-avatar-main {
    width: 84px;
    height: 84px;
    border-radius: 12px;
    object-fit: cover;
    border: 1px solid rgba(21, 22, 21, 0.1);
    box-shadow: 0 6px 18px rgba(28, 34, 26, 0.1);
    transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .folio-avatar-btn {
    padding: 3px;
    border: 2px solid transparent;
    border-radius: 50%;
    background: transparent;
    transition:
      transform 170ms cubic-bezier(0.22, 1, 0.36, 1),
      border-color 160ms ease,
      box-shadow 160ms ease;
  }
  .folio-avatar-btn:hover {
    transform: translateY(-2px) scale(1.05);
    border-color: #c7c0b3;
  }
  .folio-avatar-btn:active {
    transform: scale(0.95);
  }
  .folio-avatar-btn.chosen {
    border-color: var(--brand-green);
    box-shadow: 0 0 0 3px rgba(23, 107, 91, 0.16);
  }
  .folio-chip.tag.selectable {
    border-radius: 9px;
    padding: 7px 13px;
    font-size: 13.5px;
    border: 1px solid #dcd5c8;
    background: #faf7f1;
    color: var(--ink);
    transition:
      transform 150ms cubic-bezier(0.22, 1, 0.36, 1),
      background-color 160ms ease,
      border-color 160ms ease,
      box-shadow 160ms ease;
  }
  .folio-chip.tag.selectable:hover {
    transform: translateY(-1px);
    border-color: #bfb7a8;
    background: #f4efe6;
  }
  .folio-chip.tag.selectable:active {
    transform: scale(0.965);
  }
  .folio-chip.tag.selectable.selected {
    background: #eaf0e6;
    border-color: var(--green);
    color: var(--ink);
    font-weight: 500;
    box-shadow: 0 2px 6px rgba(44, 52, 38, 0.08);
  }
  .folio-preview-card {
    border: 1px solid #dfd8cd;
    border-radius: 14px;
    overflow: hidden;
    background: #fffdf9;
    box-shadow: 0 14px 36px rgba(28, 34, 26, 0.065);
  }
  .folio-preview-portrait {
    overflow: hidden;
    border-radius: 10px;
    margin-bottom: 16px;
    background: #f2ece2;
  }
  .folio-preview-portrait img {
    width: 100%;
    aspect-ratio: 4 / 5;
    object-fit: cover;
    transition: transform 420ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .folio-preview-card:hover .folio-preview-portrait img {
    transform: scale(1.025);
  }
  @media (min-width: 801px) {
    .folio-preview-sticky {
      position: sticky;
      top: 24px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .folio-scope,
    .folio-scope * {
      animation: none !important;
      transition: none !important;
    }
  }
`;

export default function ProfilePage() {
  const { state, update, notify } = useDemo();
  const [search] = useSearchParams();
  const [draft, setDraft] = useState<Profile>(() =>
    structuredClone(state.profile),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  function set<K extends keyof Profile>(key: K, value: Profile[K]) {
    setDraft((s) => ({ ...s, [key]: value }));
    setSaved(false);
    setErrors((s) => ({ ...s, [key]: "" }));
  }

  function save(event: FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    const dateError = birthDateError(draft.birthDate);
    if (dateError) next.birthDate = dateError;
    if (draft.fullName.trim().length < 2)
      next.fullName = "Vui lòng nhập họ tên có ít nhất 2 ký tự.";
    if (!/^\d{4}$/.test(draft.cohort) && draft.cohort)
      next.cohort = "Khóa học cần có 4 chữ số.";
    const result = profileSchema.safeParse(draft);
    if (!result.success)
      for (const issue of result.error.issues)
        next[String(issue.path[0])] =
          issue.path[0] === "preferences"
            ? "Độ tuổi cần từ 18 đến 100 và tuổi tối thiểu không lớn hơn tối đa."
            : "Vui lòng kiểm tra lại thông tin.";
    setErrors(next);
    if (Object.keys(next).length || !result.success) return;
    update((s) => ({ ...s, profile: result.data }));
    setSaved(true);
    notify("Đã lưu hồ sơ của bạn.");
  }

  const sectionStyle = {
    borderTop: "1px solid #e6e0d5",
    paddingTop: "24px",
    display: "grid",
    gap: "18px",
  } as const;

  return (
    <div className="folio-scope">
      <style>{folioStyles}</style>
      <div className="page-heading">
        <div>
          <h1>{search.has("setup") ? "Thiết lập hồ sơ" : "Hồ sơ của tôi"}</h1>
        </div>
      </div>
      <div className="profile-layout" style={{ alignItems: "start" }}>
        <form
          className="profile-form folio-sheet"
          noValidate
          onSubmit={save}
          style={{ gap: "28px" }}
        >
          <section style={{ display: "grid", gap: "18px" }}>
            <div>
              <h2 className="folio-subhead">Thông tin cá nhân</h2>
              <p
                className="muted"
                style={{ margin: "4px 0 0", fontSize: "13px" }}
              >
                Chân dung và thông tin trường lớp hiển thị trên thẻ giới thiệu
                của bạn.
              </p>
            </div>
            <div
              className="avatar-editor"
              style={{
                paddingBottom: "22px",
                marginBottom: 0,
                borderBottom: "1px solid #ebe5da",
              }}
            >
              <img
                className="profile-avatar folio-avatar-main"
                src={draft.avatar}
                alt="Ảnh đại diện đã chọn"
              />
              <div>
                <h3 style={{ margin: 0, fontSize: "14px", fontWeight: 600 }}>
                  Ảnh đại diện
                </h3>
                <p
                  className="muted"
                  style={{ margin: "4px 0 10px", fontSize: "13px" }}
                >
                  Chọn một chân dung minh họa cho phiên dùng thử.
                </p>
                <div className="avatar-options" style={{ flexWrap: "wrap" }}>
                  {avatars.map((avatar, index) => (
                    <button
                      type="button"
                      key={avatar}
                      aria-label={`Chọn ảnh mẫu ${index + 1}`}
                      aria-pressed={draft.avatar === avatar}
                      className={`folio-avatar-btn ${draft.avatar === avatar ? "chosen" : ""}`}
                      onClick={() => set("avatar", avatar)}
                    >
                      <img src={avatar} alt="" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="form-grid">
              <Field
                label="Họ và tên"
                required
                value={draft.fullName}
                maxLength={80}
                error={errors.fullName}
                onChange={(e) => set("fullName", e.target.value)}
              />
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
              <SelectField
                label="Khoa"
                value={draft.faculty}
                onChange={(e) => set("faculty", e.target.value)}
              >
                <option value="">Chọn khoa</option>
                {faculties.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </SelectField>
              <Field
                label="Khóa học"
                value={draft.cohort}
                error={errors.cohort}
                placeholder="2024"
                maxLength={4}
                inputMode="numeric"
                onChange={(e) => set("cohort", e.target.value)}
              />
              <Field label="Email sinh viên" value={draft.email} readOnly />
            </div>
          </section>

          <section style={sectionStyle}>
            <div>
              <h2 className="folio-subhead">Đôi nét về bạn</h2>
              <p
                className="muted"
                style={{ margin: "4px 0 0", fontSize: "13px" }}
              >
                Một lời giới thiệu chân thật giúp cuộc trò chuyện đầu tiên tự
                nhiên hơn.
              </p>
            </div>
            <div className="field">
              <label htmlFor="bio">Giới thiệu bản thân</label>
              <textarea
                id="bio"
                rows={4}
                maxLength={500}
                value={draft.bio}
                onChange={(e) => set("bio", e.target.value)}
                placeholder="Viết vài dòng tự nhiên về nhịp sống, môn học hoặc thói quen cuối tuần của bạn…"
              />
              <small
                className="muted"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {draft.bio.length}/500
              </small>
            </div>
            <fieldset
              className="interest-fieldset"
              style={{ border: 0, margin: 0, padding: 0 }}
            >
              <legend
                style={{
                  fontSize: "14px",
                  fontWeight: 500,
                  marginBottom: "10px",
                  padding: 0,
                }}
              >
                Sở thích
              </legend>
              <div className="tags" style={{ gap: "8px" }}>
                {interests.map((interest) => {
                  const active = draft.interests.includes(interest);
                  return (
                    <button
                      type="button"
                      className={`tag selectable folio-chip ${active ? "selected" : ""}`}
                      key={interest}
                      aria-pressed={active}
                      onClick={() =>
                        set(
                          "interests",
                          active
                            ? draft.interests.filter(
                                (item) => item !== interest,
                              )
                            : [...draft.interests, interest],
                        )
                      }
                    >
                      {active && <Check size={14} aria-hidden="true" />}
                      {interest}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </section>

          <section style={sectionStyle}>
            <h2 className="folio-subhead">Tiêu chí gặp gỡ</h2>
            <SelectField
              label="Mong muốn kết nối"
              value={draft.connectionGoal}
              onChange={(e) => set("connectionGoal", e.target.value)}
            >
              <option>Mối quan hệ nghiêm túc</option>
              <option>Bạn bè</option>
              <option>Cùng khám phá</option>
            </SelectField>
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
              Chỉ hồ sơ đã xác thực (mô phỏng)
            </label>
            {errors.preferences && (
              <p role="alert" className="error">
                {errors.preferences}
              </p>
            )}
          </section>

          <div
            className="profile-save"
            style={{
              borderTop: "1px solid #e6e0d5",
              paddingTop: "20px",
            }}
          >
            <span className="muted" role={saved ? "status" : undefined}>
              {saved
                ? "Đã lưu thành công"
                : "Thay đổi lưu cục bộ trên trình duyệt này."}
            </span>
            <Button type="submit">Lưu hồ sơ</Button>
          </div>
        </form>

        <aside className="profile-preview folio-preview-sticky">
          <section className="folio-preview-card" style={{ padding: "18px" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: "12px",
              }}
            >
              <span
                style={{
                  fontSize: "12px",
                  fontWeight: 500,
                  color: "var(--ink-soft)",
                }}
              >
                Xem trước hồ sơ
              </span>
              <span
                aria-hidden="true"
                style={{
                  width: "7px",
                  height: "7px",
                  borderRadius: "50%",
                  background: "var(--brand-green)",
                }}
              />
            </div>
            <div className="folio-preview-portrait">
              <img src={draft.avatar} alt="Ảnh minh họa hồ sơ" />
            </div>
            <h2
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontSize: "24px",
                fontWeight: 600,
                letterSpacing: "-0.015em",
                lineHeight: 1.15,
                color: "var(--ink)",
              }}
            >
              {draft.fullName || "Tên của bạn"}, {ageAt(draft.birthDate) || "—"}
            </h2>
            <p
              style={{
                margin: "4px 0 12px",
                fontSize: "13px",
                color: "var(--ink-soft)",
              }}
            >
              {[draft.faculty, draft.cohort ? `K${draft.cohort}` : ""]
                .filter(Boolean)
                .join(" · ") || "Chưa chọn khoa"}
            </p>
            {draft.bio.trim() && (
              <p
                style={{
                  margin: "0 0 14px",
                  fontSize: "13.5px",
                  lineHeight: 1.55,
                  color: "var(--ink)",
                }}
              >
                “{draft.bio.trim()}”
              </p>
            )}
            <Tags items={draft.interests} />
            {draft.connectionGoal && (
              <p
                style={{
                  margin: "14px 0 0",
                  paddingTop: "12px",
                  borderTop: "1px solid #ebe5da",
                  fontSize: "12.5px",
                  color: "var(--ink-soft)",
                }}
              >
                Mong muốn: {draft.connectionGoal}
              </p>
            )}
          </section>
        </aside>
      </div>
      <DemoControls />
    </div>
  );
}
