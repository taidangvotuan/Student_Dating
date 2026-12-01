import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Check } from "lucide-react";
import { Brand, Button, Field, OTPInput, Tags } from "../../components/ui";
import { useDemo } from "../../app/DemoProvider";
import { createInitialState } from "../../mocks/data";
import {
  authenticateAccount,
  loadAccounts,
  normalizeEmail,
  registerAccount,
} from "../../services/accounts";
import {
  validateAuth,
  type AuthErrors,
  type AuthValues,
} from "../../services/auth";
import campusBackgroundSvg from "../../assets/auth/campus-background.svg";
import campusBenchSvg from "../../assets/auth/campus-bench.svg";
import campusPlantSvg from "../../assets/auth/campus-plant.svg";
import exchangedHeartSvg from "../../assets/auth/exchanged-heart.svg";
import manStudentSvg from "../../assets/auth/man-student.svg";
import womanStudentSvg from "../../assets/auth/woman-student.svg";
import "./AuthPage.css";

const GENDER_OPTIONS = ["Nam", "Nữ", "Khác"];
const WELCOME_TAGS = ["Cà phê", "Âm nhạc", "Học nhóm"];
const OTP_INITIAL_SECONDS = 299;

function formatCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function AuthPage({ signup = false }: { signup?: boolean }) {
  const { update, notice, storageWarning } = useDemo();
  const navigate = useNavigate();

  const [values, setValues] = useState<AuthValues>({
    email: "",
    password: "",
    fullName: "",
    birthDate: "",
    accepted: false,
  });
  const [gender, setGender] = useState("");
  const [errors, setErrors] = useState<AuthErrors>({});
  const [authError, setAuthError] = useState("");

  const [registerStep, setRegisterStep] = useState<"form" | "otp">("form");
  const [otpCode, setOtpCode] = useState("");
  const [otpError, setOtpError] = useState("");
  const [otpNotice, setOtpNotice] = useState("");
  const [countdown, setCountdown] = useState(OTP_INITIAL_SECONDS);

  useEffect(() => {
    if (!signup || registerStep !== "otp" || countdown <= 0) return;
    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [signup, registerStep, countdown]);

  function set(name: keyof AuthValues, value: string | boolean) {
    setValues((old) => ({ ...old, [name]: value }));
    setErrors((old) => ({ ...old, [name]: undefined }));
    setAuthError("");
  }

  function completeSignup(redirectTo: string): boolean {
    const fresh = createInitialState();
    const nextProfile = {
      ...fresh.profile,
      fullName: values.fullName.trim(),
      email: normalizeEmail(values.email),
      birthDate: values.birthDate,
      gender,
      faculty: "",
      cohort: "",
      bio: "",
      interests: [],
    };
    const result = registerAccount(window.localStorage, {
      email: values.email,
      password: values.password,
      profile: nextProfile,
    });
    if (!result.ok) {
      setErrors({ email: result.error });
      return false;
    }
    update(() => ({
      ...fresh,
      session: true,
      profile: result.account.profile,
    }));
    navigate(redirectTo);
    return true;
  }

  function submitForm(event: FormEvent) {
    event.preventDefault();
    setAuthError("");
    const next = validateAuth(values, signup);
    setErrors(next);
    if (Object.keys(next).length) return;

    if (signup) {
      completeSignup("/profile?setup=1");
      return;
    }

    const authResult = authenticateAccount(
      window.localStorage,
      values.email,
      values.password,
    );
    if (!authResult.ok) {
      setAuthError(authResult.error);
      return;
    }
    update((state) =>
      normalizeEmail(state.profile.email) === authResult.account.email
        ? { ...state, session: true, profile: authResult.account.profile }
        : {
            ...createInitialState(),
            session: true,
            profile: authResult.account.profile,
          },
    );
    navigate("/discover");
  }

  function startOtpStep() {
    setAuthError("");
    const next = validateAuth(values, true);
    setErrors(next);
    if (Object.keys(next).length) return;

    const normalized = normalizeEmail(values.email);
    const existing = loadAccounts(window.localStorage).some(
      (item) => normalizeEmail(item.email) === normalized,
    );
    if (existing) {
      setErrors({
        email: "Email sinh viên này đã được đăng ký. Vui lòng đăng nhập.",
      });
      return;
    }

    setOtpCode("");
    setOtpError("");
    setOtpNotice("");
    setCountdown(OTP_INITIAL_SECONDS);
    setRegisterStep("otp");
  }

  function previewOtpStep() {
    setOtpError("");
    setOtpNotice("");
    setCountdown(OTP_INITIAL_SECONDS);
    setRegisterStep("otp");
  }

  function handleResendOtp() {
    setCountdown(OTP_INITIAL_SECONDS);
    setOtpError("");
    setOtpNotice("Đã gửi lại mã xác thực 6 chữ số tới email của bạn.");
  }

  function submitOtp(event: FormEvent) {
    event.preventDefault();
    if (otpCode.length !== 6) {
      setOtpError("Vui lòng nhập đủ 6 chữ số xác thực.");
      return;
    }
    const validationErrors = validateAuth(values, true);
    if (Object.keys(validationErrors).length === 0) {
      if (!completeSignup("/verify-student")) {
        setRegisterStep("form");
      }
      return;
    }
    navigate("/verify-student");
  }

  if (!signup) {
    return (
      <div className="auth-shell">
        <header className="auth-topbar">
          <div className="auth-topbar-left">
            <Link to="/login" className="brand-link">
              <Brand />
            </Link>
            <span className="auth-topbar-tagline">
              Dành cho sinh viên · Từ 18 tuổi
            </span>
          </div>
        </header>

        <main className="auth-center-main">
          <section className="auth-card auth-card-login">
            <div className="auth-card-header">
              <span className="eyebrow">KẾT NỐI TIẾP CÂU CHUYỆN CỦA BẠN</span>
              <h1 className="auth-card-title">Chào bạn trở lại!</h1>
              <p className="auth-card-subtitle">
                Một người đồng điệu đang chờ lời chào của bạn.
              </p>
            </div>

            <form className="auth-form" noValidate onSubmit={submitForm}>
              <Field
                label="Email sinh viên (.edu.vn)"
                type="email"
                autoComplete="email"
                placeholder="mssv@gm.uit.edu.vn"
                value={values.email}
                error={errors.email}
                onChange={(e) => set("email", e.target.value)}
                required
              />

              <Field
                label="Mật khẩu"
                type="password"
                showPasswordToggle
                autoComplete="current-password"
                placeholder="Nhập mật khẩu"
                value={values.password}
                error={errors.password}
                onChange={(e) => set("password", e.target.value)}
                required
              />

              <div className="auth-forgot-row">
                <Link to="/forgot-password" className="auth-text-link">
                  Quên mật khẩu?
                </Link>
              </div>

              {authError && (
                <p className="error auth-form-error" role="alert">
                  {authError}
                </p>
              )}

              <Button type="submit" variant="primary" size="lg" fullWidth>
                Đăng nhập
              </Button>
            </form>

            <div className="auth-login-register">
              <p>Bạn chưa có tài khoản?</p>
              <Button
                variant="ghost"
                size="md"
                fullWidth
                onClick={() => navigate("/register")}
              >
                Tạo tài khoản sinh viên
              </Button>
            </div>
          </section>

          <p className="auth-footer-note">Riêng tư từ lần chào đầu tiên.</p>

          {(notice || storageWarning) && (
            <p className="auth-footer-note" role="status">
              {notice || storageWarning}
            </p>
          )}
        </main>
      </div>
    );
  }

  const displayOtpEmail = values.email.trim() || "23520123@gm.uit.edu.vn";

  return (
    <div className="auth-register-page">
      <section className="auth-welcome" aria-label="Giới thiệu chung nhịp">
        <div className="auth-welcome-brand">
          <Link to="/login" className="brand-link">
            <Brand />
          </Link>
          <div className="auth-welcome-copy">
            <span className="eyebrow">ĐÚNG NGƯỜI · CÙNG NHỊP THANH XUÂN</span>
            <h1 className="auth-welcome-title">
              Một lời chào.
              <br />
              Ngàn điều đồng điệu.
            </h1>
            <p className="auth-welcome-desc">
              Từ giảng đường đến những buổi hẹn đầu tiên.
              <br />
              Kết nối chân thành cùng cộng đồng sinh viên đã xác thực.
            </p>
          </div>
        </div>

        <div className="auth-welcome-visual">
          <div
            className="auth-illustration"
            role="img"
            aria-label="Minh họa hai sinh viên kết nối trên ghế đá khuôn viên trường"
          >
            <div className="auth-illustration-layer auth-illustration-bg">
              <img src={campusBackgroundSvg} alt="" />
            </div>
            <div className="auth-illustration-layer auth-illustration-plant">
              <img src={campusPlantSvg} alt="" />
            </div>
            <div className="auth-illustration-layer auth-illustration-bench">
              <img src={campusBenchSvg} alt="" />
            </div>
            <div className="auth-illustration-layer auth-illustration-woman">
              <img src={womanStudentSvg} alt="" />
            </div>
            <div className="auth-illustration-layer auth-illustration-man">
              <img src={manStudentSvg} alt="" />
            </div>
            <div className="auth-illustration-layer auth-illustration-heart">
              <img src={exchangedHeartSvg} alt="" />
            </div>
          </div>

          <div className="auth-welcome-tags" aria-label="Chủ đề kết nối">
            {WELCOME_TAGS.map((tag) => (
              <span key={tag} className="auth-welcome-tag">
                {tag}
              </span>
            ))}
          </div>
        </div>

        <div className="auth-welcome-trust">
          <div className="auth-welcome-checks">
            <span className="auth-welcome-check">
              <Check size={16} aria-hidden="true" />
              Email trường học
            </span>
            <span className="auth-welcome-check">
              <Check size={16} aria-hidden="true" />
              Cộng đồng 18+
            </span>
          </div>
          <p className="auth-welcome-note">
            Kết nối văn minh. Tôn trọng sự khác biệt.
          </p>
        </div>
      </section>

      <main className="auth-register-main">
        <div className="auth-mobile-brand">
          <Link to="/login" className="brand-link">
            <Brand />
          </Link>
        </div>

        <section className="auth-card auth-card-register">
          {registerStep === "form" ? (
            <>
              <div className="auth-steps" aria-label="Các bước đăng ký">
                <button
                  type="button"
                  aria-current="step"
                  className="auth-step-btn active"
                  onClick={() => setRegisterStep("form")}
                >
                  <span>01</span>
                  <span>Tạo tài khoản</span>
                </button>
                <button
                  type="button"
                  className="auth-step-btn"
                  onClick={previewOtpStep}
                >
                  <span>02</span>
                  <span>Xác thực email</span>
                </button>
              </div>

              <div className="auth-card-header">
                <h2 className="auth-card-title">Bắt đầu kết nối</h2>
                <p className="auth-card-subtitle">
                  Tạo tài khoản bằng email sinh viên của bạn.
                </p>
              </div>

              <form className="auth-form" noValidate onSubmit={submitForm}>
                <Field
                  label="Họ và tên"
                  autoComplete="name"
                  placeholder="Nhập họ và tên của bạn"
                  value={values.fullName}
                  error={errors.fullName}
                  maxLength={80}
                  onChange={(e) => set("fullName", e.target.value)}
                  required
                />

                <Field
                  label="Ngày sinh"
                  type="date"
                  value={values.birthDate}
                  error={errors.birthDate}
                  hint="Yêu cầu từ 18 tuổi trở lên"
                  onChange={(e) => set("birthDate", e.target.value)}
                  required
                />

                <div className="auth-gender-group">
                  <span className="auth-field-label" id="register-gender-label">
                    Giới tính
                  </span>
                  <div role="group" aria-labelledby="register-gender-label">
                    <Tags
                      items={GENDER_OPTIONS}
                      variant="selectable"
                      selected={gender ? [gender] : []}
                      onToggle={(selectedItem) =>
                        setGender((prev) =>
                          prev === selectedItem ? "" : selectedItem,
                        )
                      }
                    />
                  </div>
                </div>

                <Field
                  label="Email sinh viên"
                  type="email"
                  autoComplete="email"
                  placeholder="mssv@gm.uit.edu.vn"
                  value={values.email}
                  error={errors.email}
                  hint="Chỉ chấp nhận email đuôi .edu.vn"
                  onChange={(e) => set("email", e.target.value)}
                  required
                />

                <Field
                  label="Mật khẩu"
                  type="password"
                  showPasswordToggle
                  autoComplete="new-password"
                  placeholder="Tạo mật khẩu của bạn"
                  value={values.password}
                  error={errors.password}
                  onChange={(e) => set("password", e.target.value)}
                  required
                />

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={values.accepted}
                    onChange={(e) => set("accepted", e.target.checked)}
                    aria-describedby={
                      errors.accepted ? "consent-error" : undefined
                    }
                  />
                  <span>
                    Tôi đủ 18 tuổi và đồng ý với Điều khoản sử dụng và Chính
                    sách quyền riêng tư.
                  </span>
                </label>
                {errors.accepted && (
                  <p className="error" id="consent-error">
                    {errors.accepted}
                  </p>
                )}

                <Button type="submit" variant="primary" size="lg" fullWidth>
                  Đăng ký tài khoản
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  fullWidth
                  onClick={startOtpStep}
                >
                  Gửi mã OTP
                </Button>
              </form>

              <p className="auth-legal-note">
                Khi tiếp tục, bạn đồng ý với Điều khoản sử dụng và Chính sách
                quyền riêng tư.
              </p>
            </>
          ) : (
            <>
              <div className="auth-card-header">
                <span className="eyebrow">BƯỚC 02 / 02</span>
                <h2 className="auth-card-title">Kiểm tra email của bạn</h2>
                <p className="auth-card-subtitle">
                  Nhập mã xác thực gồm 6 chữ số đã gửi đến{" "}
                  <strong>{displayOtpEmail}</strong>
                </p>
              </div>

              <form className="auth-form" noValidate onSubmit={submitOtp}>
                <OTPInput
                  value={otpCode}
                  onChange={(nextCode) => {
                    setOtpCode(nextCode);
                    setOtpError("");
                  }}
                  error={otpError}
                  label="Mã xác thực OTP"
                  autoFocus
                />

                <div>
                  {countdown > 0 ? (
                    <p className="auth-otp-timer">
                      Gửi lại mã sau {formatCountdown(countdown)}
                    </p>
                  ) : (
                    <button
                      type="button"
                      className="auth-inline-action"
                      onClick={handleResendOtp}
                    >
                      Gửi lại mã OTP
                    </button>
                  )}
                </div>

                {otpNotice && (
                  <p className="auth-status-banner" role="status">
                    {otpNotice}
                  </p>
                )}

                <div className="auth-otp-actions">
                  <Button type="submit" variant="primary" size="lg" fullWidth>
                    Xác thực tài khoản
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="md"
                    fullWidth
                    onClick={() => setRegisterStep("form")}
                  >
                    Đổi địa chỉ email
                  </Button>
                </div>
              </form>
            </>
          )}
        </section>

        <p className="auth-switch-row">
          <span>Đã có tài khoản?</span>
          <Link to="/login">Đăng nhập</Link>
        </p>

        {(notice || storageWarning) && (
          <p className="auth-footer-note" role="status">
            {notice || storageWarning}
          </p>
        )}
      </main>
    </div>
  );
}
