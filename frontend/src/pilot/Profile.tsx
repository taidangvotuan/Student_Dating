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
    font-family: var(--font-display);
    font-size: 22px;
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
  const [identityField, setIdentityField] = useState("fullName");
  const [identityValue, setIdentityValue] = useState("");
  const [identityReason, setIdentityReason] = useState("");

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

  async function requestIdentity(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await request("/account/identity-requests", acknowledgement, {
        method: "POST",
        body: {
          changes: { [identityField]: identityValue.trim() },
          reason: identityReason.trim(),
        },
      });
      setNotice("Đã gửi đề nghị cập nhật thông tin sinh viên.");
      setIdentityValue("");
      setIdentityReason("");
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

  return (
    <div
      className="pilot-folio-scope"
      style={{
        display: "grid",
        gap: "24px",
        maxWidth: "50rem",
        minWidth: 0,
      }}
    >
      <style>{pilotFolioStyles}</style>
      <form
        className="pilot-form pilot-profile-form pilot-folio-sheet"
        onSubmit={save}
        style={{ gap: "28px" }}
      >
        <section style={{ display: "grid", gap: "16px", minWidth: 0 }}>
          <div>
            <h2 className="pilot-folio-subhead">Hồ sơ hiển thị</h2>
            <p
              className="muted"
              style={{ margin: "4px 0 0", fontSize: "13px" }}
            >
              Kiểm duyệt viên sẽ xem xét ảnh đại diện và phần giới thiệu mới
              trước khi công khai. Hệ thống AI kiểm duyệt (có thể do bên thứ ba
              như Google cung cấp) có thể phân tích trước nội dung này.
            </p>
          </div>

          <div
            style={{
              display: "grid",
              gap: "14px",
              padding: "16px",
              border: "1px solid #e4ded3",
              borderRadius: "12px",
              background: "#faf7f1",
              minWidth: 0,
            }}
          >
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
                <p
                  role="status"
                  style={{
                    margin: 0,
                    fontSize: "13px",
                    color: "var(--ink-soft)",
                  }}
                >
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
              ) : profile.approvedRevision?.bio ? (
                <p className="muted" style={{ margin: 0, fontSize: "13px" }}>
                  Đang hiển thị: {profile.approvedRevision.bio}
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
          <fieldset style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
            <legend
              className="pilot-folio-subhead"
              style={{ marginBottom: "12px", padding: 0 }}
            >
              Sở thích
            </legend>
            <div className="pilot-interests" style={{ gap: "8px" }}>
              {interests.map(({ id, name }) => {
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
            </div>
          </fieldset>

          {selected.length > 0 && (
            <fieldset style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
              <legend
                style={{
                  fontSize: "14px",
                  fontWeight: 500,
                  color: "var(--ink-soft)",
                  marginBottom: "10px",
                  padding: 0,
                }}
              >
                Ẩn từng sở thích trên hồ sơ
              </legend>
              <div className="pilot-interests" style={{ gap: "8px" }}>
                {interests
                  .filter((item) => selected.includes(item.id))
                  .map(({ id, name }) => {
                    const isHidden = hiddenInterests.includes(id);
                    return (
                      <label
                        key={id}
                        className={`pilot-folio-chip ${isHidden ? "is-checked" : ""}`}
                      >
                        <input
                          type="checkbox"
                          checked={isHidden}
                          style={{ accentColor: "var(--green)", margin: 0 }}
                          onChange={(e) =>
                            setHiddenInterests(
                              e.target.checked
                                ? [...hiddenInterests, id]
                                : hiddenInterests.filter(
                                    (value) => value !== id,
                                  ),
                            )
                          }
                        />
                        Ẩn {name}
                      </label>
                    );
                  })}
              </div>
            </fieldset>
          )}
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

        <section style={sectionStyle}>
          <div>
            <h2 className="pilot-folio-subhead">
              Thông tin sinh viên đã xác minh
            </h2>
            <p
              className="muted"
              style={{ margin: "4px 0 0", fontSize: "13px" }}
            >
              Dữ liệu đối chiếu từ trường. Nếu có sai sót, bạn có thể gửi đề
              nghị cập nhật bên dưới.
            </p>
          </div>
          <div className="pilot-identity-grid" style={gridStyle}>
            <Field
              label="Họ và tên"
              value={profile.identity?.fullName ?? profile.fullName}
              readOnly
            />
            <Field
              label="Email UIT đã xác minh"
              value={session?.user.email ?? ""}
              readOnly
            />
            <Field
              label="Mã số sinh viên"
              value={profile.identity?.studentNumber ?? ""}
              readOnly
            />
            <Field
              label="Ngày sinh"
              type="date"
              value={(profile.identity?.birthDate ?? profile.birthDate).slice(
                0,
                10,
              )}
              readOnly
            />
            <Field
              label="Khoa"
              value={profile.identity?.faculty ?? profile.faculty}
              readOnly
            />
            <Field
              label="Lớp"
              value={profile.identity?.className ?? ""}
              readOnly
            />
            <Field
              label="Khóa"
              value={profile.identity?.cohort ?? profile.cohort}
              readOnly
            />
          </div>
        </section>

        {error && (
          <p role="alert" className="error" style={{ margin: 0 }}>
            {error}
          </p>
        )}
        {notice && (
          <p
            role="status"
            style={{
              margin: 0,
              fontSize: "14px",
              color: "var(--green)",
            }}
          >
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
          <Link
            to="/settings"
            style={{ fontSize: "14px", textDecoration: "underline" }}
          >
            Cài đặt tài khoản & danh sách chặn
          </Link>
        </div>
      </form>

      <form
        className="pilot-form pilot-folio-sheet"
        onSubmit={requestIdentity}
        style={{ gap: "14px" }}
      >
        <div>
          <h2 className="pilot-folio-subhead">
            Đề nghị sửa thông tin sinh viên
          </h2>
          <p className="muted" style={{ margin: "4px 0 0", fontSize: "13px" }}>
            Quản trị viên sẽ đối chiếu hồ sơ trường trước khi cập nhật.
          </p>
        </div>
        <div style={gridStyle}>
          <SelectField
            label="Thông tin cần sửa"
            value={identityField}
            onChange={(e) => setIdentityField(e.target.value)}
          >
            <option value="fullName">Họ và tên</option>
            <option value="birthDate">Ngày sinh</option>
            <option value="faculty">Khoa</option>
            <option value="className">Lớp</option>
            <option value="cohort">Khóa</option>
          </SelectField>
          <Field
            label="Giá trị đề nghị"
            type={identityField === "birthDate" ? "date" : "text"}
            value={identityValue}
            onChange={(e) => setIdentityValue(e.target.value)}
            required
          />
        </div>
        <Field
          label="Lý do đề nghị"
          value={identityReason}
          onChange={(e) => setIdentityReason(e.target.value)}
          required
          maxLength={1000}
          placeholder="Ví dụ: Cập nhật theo quyết định chuyển ngành…"
        />
        <div>
          <Button type="submit" variant="secondary" disabled={busy}>
            Gửi yêu cầu sửa
          </Button>
        </div>
      </form>
    </div>
  );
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
