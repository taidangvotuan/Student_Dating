import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Brand, Button, Field, OTPInput, StatusBadge } from "../../components/ui";
import { resetAccountPassword } from "../../services/accounts";
import "./AuthPage.css";

const OTP_RESEND_SECONDS = 60;

function formatCountdown(seconds: number): string {
  if (seconds === 60) return "00:60";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [errors, setErrors] = useState<{
    email?: string;
    otp?: string;
    password?: string;
  }>({});
  const [otpSent, setOtpSent] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [otpNotice, setOtpNotice] = useState("");
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [countdown]);

  function handleSendOtp() {
    if (!/^[^\s@]+@[^\s@]+\.edu\.vn$/i.test(email.trim())) {
      setErrors((prev) => ({
        ...prev,
        email: "Sử dụng email sinh viên có đuôi .edu.vn.",
      }));
      return;
    }
    setErrors((prev) => ({ ...prev, email: undefined, otp: undefined }));
    setOtpSent(true);
    setCountdown(OTP_RESEND_SECONDS);
    setOtpNotice(`Đã gửi mã OTP 6 chữ số đến ${email.trim()}.`);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const nextErrors: { email?: string; otp?: string; password?: string } = {};
    if (!/^[^\s@]+@[^\s@]+\.edu\.vn$/i.test(email.trim())) {
      nextErrors.email = "Sử dụng email sinh viên có đuôi .edu.vn.";
    }
    if (otp.length !== 6) {
      nextErrors.otp = "Vui lòng nhập đủ 6 chữ số OTP.";
    } else if (otpSent && countdown === 0) {
      nextErrors.otp = "Mã OTP đã hết hạn. Vui lòng yêu cầu mã mới.";
    } else if (otp === "000000" || otp === "123456") {
      nextErrors.otp = "Mã OTP không đúng. Vui lòng thử lại.";
    }
    if (newPassword.length < 8) {
      nextErrors.password = "Mật khẩu cần ít nhất 8 ký tự.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    resetAccountPassword(window.localStorage, email, newPassword);
    setCompleted(true);
  }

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
        {completed ? (
          <section className="auth-card auth-card-status">
            <StatusBadge status="active" label="Đã cập nhật" />
            <h1 className="auth-card-status-title">Đặt lại mật khẩu thành công</h1>
            <p className="auth-card-subtitle">
              Mật khẩu mới của bạn đã sẵn sàng. Hãy đăng nhập lại bằng email{" "}
              <strong>{email.trim()}</strong>.
            </p>
            <Button
              variant="primary"
              size="lg"
              fullWidth
              onClick={() => navigate("/login")}
            >
              Đăng nhập ngay
            </Button>
          </section>
        ) : (
          <section className="auth-card auth-card-login">
            <div className="auth-card-header">
              <h1 className="auth-card-title">Đặt lại mật khẩu</h1>
              <p className="auth-card-subtitle">
                Nhập email trường, xác thực mã OTP và tạo mật khẩu mới.
              </p>
            </div>

            <form className="auth-form" noValidate onSubmit={handleSubmit}>
              <Field
                label="1. Email trường"
                type="email"
                autoComplete="email"
                placeholder="mssv@gm.uit.edu.vn"
                value={email}
                error={errors.email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setErrors((prev) => ({ ...prev, email: undefined }));
                }}
                required
              />

              <div className="auth-otp-section">
                <div className="auth-otp-header">
                  <span className="auth-field-label">2. Mã OTP</span>
                  <button
                    type="button"
                    className="auth-inline-action auth-inline-action-sm"
                    disabled={countdown > 0}
                    onClick={handleSendOtp}
                  >
                    {countdown > 0
                      ? `Gửi lại (${formatCountdown(countdown)})`
                      : otpSent
                        ? "Gửi lại mã OTP"
                        : "Gửi mã OTP"}
                  </button>
                </div>

                <OTPInput
                  className="auth-otp-hidden-label"
                  label="2. Mã OTP"
                  value={otp}
                  error={errors.otp}
                  onChange={(nextCode) => {
                    setOtp(nextCode);
                    setErrors((prev) => ({ ...prev, otp: undefined }));
                  }}
                />
              </div>

              {otpNotice && (
                <p className="auth-status-banner" role="status">
                  {otpNotice}
                </p>
              )}

              <Field
                label="3. Mật khẩu mới"
                type="password"
                showPasswordToggle
                autoComplete="new-password"
                placeholder="Tối thiểu 8 ký tự"
                hint="Tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và số."
                value={newPassword}
                error={errors.password}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  setErrors((prev) => ({ ...prev, password: undefined }));
                }}
                required
              />

              <Button type="submit" variant="primary" size="lg" fullWidth>
                Đặt lại mật khẩu
              </Button>
            </form>

            <Button
              variant="ghost"
              size="md"
              fullWidth
              onClick={() => navigate("/login")}
            >
              Quay lại đăng nhập
            </Button>
          </section>
        )}

        <p className="auth-footer-note">Riêng tư từ lần chào đầu tiên.</p>
      </main>
    </div>
  );
}
