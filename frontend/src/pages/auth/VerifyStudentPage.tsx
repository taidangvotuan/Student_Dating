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
import { ArrowUp, HelpCircle } from "lucide-react";
import {
  Brand,
  Button,
  Field,
  Modal,
  StatusBadge,
} from "../../components/ui";
import { useDemo } from "../../app/DemoProvider";
import "./AuthPage.css";

type VerificationViewState = "unsubmitted" | "pending" | "rejected";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png"]);
const DEFAULT_REJECTION_REASON = "Ảnh thẻ bị mờ, không rõ MSSV";

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function VerifyStudentPage() {
  const { state, update } = useDemo();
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
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    size: number;
    previewUrl: string;
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [errors, setErrors] = useState<{
    studentId?: string;
    university?: string;
    file?: string;
  }>({});
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    const url = selectedFile?.previewUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [selectedFile?.previewUrl]);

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

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const nextErrors: {
      studentId?: string;
      university?: string;
      file?: string;
    } = {};
    if (studentId.trim().length < 4) {
      nextErrors.studentId = "Vui lòng nhập mã số sinh viên hợp lệ.";
    }
    if (university.trim().length < 3) {
      nextErrors.university = "Vui lòng nhập tên trường đại học.";
    }
    if (!selectedFile) {
      nextErrors.file = "Vui lòng tải lên ảnh thẻ sinh viên hoặc CCCD.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    update((prev) => ({
      ...prev,
      studentVerification: {
        status: "pending",
        studentId: studentId.trim(),
        university: university.trim(),
        documentName: selectedFile?.name,
        submittedAt: new Date().toISOString(),
      },
    }));
    setViewState("pending");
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
        <div
          className="verify-state-switcher"
          role="group"
          aria-label="Xem trước trạng thái xác thực"
        >
          {(
            [
              { key: "unsubmitted", label: "Chưa gửi" },
              { key: "pending", label: "Chờ duyệt" },
              { key: "rejected", label: "Bị từ chối" },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={viewState === item.key}
              className={`verify-state-tab ${viewState === item.key ? "active" : ""}`}
              onClick={() => setViewState(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {viewState === "unsubmitted" && (
          <section className="auth-card auth-card-verify">
            <div className="auth-card-header">
              <span className="eyebrow">HOÀN THIỆN TÀI KHOẢN · 02 / 03</span>
              <h1 className="auth-card-title">Xác thực sinh viên chính quy</h1>
              <p className="auth-card-subtitle">
                Một bước nhỏ để cộng đồng luôn an toàn. Thông tin của bạn sẽ
                không hiển thị công khai.
              </p>
            </div>

            <form className="auth-form" noValidate onSubmit={handleSubmit}>
              <Field
                label="Mã số sinh viên (MSSV)"
                placeholder="Nhập mã số sinh viên"
                value={studentId}
                error={errors.studentId}
                maxLength={32}
                onChange={(e) => {
                  setStudentId(e.target.value);
                  setErrors((prev) => ({ ...prev, studentId: undefined }));
                }}
                required
              />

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
                      className="verify-file-input"
                      onChange={onFileInputChange}
                    />
                    <span className="verify-upload-icon" aria-hidden="true">
                      <ArrowUp size={20} />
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

              <p className="auth-legal-note">
                Ảnh được mã hóa và chỉ dùng để đối chiếu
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
            <Button
              variant="secondary"
              size="md"
              fullWidth
              onClick={() =>
                navigate(state.session ? "/profile?setup=1" : "/login")
              }
            >
              {state.session
                ? "Tiếp tục thiết lập hồ sơ"
                : "Quay lại đăng nhập"}
            </Button>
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
    </div>
  );
}
