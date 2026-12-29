import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { Check } from "lucide-react";
import { useDemo } from "../../app/DemoProvider";
import { avatars, cohorts, faculties, interests } from "../../mocks/data";
import {
  Button,
  DateField,
  Field,
  SelectField,
  Tags,
} from "../../components/ui";
import { birthDateError } from "../../services/auth";
import { ageAt, profileSchema, type Profile } from "../../services/models";
import {
  translateConnectionGoal,
  translateFaculty,
  translateGender,
  translateInterest,
  useI18n,
} from "../../i18n";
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
  const { locale, t } = useI18n();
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
    const dateError = birthDateError(draft.birthDate, locale);
    if (dateError) next.birthDate = dateError;
    if (draft.fullName.trim().length < 2)
      next.fullName = t("profile.demoNameMinError");
    if (!/^\d{4}$/.test(draft.cohort) && draft.cohort)
      next.cohort = t("profile.demoCohortError");
    const result = profileSchema.safeParse(draft);
    if (!result.success)
      for (const issue of result.error.issues)
        next[String(issue.path[0])] =
          issue.path[0] === "preferences"
            ? t("profile.demoAgeRangeError")
            : t("profile.demoCheckInfoError");
    setErrors(next);
    if (Object.keys(next).length || !result.success) return;
    update((s) => ({ ...s, profile: result.data }));
    setSaved(true);
    notify(t("profile.savedNotice"));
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
          <h1>
            {search.has("setup") ? t("profile.setupTitle") : t("nav.myProfile")}
          </h1>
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
              <h2 className="folio-subhead">
                {t("profile.demoPersonalHeading")}
              </h2>
              <p
                className="muted"
                style={{ margin: "4px 0 0", fontSize: "13px" }}
              >
                {t("profile.demoPersonalDesc")}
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
                alt={t("profile.demoSelectedAvatarAlt")}
              />
              <div>
                <h3 style={{ margin: 0, fontSize: "14px", fontWeight: 600 }}>
                  {t("profile.demoAvatarHeading")}
                </h3>
                <p
                  className="muted"
                  style={{ margin: "4px 0 10px", fontSize: "13px" }}
                >
                  {t("profile.demoAvatarDesc")}
                </p>
                <div className="avatar-options" style={{ flexWrap: "wrap" }}>
                  {avatars.map((avatar, index) => (
                    <button
                      type="button"
                      key={avatar}
                      aria-label={t("profile.demoChooseAvatarAria", {
                        index: index + 1,
                      })}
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
                label={t("common.fullName")}
                required
                value={draft.fullName}
                maxLength={80}
                error={errors.fullName}
                onChange={(e) => set("fullName", e.target.value)}
              />
              <DateField
                label={t("common.birthDate")}
                required
                value={draft.birthDate}
                error={errors.birthDate}
                onChange={(value) => set("birthDate", value)}
              />
              <SelectField
                label={t("common.gender")}
                value={draft.gender}
                onChange={(e) => set("gender", e.target.value)}
              >
                <option value="">{t("profile.genderNotShared")}</option>
                <option value="Nam">{translateGender("Nam", locale)}</option>
                <option value="Nữ">{translateGender("Nữ", locale)}</option>
                <option value="Khác">{translateGender("Khác", locale)}</option>
              </SelectField>
              <SelectField
                label={t("common.faculty")}
                value={draft.faculty}
                onChange={(e) => set("faculty", e.target.value)}
              >
                <option value="">{t("common.faculty")}</option>
                {faculties.map((item) => (
                  <option key={item} value={item}>
                    {translateFaculty(item, locale)}
                  </option>
                ))}
              </SelectField>
              <Field
                label={t("common.cohortLabel")}
                value={draft.cohort}
                error={errors.cohort}
                placeholder="2024"
                maxLength={4}
                inputMode="numeric"
                onChange={(e) => set("cohort", e.target.value)}
              />
              <Field
                label={t("common.studentEmail")}
                value={draft.email}
                readOnly
              />
              <Field
                label={t("profile.schoolDomain")}
                value={draft.email.split("@")[1]?.toLowerCase() ?? ""}
                readOnly
              />
            </div>
          </section>

          <section style={sectionStyle}>
            <div>
              <h2 className="folio-subhead">{t("profile.demoAboutHeading")}</h2>
              <p
                className="muted"
                style={{ margin: "4px 0 0", fontSize: "13px" }}
              >
                {t("profile.demoAboutDesc")}
              </p>
            </div>
            <div className="field">
              <label htmlFor="bio">{t("profile.bioLabel")}</label>
              <textarea
                id="bio"
                rows={4}
                maxLength={500}
                value={draft.bio}
                onChange={(e) => set("bio", e.target.value)}
                placeholder={t("profile.demoBioPlaceholder")}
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
                {t("common.interests")}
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
                      {translateInterest(interest, locale)}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </section>

          <section style={sectionStyle}>
            <h2 className="folio-subhead">
              {t("profile.demoMatchingHeading")}
            </h2>
            <SelectField
              label={t("common.connectionGoal")}
              value={draft.connectionGoal}
              onChange={(e) => set("connectionGoal", e.target.value)}
            >
              <option value="Mối quan hệ nghiêm túc">
                {translateConnectionGoal("Mối quan hệ nghiêm túc", locale)}
              </option>
              <option value="Bạn bè">
                {translateConnectionGoal("Bạn bè", locale)}
              </option>
              <option value="Cùng khám phá">
                {translateConnectionGoal("Cùng khám phá", locale)}
              </option>
            </SelectField>
            <div className="form-grid">
              <Field
                label={t("discovery.minAge")}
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
                label={t("discovery.maxAge")}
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
                label={t("discovery.preferredGender")}
                value={draft.preferences.preferredGender}
                onChange={(e) =>
                  set("preferences", {
                    ...draft.preferences,
                    preferredGender: e.target.value,
                  })
                }
              >
                <option value="">{t("common.all")}</option>
                <option value="Nam">{translateGender("Nam", locale)}</option>
                <option value="Nữ">{translateGender("Nữ", locale)}</option>
                <option value="Khác">{translateGender("Khác", locale)}</option>
              </SelectField>
              <SelectField
                label={t("discovery.preferredFaculty")}
                value={draft.preferences.preferredFaculty}
                onChange={(e) =>
                  set("preferences", {
                    ...draft.preferences,
                    preferredFaculty: e.target.value,
                  })
                }
              >
                <option value="">{t("demo.allFaculties")}</option>
                {faculties.map((item) => (
                  <option key={item} value={item}>
                    {translateFaculty(item, locale)}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label={t("discovery.preferredCohort")}
                value={draft.preferences.preferredCohort ?? ""}
                onChange={(e) =>
                  set("preferences", {
                    ...draft.preferences,
                    preferredCohort: e.target.value,
                  })
                }
              >
                <option value="">{t("common.all")}</option>
                {cohorts.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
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
              {t("profile.demoVerifiedOnly")}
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
                ? t("profile.demoSavedShort")
                : t("profile.demoSaveLocalHint")}
            </span>
            <Button type="submit">{t("profile.saveProfile")}</Button>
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
                {t("profile.demoPreviewHeading")}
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
              <img src={draft.avatar} alt={t("profile.demoPreviewAvatarAlt")} />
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
              {draft.fullName || t("profile.demoPreviewNameFallback")},{" "}
              {ageAt(draft.birthDate) || "—"}
            </h2>
            <p
              style={{
                margin: "4px 0 12px",
                fontSize: "13px",
                color: "var(--ink-soft)",
              }}
            >
              {[
                draft.faculty ? translateFaculty(draft.faculty, locale) : "",
                draft.cohort ? `K${draft.cohort}` : "",
              ]
                .filter(Boolean)
                .join(" · ") || t("profile.demoPreviewNoFaculty")}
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
            <Tags
              items={draft.interests.map((item) =>
                translateInterest(item, locale),
              )}
            />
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
                {t("profile.demoPreviewGoalPrefix", {
                  goal: translateConnectionGoal(draft.connectionGoal, locale),
                })}
              </p>
            )}
          </section>
        </aside>
      </div>
      <DemoControls />
    </div>
  );
}
