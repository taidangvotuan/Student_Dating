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
  matchesInterestQuery,
  translateConnectionGoal,
  translateGender,
  translateInterest,
  translateRevisionStatus,
  useI18n,
} from "../i18n";
import {
  acknowledgement,
  errorText,
  interestList,
  payload,
  profileResponse,
} from "./api";
import { AssetImage } from "./AssetImage";
import { LoadFeedback } from "./Feedback";
import { StudyField } from "./StudyField";
import { usePilot } from "./PilotProvider";
import { useResource } from "./useResource";
import { formatDay } from "../services/dates";

type ProfileData = z.infer<typeof profileResponse>;
const uploadResponse = payload(
  z.object({
    bucket: z.string(),
    path: z.string(),
    token: z.string(),
    assetId: z.string(),
  }),
);
const privacyKeys = [
  "age",
  "gender",
  "school",
  "faculty",
  "cohort",
  "interests",
  "connectionGoal",
] as const;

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
  const { locale, t } = useI18n();
  const { request, storage, session } = usePilot();
  const previous =
    profile.pendingRevision?.status === "PENDING"
      ? profile.pendingRevision
      : profile.approvedRevision;
  const previousName =
    previous?.displayName || profile.displayName || t("common.student");
  const [draft, setDraft] = useState({
    displayName: previousName,
    phone: profile.phone,
    gender: profile.gender,
    faculty: profile.faculty,
    cohort: profile.cohort,
    bio: previous?.bio ?? profile.bio,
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
      setError(t("profile.avatarInvalid"));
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
      setNotice(t("profile.avatarUploaded"));
    } catch (err) {
      setError(errorText(err, locale));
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
      const { bio, displayName, ...fields } = draft;
      const submitName = !previous || displayName.trim() !== previousName;
      const submitBio = !previous || bio !== previous.bio;
      await request("/profile", acknowledgement, {
        method: "PATCH",
        body: {
          ...fields,
          ...(submitName ? { displayName: displayName.trim() } : {}),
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
          t("profile.savedInterestsFailed", { error: errorText(err, locale) }),
        );
        return;
      }
      setNotice(
        submitName || submitBio || assetId !== undefined
          ? t("profile.savedPendingModeration")
          : t("profile.savedNotice"),
      );
      onSaved();
    } catch (err) {
      setError(errorText(err, locale));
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
  const catalog = interestFilter.trim()
    ? interests.filter((item) =>
        matchesInterestQuery(item.name, interestFilter, locale),
      )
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
    draft.privacy.school && profile.schoolDomain,
    draft.privacy.faculty && draft.faculty,
    draft.privacy.cohort &&
      draft.cohort &&
      t("common.cohort", { cohort: draft.cohort }),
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
            <h2 className="pilot-folio-subhead">
              {t("profile.displaySection")}
            </h2>
            <p className="muted pilot-folio-note">
              {t("profile.aiDisclaimer")}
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
                  {t("profile.avatarHiddenNotice")}
                </p>
              ) : (
                <AssetImage
                  id={profile.approvedRevision?.avatarAssetId}
                  alt={t("profile.avatarLabel")}
                />
              )}
              {assetId && (
                <AssetImage id={assetId} alt={t("profile.avatarLabel")} />
              )}
              {profile.pendingRevision?.avatarAssetId &&
                !profile.pendingRevision.avatarModerationHidden &&
                assetId === undefined && (
                  <AssetImage
                    id={profile.pendingRevision.avatarAssetId}
                    alt={t("profile.avatarLabel")}
                  />
                )}
              <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                <Field
                  label={t("profile.uploadAvatar")}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={busy}
                  onChange={(e) => void upload(e.target.files?.[0])}
                  hint="JPG, PNG, WebP (≤ 5 MB)"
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
                  {t("profile.revisionLabel", {
                    version: profile.pendingRevision.version,
                  })}
                  :{" "}
                  {translateRevisionStatus(
                    profile.pendingRevision.status,
                    locale,
                  )}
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
                  setNotice(t("profile.avatarRemovedNotice"));
                }}
              >
                {t("profile.removeAvatar")}
              </Button>
            </div>
          </div>

          <div style={gridStyle}>
            <Field
              label={t("common.displayName")}
              value={draft.displayName}
              hint={
                profile.approvedRevision &&
                profile.displayName &&
                draft.displayName.trim() !== profile.displayName
                  ? t("profile.currentDisplayName", {
                      name: profile.displayName,
                    })
                  : undefined
              }
              onChange={(e) =>
                setDraft({ ...draft, displayName: e.target.value })
              }
              required
              minLength={2}
              maxLength={80}
            />
            <SelectField
              label={t("common.gender")}
              value={draft.gender}
              onChange={(e) => setDraft({ ...draft, gender: e.target.value })}
            >
              <option value="">{t("profile.genderNotShared")}</option>
              <option value="Nam">{translateGender("Nam", locale)}</option>
              <option value="Nữ">{translateGender("Nữ", locale)}</option>
              <option value="Khác">{translateGender("Khác", locale)}</option>
            </SelectField>
            <StudyField
              kind="faculty"
              label={t("common.faculty")}
              value={draft.faculty}
              onChange={(e) => setDraft({ ...draft, faculty: e.target.value })}
              placeholder={t("profile.facultyPlaceholder")}
              maxLength={100}
            />
            <StudyField
              kind="cohort"
              label={t("common.cohortLabel")}
              value={draft.cohort}
              onChange={(e) => setDraft({ ...draft, cohort: e.target.value })}
              placeholder={t("profile.cohortPlaceholder")}
              maxLength={50}
            />
            <Field
              label={t("common.connectionGoal")}
              value={draft.connectionGoal}
              onChange={(e) =>
                setDraft({ ...draft, connectionGoal: e.target.value })
              }
              placeholder={t("profile.goalPlaceholder")}
              maxLength={100}
            />
            <Field
              label={t("profile.privatePhoneLabel")}
              type="tel"
              value={draft.phone}
              onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
              maxLength={30}
              hint={t("common.optional")}
            />
          </div>

          <label className="field">
            {t("profile.bioLabel")}
            <textarea
              value={draft.bio}
              onChange={(e) => setDraft({ ...draft, bio: e.target.value })}
              rows={4}
              maxLength={2000}
              placeholder={t("profile.bioPlaceholder")}
            />
          </label>
        </section>

        <section style={sectionStyle}>
          <div className="pilot-folio-row">
            <h2 className="pilot-folio-subhead">
              {t("profile.interestsSection")}
            </h2>
            <span className="muted pilot-folio-note">
              {t("profile.interestsCount", { count: `${selected.length}/20` })}
            </span>
          </div>
          {selectedInterests.length > 0 && (
            <ul
              className="pilot-selected-interests"
              aria-label={t("profile.interestsSection")}
            >
              {selectedInterests.map(({ id, name }) => {
                const displayName = translateInterest(name, locale);
                const isHidden = hiddenInterests.includes(id);
                return (
                  <li key={id} data-hidden={isHidden || undefined}>
                    <span>{displayName}</span>
                    <button
                      type="button"
                      aria-pressed={isHidden}
                      aria-label={
                        isHidden
                          ? t("profile.showInterestAria", { name: displayName })
                          : t("profile.hideInterestAria", { name: displayName })
                      }
                      title={
                        isHidden
                          ? t("profile.showInterestAria", { name: displayName })
                          : t("profile.hideInterestAria", { name: displayName })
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
            <legend className="sr-only">
              {t("profile.selectInterestsLegend")}
            </legend>
            <label className="pilot-interest-search">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                aria-label={t("profile.searchInterestsPlaceholder")}
                placeholder={t("profile.searchInterestsPlaceholder")}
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
                    {translateInterest(name, locale)}
                  </label>
                );
              })}
              {catalog.length === 0 && (
                <p className="muted pilot-folio-note">
                  {t("profile.noInterestsFound")}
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
              {t("profile.privacySection")}
            </legend>
            <div className="pilot-interests" style={{ gap: "8px" }}>
              {privacyKeys.map((key) => {
                const visible = draft.privacy[key];
                const labelMap = {
                  age: t("profile.privacyAge"),
                  gender: t("profile.privacyGender"),
                  school: t("profile.schoolDomain"),
                  faculty: t("profile.privacyFaculty"),
                  cohort: t("profile.privacyCohort"),
                  interests: t("profile.privacyInterests"),
                  connectionGoal: t("profile.privacyConnectionGoal"),
                };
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
                    {labelMap[key]}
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
            {t("profile.hideFromDiscover")}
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
            {busy ? t("common.saving") : t("profile.saveProfile")}
          </Button>
          <Link to="/settings" className="pilot-folio-link">
            {t("profile.settingsAndBlocksLink")}
          </Link>
        </div>
      </form>

      <aside
        className="pilot-profile-aside"
        aria-label={t("profile.previewAsideAria")}
      >
        <section className="pilot-folio-sheet pilot-profile-preview">
          <h2 className="pilot-folio-subhead">{t("profile.previewTitle")}</h2>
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
                {draft.displayName || t("profile.previewEmptyName")}
                {draft.privacy.age && age !== null && <span>, {age}</span>}
                <BadgeCheck
                  size={18}
                  aria-label={t("common.verifiedBadge")}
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
                  {translateConnectionGoal(draft.connectionGoal, locale)}
                </p>
              )}
              {draft.privacy.interests && (
                <ul className="pilot-preview-tags">
                  {selectedInterests
                    .filter((item) => !hiddenInterests.includes(item.id))
                    .slice(0, 6)
                    .map((item) => (
                      <li key={item.id}>
                        {translateInterest(item.name, locale)}
                      </li>
                    ))}
                </ul>
              )}
            </div>
          </div>
          <p className="muted pilot-folio-note">
            {t("profile.previewReviewNote")}
          </p>
        </section>

        <section className="pilot-folio-sheet pilot-account-facts">
          <h2 className="pilot-folio-subhead">{t("profile.accountTitle")}</h2>
          <dl>
            {profile.schoolDomain && (
              <div>
                <dt>
                  <GraduationCap size={16} aria-hidden="true" />{" "}
                  {t("profile.schoolDomain")}
                </dt>
                <dd>{profile.schoolDomain}</dd>
              </div>
            )}
            <div>
              <dt>
                <UserRound size={16} aria-hidden="true" />{" "}
                {t("profile.fullNameLabel")}
              </dt>
              <dd>{profile.fullName}</dd>
            </div>
            <div>
              <dt>
                <Mail size={16} aria-hidden="true" /> {t("profile.emailLabel")}
              </dt>
              <dd>
                {session?.user.email}
                <span className="pilot-verified-pill">
                  <BadgeCheck size={14} aria-hidden="true" />{" "}
                  {t("common.verifiedShort")}
                </span>
              </dd>
            </div>
            <div>
              <dt>
                <CalendarDays size={16} aria-hidden="true" />{" "}
                {t("profile.birthDateLabel")}
              </dt>
              <dd>{formatDay(profile.birthDate)}</dd>
            </div>
          </dl>
          <p className="muted pilot-folio-note">
            {t("profile.accountPrivacyNote")}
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

export function Profile() {
  const { t } = useI18n();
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
        <h1>{t("nav.myProfile")}</h1>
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
