import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, Check, HelpCircle, Upload } from "lucide-react";
import {
  Brand,
  Button,
  Field,
  Modal,
  SegmentedControl,
  StatusBadge,
  Stepper,
} from "../../components/ui";
import { useDemo } from "../../app/DemoProvider";
import { loadAccounts, normalizeEmail } from "../../services/accounts";
import "./AuthPage.css";
import "./VerifyStudentPage.css";

type VerificationViewState = "unsubmitted" | "pending" | "rejected";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png"]);
const DEFAULT_REJECTION_REASON = "Ảnh thẻ bị mờ, không rõ MSSV";
const RESERVED_STUDENT_IDS = new Set(["23520123"]);

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function VerifyStudentPage() {
  const { state, update, notice, notify } = useDemo();
  const navigate = useNavigate();
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const initialStatus = state.studentVerification?.status;
  const [viewState, setViewState] = useState<VerificationViewState>(
    initialStatus === "pending" || initialStatus === "rejected"
      ? initialStatus
      : "unsubmitted",
  );
  const [studentId, setStudentId] = useState(
    state.studentVerification?.studentId || "",
  );
  const [university, setUniversity] = useState(
    state.studentVerification?.university ||
      "Đại học Công nghệ Thông tin – ĐHQG TP.HCM",
  );
  const [className, setClassName] = useState(
    state.studentVerification?.className || state.profile.className || "",
  );
  const [cohort, setCohort] = useState(
    state.studentVerification?.cohort ||
      (state.profile.cohort ? `Khóa ${state.profile.cohort}` : ""),
  );
  const [notifyEnabled, setNotifyEnabled] = useState(
    !!state.studentVerification?.notifyOnApproval,
  );
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    size: number;
    previewUrl: string;
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [errors, setErrors] = useState<{
    studentId?: string;
    university?: string;
    className?: string;
    cohort?: string;
    file?: string;
  }>({});
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    const url = selectedFile?.previewUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [selectedFile?.previewUrl]);

  function isDuplicateStudentId(rawId: string): boolean {
    const trimmed = rawId.trim().toLowerCase();
    if (!trimmed) return false;
    if (RESERVED_STUDENT_IDS.has(trimmed)) return true;
    const currentEmail = normalizeEmail(state.profile.email);
    const accounts = loadAccounts(window.localStorage);
    return accounts.some((account) => {
      const accountEmail = normalizeEmail(account.email);
      if (accountEmail === currentEmail) return false;
      const localPart = accountEmail.split("@")[0];
      return localPart === trimmed;
    });
  }

  function handleFile(file: File | undefined) {
    if (!file) return;
    if (!ALLOWED_TYPES.has(file.type)) {
      setErrors((prev) => ({
        ...prev,
        file: "Vui lòng chọn ảnh định dạng JPG hoặc PNG.",
      }));
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setErrors((prev) => ({
        ...prev,
        file: "Kích thước ảnh tối đa là 10 MB.",
      }));
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    setSelectedFile({
      name: file.name,
      size: file.size,
      previewUrl,
    });
    setErrors((prev) => ({ ...prev, file: undefined }));
  }

  function onFileInputChange(event: ChangeEvent<HTMLInputElement>) {
    handleFile(event.target.files?.[0]);
    event.target.value = "";
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    handleFile(event.dataTransfer.files?.[0]);
  }

  function handleStudentIdBlur() {
    if (isDuplicateStudentId(studentId)) {
      setErrors((prev) => ({
        ...prev,
        studentId: "MSSV này đã được liên kết với một tài khoản khác",
      }));
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const nextErrors: {
      studentId?: string;
      university?: string;
      className?: string;
      cohort?: string;
      file?: string;
    } = {};
    if (studentId.trim().length < 4) {
      nextErrors.studentId = "Vui lòng nhập mã số sinh viên hợp lệ.";
    } else if (isDuplicateStudentId(studentId)) {
      nextErrors.studentId =
        "MSSV này đã được liên kết với một tài khoản khác";
    }
    if (university.trim().length < 3) {
      nextErrors.university = "Vui lòng nhập tên trường đại học.";
    }
    if (className.trim().length < 2) {
      nextErrors.className = "Vui lòng nhập lớp học.";
    }
    if (cohort.trim().length < 2) {
      nextErrors.cohort = "Vui lòng nhập khóa học.";
    }
    if (!selectedFile) {
      nextErrors.file = "Vui lòng tải lên ảnh thẻ sinh viên hoặc CCCD.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const extractedYear = cohort.match(/\b(20\d{2})\b/)?.[1];

    update((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        className: className.trim(),
        cohort: extractedYear || prev.profile.cohort,
      },
      studentVerification: {
        status: "pending",
        studentId: studentId.trim(),
        university: university.trim(),
        className: className.trim(),
        cohort: cohort.trim(),
        documentName: selectedFile?.name,
        submittedAt: new Date().toISOString(),
        notifyOnApproval: notifyEnabled,
      },
    }));
    setViewState("pending");
  }

  function handleEnableApprovalNotification() {
    setNotifyEnabled(true);
    update((prev) => ({
      ...prev,
      studentVerification: {
        status: prev.studentVerification?.status || "pending",
        studentId: prev.studentVerification?.studentId || studentId.trim(),
        university: prev.studentVerification?.university || university.trim(),
        className: prev.studentVerification?.className || className.trim(),
        cohort: prev.studentVerification?.cohort || cohort.trim(),
        documentName: prev.studentVerification?.documentName,
        rejectionReason: prev.studentVerification?.rejectionReason,
        submittedAt: prev.studentVerification?.submittedAt,
        notifyOnApproval: true,
      },
    }));
    notify(
      "Đã bật thông báo! Chúng mình sẽ báo ngay khi hồ sơ của bạn được duyệt.",
    );
  }

  const rejectionReason =
    state.studentVerification?.rejectionReason || DEFAULT_REJECTION_REASON;

  return (
    <div className="auth-shell">
      <header className="auth-topbar">
        <Link to={state.session ? "/discover" : "/login"} className="brand-link">
          <Brand />
        </Link>
        <Button
          variant="ghost"
          size="sm"
          leftIcon={<HelpCircle size={16} />}
          onClick={() => setHelpOpen(true)}
        >
          Cần trợ giúp?
        </Button>
      </header>

      <main className="auth-center-main">
        {viewState !== "unsubmitted" && (
          <div className="verify-stepper-wrap">
            <Stepper currentStep={3} />
          </div>
        )}

        <SegmentedControl
          className="verify-state-switcher"
          ariaLabel="Xem trước trạng thái xác thực"
          options={[
            { value: "unsubmitted", label: "Chưa gửi" },
            { value: "pending", label: "Chờ duyệt" },
            { value: "rejected", label: "Bị từ chối" },
          ]}
          value={viewState}
          onChange={setViewState}
        />

        {viewState === "unsubmitted" && (
          <section className="auth-card auth-card-verify verify-card-wide">
            <Stepper currentStep={3} />

            <div className="auth-card-header">
              <h1 className="auth-card-title">Xác thực sinh viên chính quy</h1>
              <p className="auth-card-subtitle">
                Một bước nhỏ để cộng đồng luôn an toàn. Thông tin của bạn sẽ
                không hiển thị công khai.
              </p>
            </div>

            <form className="auth-form" noValidate onSubmit={handleSubmit}>
              <Field
                label="Trường đại học"
                placeholder="Đại học Công nghệ Thông tin – ĐHQG TP.HCM"
                value={university}
                error={errors.university}
                maxLength={160}
                onChange={(e) => {
                  setUniversity(e.target.value);
                  setErrors((prev) => ({ ...prev, university: undefined }));
                }}
                required
              />

              <div className="verify-fields-row">
                <Field
                  label="MSSV *"
                  placeholder="Nhập mã số sinh viên"
                  value={studentId}
                  error={errors.studentId}
                  maxLength={32}
                  onChange={(e) => {
                    setStudentId(e.target.value);
                    setErrors((prev) => ({ ...prev, studentId: undefined }));
                  }}
                  onBlur={handleStudentIdBlur}
                  required
                />

                <Field
                  label="Lớp *"
                  placeholder="KTPM2024"
                  value={className}
                  error={errors.className}
                  maxLength={60}
                  onChange={(e) => {
                    setClassName(e.target.value);
                    setErrors((prev) => ({ ...prev, className: undefined }));
                  }}
                  required
                />

                <Field
                  label="Khóa học *"
                  placeholder="Khóa 19 / 2024"
                  value={cohort}
                  error={errors.cohort}
                  maxLength={40}
                  onChange={(e) => {
                    setCohort(e.target.value);
                    setErrors((prev) => ({ ...prev, cohort: undefined }));
                  }}
                  required
                />
              </div>

              <div>
                {selectedFile ? (
                  <div className="verify-file-preview">
                    <img
                      className="verify-file-thumb"
                      src={selectedFile.previewUrl}
                      alt="Ảnh giấy tờ đã tải lên"
                    />
                    <div className="verify-file-meta">
                      <strong>{selectedFile.name}</strong>
                      <span>{formatFileSize(selectedFile.size)}</span>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Đổi ảnh
                    </Button>
                    <input
                      ref={fileInputRef}
                      id={fileInputId}
                      type="file"
                      accept="image/jpeg,image/png"
                      aria-label="Chọn ảnh thẻ sinh viên hoặc CCCD"
                      className="verify-file-input"
                      onChange={onFileInputChange}
                    />
                  </div>
                ) : (
                  <label
                    htmlFor={fileInputId}
                    className={`verify-dropzone ${dragging ? "dragging" : ""} ${errors.file ? "has-error" : ""}`.trim()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={onDrop}
                  >
                    <input
                      ref={fileInputRef}
                      id={fileInputId}
                      type="file"
                      accept="image/jpeg,image/png"
                      aria-label="Chọn ảnh thẻ sinh viên hoặc CCCD"
                      className="verify-file-input"
                      onChange={onFileInputChange}
                    />
                    <span className="verify-upload-icon">
                      <Upload
                        size={24}
                        role="img"
                        aria-label="Tải lên ảnh thẻ sinh viên hoặc CCCD"
                      />
                    </span>
                    <span className="verify-dropzone-title">
                      Tải lên hoặc chụp ảnh
                      <br />
                      Thẻ sinh viên / CCCD
                    </span>
                    <span className="verify-dropzone-hint">
                      Kéo thả ảnh vào đây hoặc chọn từ thiết bị
                      <br />
                      JPG, PNG · Tối đa 10 MB
                    </span>
                  </label>
                )}
                {errors.file && (
                  <p className="error" role="alert">
                    {errors.file}
                  </p>
                )}
              </div>

              <p className="verify-privacy-note">
                Ảnh thẻ sinh viên/CCCD được mã hóa và tự động xóa sau 3 ngày kể
                từ khi được duyệt
              </p>

              <Button type="submit" variant="primary" size="lg" fullWidth>
                Gửi yêu cầu xét duyệt
              </Button>
            </form>
          </section>
        )}

        {viewState === "pending" && (
          <section className="auth-card auth-card-status">
            <StatusBadge status="pending" label="Chờ duyệt" />
            <h1 className="auth-card-status-title">Đã nhận hồ sơ của bạn</h1>
            <p className="auth-card-subtitle">
              Hồ sơ của bạn đang được Kiểm duyệt viên đối chiếu (dự kiến trong
              24h)
            </p>
            {notifyEnabled && (
              <p className="verify-notify-banner" role="status">
                Bạn sẽ nhận thông báo ngay khi hồ sơ được duyệt.
              </p>
            )}
            <div className="verify-status-actions">
              <Button
                variant="primary"
                size="lg"
                fullWidth
                leftIcon={
                  notifyEnabled ? <Check size={18} /> : <Bell size={18} />
                }
                onClick={handleEnableApprovalNotification}
              >
                {notifyEnabled
                  ? "Đã bật thông báo khi được duyệt"
                  : "Bật thông báo khi được duyệt"}
              </Button>
              <Button
                variant="secondary"
                size="lg"
                fullWidth
                onClick={() =>
                  navigate(state.session ? "/profile?setup=1" : "/login")
                }
              >
                {state.session ? "Hoàn thiện hồ sơ trước" : "Quay lại đăng nhập"}
              </Button>
            </div>
          </section>
        )}

        {viewState === "rejected" && (
          <section className="auth-card auth-card-status">
            <StatusBadge status="danger" label="Bị từ chối" />
            <h1 className="auth-card-status-title">Cần bổ sung ảnh rõ nét hơn</h1>
            <div className="verify-rejection-box" role="alert">
              {rejectionReason}
            </div>
            <Button
              variant="primary"
              size="lg"
              fullWidth
              onClick={() => setViewState("unsubmitted")}
            >
              Tải lại ảnh mới
            </Button>
          </section>
        )}

        <p className="auth-footer-note">
          Chỉ dành cho sinh viên từ 18 tuổi trở lên.
        </p>
      </main>

      {helpOpen && (
        <Modal
          title="Hướng dẫn chụp ảnh xác thực"
          description="Để Kiểm duyệt viên đối chiếu nhanh hơn, bạn lưu ý giúp chúng mình:"
          onClose={() => setHelpOpen(false)}
          size="sm"
        >
          <ul className="verify-help-list">
            <li>Chụp nơi đủ sáng, không bị lóa đèn hoặc che mất MSSV.</li>
            <li>Hiển thị rõ họ tên, trường học và ảnh thẻ trên giấy tờ.</li>
            <li>Hỗ trợ ảnh JPG hoặc PNG với dung lượng tối đa 10 MB.</li>
          </ul>
          <div className="modal-actions">
            <Button variant="primary" onClick={() => setHelpOpen(false)}>
              Đã hiểu
            </Button>
          </div>
        </Modal>
      )}

      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
