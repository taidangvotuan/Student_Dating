import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Check,
  CheckCircle2,
  Heart,
  ImagePlus,
  LogOut,
  Save,
  UserRound,
} from "lucide-react";
import { useDemo } from "../../app/DemoProvider";
import { avatars, faculties, interests } from "../../mocks/data";
import { Button, Field, SelectField, Tags } from "../../components/ui";
import { syncAccountProfile } from "../../services/accounts";
import { birthDateError } from "../../services/auth";
import { ageAt, profileSchema, type Profile } from "../../services/models";

export default function ProfilePage() {
  const { state, update, notify } = useDemo();
  const navigate = useNavigate();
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
    syncAccountProfile(window.localStorage, result.data);
    setSaved(true);
    notify("Đã lưu hồ sơ của bạn thành công.");
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">LÀ CHÍNH BẠN, THEO CÁCH CỦA BẠN</span>
          <h1>
            {search.has("setup") ? "Làm quen một chút nhé" : "Hồ sơ của tôi"}
            <span className="heading-dot">.</span>
          </h1>
          <p>Một hồ sơ chân thành là khởi đầu của một kết nối đẹp.</p>
        </div>
        <span className="section-chip">
          <UserRound size={16} /> Góc riêng của bạn
        </span>
      </div>
      <div className="profile-layout">
        <form className="profile-form" noValidate onSubmit={save}>
          <section className="panel">
            <div className="section-title">
              <span className="number-step">01</span>
              <h2>Thông tin cơ bản</h2>
            </div>
            <div className="avatar-editor">
              <img
                className="profile-avatar"
                src={draft.avatar}
                alt="Ảnh đại diện đã chọn"
              />
              <div>
                <h3>Chọn một phiên bản của bạn</h3>
                <p className="muted">
                  Ảnh mẫu để thử giao diện, chưa hỗ trợ tải ảnh.
                </p>
                <div className="avatar-options">
                  {avatars.map((avatar, index) => (
                    <button
                      type="button"
                      key={avatar}
                      aria-label={`Chọn ảnh mẫu ${index + 1}`}
                      aria-pressed={draft.avatar === avatar}
                      className={draft.avatar === avatar ? "chosen" : ""}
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
              <Field
                label="Email sinh viên"
                value={draft.email}
                readOnly
                hint="Email sinh viên đã đăng ký"
              />
            </div>
          </section>
          <section className="panel">
            <div className="section-title">
              <span className="number-step">02</span>
              <h2>Một chút về bạn</h2>
            </div>
            <div className="field">
              <label htmlFor="bio">Giới thiệu bản thân</label>
              <textarea
                id="bio"
                rows={4}
                maxLength={500}
                value={draft.bio}
                onChange={(e) => set("bio", e.target.value)}
                placeholder="Một điều bạn thích, một câu chuyện muốn kể…"
              />
              <small className="muted">{draft.bio.length}/500 ký tự</small>
            </div>
            <fieldset className="interest-fieldset">
              <legend>Sở thích</legend>
              <p className="muted">Những điều khiến bạn thấy vui.</p>
              <div className="tags">
                {interests.map((interest) => (
                  <button
                    type="button"
                    className={`tag selectable ${draft.interests.includes(interest) ? "selected" : ""}`}
                    key={interest}
                    aria-pressed={draft.interests.includes(interest)}
                    onClick={() =>
                      set(
                        "interests",
                        draft.interests.includes(interest)
                          ? draft.interests.filter((item) => item !== interest)
                          : [...draft.interests, interest],
                      )
                    }
                  >
                    {draft.interests.includes(interest) && <Check size={14} />}
                    {interest}
                  </button>
                ))}
              </div>
            </fieldset>
          </section>
          <section className="panel">
            <div className="section-title">
              <span className="number-step">03</span>
              <h2>Bạn đang tìm kiếm điều gì?</h2>
            </div>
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
              Chỉ hồ sơ đã xác thực
            </label>
            {errors.preferences && (
              <p role="alert" className="error">
                {errors.preferences}
              </p>
            )}
          </section>
          <div className="profile-save">
            <span className="muted">
              {saved ? (
                <>
                  <CheckCircle2 size={16} /> Đã lưu thành công
                </>
              ) : (
                "Cập nhật thông tin để tìm kết nối phù hợp hơn."
              )}
            </span>
            <Button type="submit">
              <Save size={18} /> Lưu hồ sơ
            </Button>
          </div>
        </form>
        <aside className="profile-preview">
          <section className="panel completion-panel">
            <span className="eyebrow">SẴN SÀNG ĐỂ KẾT NỐI</span>
            <div className="completion-number">
              {progress}
              <span>%</span>
              <ImagePlus size={24} />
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
            {[
              "Họ tên và ngày sinh",
              "Thông tin sinh viên",
              "Giới thiệu bản thân",
              "Sở thích",
              "Mong muốn kết nối",
            ].map((label, i) => (
              <div
                className={`completion-step ${steps[i] ? "done" : ""}`}
                key={label}
              >
                <CheckCircle2 size={16} />
                {label}
              </div>
            ))}
          </section>
          <section className="panel preview-card">
            <span className="eyebrow">XEM TRƯỚC HỒ SƠ</span>
            <img src={draft.avatar} alt={`Ảnh đại diện của ${draft.fullName}`} />
            <h2>
              {draft.fullName}, {ageAt(draft.birthDate) || "—"}
            </h2>
            <p>
              {draft.faculty} · K{draft.cohort}
            </p>
            <Tags items={draft.interests} />
            <span className="preview-goal">
              <Heart size={15} />
              {draft.connectionGoal}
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
    </>
  );
}
