import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, Field } from "../../components/ui";
import { useDemo } from "../../app/DemoProvider";
import { createInitialState } from "../../mocks/data";
import { eduEmailError, isEduEmail, signupError } from "../../services/auth";
import { AuthAlert } from "../../pilot/AuthAlert";
import { OtpResendButton, useOtpCooldown } from "../../pilot/OtpResend";

/** The demo sends no email, so every demo signup verifies with this code. */
const DEMO_OTP = "123456";
const codeSent = "Yêu cầu gửi mã đã được tiếp nhận (mô phỏng).";

/** Demo signup that follows the pilot flow: details, then a 6-digit email code. */
export default function SignupPage() {
  const { update, notice: demoNotice, storageWarning } = useDemo();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const { seconds, isCoolingDown, start: startCooldown } = useOtpCooldown();
  const address = email.trim().toLowerCase();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (pending) return verify();
    const problem = signupError({
      fullName: name,
      birthDate,
      email: address,
      password,
    });
    if (problem) return setError(problem);
    setPassword("");
    setOtp("");
    setPending(true);
    startCooldown();
    setNotice(codeSent);
  }

  function verify() {
    if (!isEduEmail(address)) return setError(eduEmailError);
    if (otp.trim() !== DEMO_OTP)
      return setError(
        "Mã không đúng hoặc đã hết hạn. Hãy kiểm tra hoặc gửi lại mã.",
      );
    update(() => {
      const fresh = createInitialState();
      return {
        ...fresh,
        session: true,
        profile: {
          ...fresh.profile,
          fullName: name.trim(),
          email: address,
          birthDate,
          gender: "",
          faculty: "",
          cohort: "",
          bio: "",
          interests: [],
        },
      };
    });
    navigate("/profile?setup=1");
  }

  function resend() {
    if (isCoolingDown()) return;
    setError("");
    startCooldown();
    setNotice(codeSent);
  }

  return (
    <section className="coastal-form-content">
      <h1>{pending ? "Xác minh email sinh viên" : "Tạo tài khoản"}</h1>
      {!pending && (
        <p className="coastal-form-intro">
          Dành cho sinh viên từ 18 tuổi có email trường .edu.vn. Chúng tôi gửi
          mã 6 số để xác thực email.
        </p>
      )}
      {error && <AuthAlert message={error} />}
      {notice && <p role="status">{notice}</p>}
      <form className="pilot-form" onSubmit={submit}>
        {pending ? (
          <>
            <p>
              Bản demo không gửi email thật. Nhập mã <strong>{DEMO_OTP}</strong>{" "}
              để xác minh email sinh viên.
            </p>
            <Field
              label="Email sinh viên (.edu.vn)"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Field
              label="Mã xác minh"
              autoComplete="one-time-code"
              inputMode="numeric"
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              minLength={6}
              maxLength={10}
              required
            />
            <Button type="submit">Xác minh email</Button>
            <div className="pilot-otp-actions">
              <OtpResendButton
                seconds={seconds}
                busy={false}
                onClick={resend}
              />
              <Button
                variant="ghost"
                onClick={() => {
                  setPending(false);
                  setOtp("");
                  setError("");
                  setNotice("");
                }}
              >
                Quay lại
              </Button>
            </div>
            <div className="coastal-form-links">
              <Link to="/login">Đăng nhập</Link>
            </div>
          </>
        ) : (
          <>
            <div className="form-grid">
              <Field
                label="Họ và tên"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={80}
              />
              <Field
                label="Ngày sinh"
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                required
              />
            </div>
            <Field
              label="Email sinh viên (.edu.vn)"
              type="email"
              placeholder="ten@truong.edu.vn"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Field
              label="Mật khẩu"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
            <Button type="submit">Tạo tài khoản</Button>
            <div className="coastal-form-links">
              <Link to="/login">Đăng nhập</Link>
            </div>
          </>
        )}
      </form>
      {!pending && (
        <p className="auth-disclaimer">
          Bản mô phỏng cục bộ — mật khẩu không được lưu.
        </p>
      )}
      {(demoNotice || storageWarning) && (
        <p role="status">{demoNotice || storageWarning}</p>
      )}
    </section>
  );
}
