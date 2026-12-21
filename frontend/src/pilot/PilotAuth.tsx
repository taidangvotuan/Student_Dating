import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { Button, Field } from "../components/ui";
import { birthDateError } from "../services/auth";
import { isEduEmail } from "./api";
import { AuthAlert } from "./AuthAlert";
import { usePilot } from "./PilotProvider";
import { OtpResendButton, useOtpCooldown } from "./OtpResend";
import { PilotPasswordRecovery } from "./PilotPasswordRecovery";

export function PilotAuth({
  signup = false,
  recovery = false,
  reset = false,
}: {
  signup?: boolean;
  recovery?: boolean;
  reset?: boolean;
}) {
  return recovery || reset ? (
    <PilotPasswordRecovery />
  ) : (
    <PilotCredentials signup={signup} />
  );
}

function PilotCredentials({ signup }: { signup: boolean }) {
  const { auth, authError, ready, session } = usePilot();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState(false);
  const [alreadyRegistered, setAlreadyRegistered] = useState(false);
  const {
    seconds: resendSeconds,
    isCoolingDown,
    start: startResendCooldown,
  } = useOtpCooldown();
  const pending =
    confirmEmail || Boolean(session && !session.user.email_confirmed_at);
  const address = (email || session?.user.email || "").trim().toLowerCase();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setNotice("");
    setAlreadyRegistered(false);
    if (!isEduEmail(address))
      return setError(
        "Vui lòng dùng email sinh viên có đuôi .edu.vn (ví dụ: ten@gm.uit.edu.vn).",
      );
    if (signup && !pending) {
      const dateError = birthDateError(birthDate);
      if (dateError) return setError(dateError);
      if (name.trim().length < 2)
        return setError("Họ và tên cần ít nhất 2 ký tự.");
    }
    setBusy(true);
    try {
      if (pending) {
        const result = await auth.verifyOtp({
          email: address,
          token: otp.trim(),
          type: "signup",
        });
        if (result.error)
          setError(
            "Mã không đúng hoặc đã hết hạn. Hãy kiểm tra hoặc gửi lại mã.",
          );
      } else {
        const result = signup
          ? await auth.signUp({
              email: address,
              password,
              options: {
                data: {
                  fullname: name.trim(),
                  birthday: birthDate,
                },
                emailRedirectTo: new URL("/login", window.location.origin).href,
              },
            })
          : await auth.signInWithPassword({ email: address, password });
        const signupUser = result.data.user;
        const duplicateSignup =
          signup &&
          (result.error?.code === "user_already_exists" ||
            result.error?.code === "email_exists" ||
            (!result.error &&
              !result.data.session &&
              !signupUser?.invited_at &&
              Array.isArray(signupUser?.identities) &&
              signupUser.identities.length === 0));
        if (duplicateSignup) {
          setAlreadyRegistered(true);
          setError(
            "Email này đã được đăng ký. Vui lòng đăng nhập hoặc đặt lại mật khẩu.",
          );
        } else if (result.error) {
          if (result.error.code === "email_not_confirmed")
            setConfirmEmail(true);
          else
            setError(
              signup
                ? "Chưa thể tạo tài khoản. Kiểm tra lại email .edu.vn, ngày sinh (từ 18 tuổi) và mật khẩu."
                : "Email hoặc mật khẩu chưa đúng.",
            );
        } else if (signup && !result.data.session) {
          setConfirmEmail(true);
          startResendCooldown();
          setNotice(
            "Yêu cầu gửi mã đã được tiếp nhận. Kiểm tra hộp thư trường hoặc thư rác.",
          );
        }
      }
    } catch {
      setError("Không kết nối được với dịch vụ đăng nhập. Vui lòng thử lại.");
    } finally {
      setBusy(false);
      setPassword("");
    }
  }
  async function resend() {
    if (busy || isCoolingDown()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await auth.resend({
        type: "signup",
        email: address,
        options: {
          emailRedirectTo: new URL("/login", window.location.origin).href,
        },
      });
      if (result.error) setError("Chưa gửi lại được mã. Vui lòng thử lại sau.");
      else {
        startResendCooldown();
        setNotice(
          "Yêu cầu gửi mã đã được tiếp nhận. Kiểm tra hộp thư trường hoặc thư rác.",
        );
      }
    } catch {
      setError("Không kết nối được với dịch vụ đăng nhập.");
    } finally {
      setBusy(false);
    }
  }
  if (!ready)
    return (
      <main className="pilot-center">
        <p role="status">Đang kiểm tra phiên đăng nhập…</p>
      </main>
    );
  if (session?.user.email_confirmed_at)
    return <Navigate to={signup ? "/profile" : "/discover"} replace />;
  return (
    <section className="coastal-form-content">
      <h1>
        {pending
          ? "Xác minh email sinh viên"
          : signup
            ? "Tạo tài khoản"
            : "Đăng nhập"}
      </h1>
      {!pending && (
        <p className="coastal-form-intro">
          {signup
            ? "Dành cho sinh viên từ 18 tuổi có email trường .edu.vn. Chúng tôi gửi mã 6 số để xác thực email."
            : "Đăng nhập bằng email sinh viên .edu.vn của bạn."}
        </p>
      )}
      {(error || authError) && <AuthAlert message={error || authError} />}
      {notice && <p role="status">{notice}</p>}
      <form className="pilot-form" onSubmit={submit}>
        {pending ? (
          <>
            <p>
              Kiểm tra hộp thư trường và thư rác để lấy mã xác minh. Nếu đã xác
              minh email trước đó, hãy đăng nhập.
            </p>
            <Field
              label="Email sinh viên (.edu.vn)"
              type="email"
              value={address}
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
            <Button type="submit" disabled={busy}>
              Xác minh email
            </Button>
            <div className="pilot-otp-actions">
              <OtpResendButton
                seconds={resendSeconds}
                busy={busy}
                onClick={() => void resend()}
              />
              <Button
                variant="ghost"
                onClick={() => {
                  if (session) void auth.signOut({ scope: "local" });
                  setConfirmEmail(false);
                }}
              >
                Quay lại
              </Button>
            </div>
            {signup && (
              <div className="coastal-form-links">
                <Link to="/login">Đăng nhập</Link>
              </div>
            )}
          </>
        ) : (
          <>
            {signup && (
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
              </>
            )}
            <Field
              label="Email sinh viên (.edu.vn)"
              type="email"
              placeholder="ten@truong.edu.vn"
              autoComplete="username"
              value={email}
              disabled={busy}
              onChange={(e) => {
                setEmail(e.target.value);
                if (alreadyRegistered) {
                  setAlreadyRegistered(false);
                  setError("");
                }
              }}
              required
            />
            <Field
              label="Mật khẩu"
              type="password"
              autoComplete={signup ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={signup ? 8 : undefined}
              required
            />
            <Button type="submit" disabled={busy}>
              {busy ? "Đang xử lý…" : signup ? "Tạo tài khoản" : "Đăng nhập"}
            </Button>
            <div className="coastal-form-links">
              <Link to={signup ? "/login" : "/register"}>
                {alreadyRegistered
                  ? "Đăng nhập"
                  : signup
                    ? "Đăng nhập"
                    : "Chưa có tài khoản? Đăng ký"}
              </Link>
              {(alreadyRegistered || !signup) && (
                <Link to="/forgot-password">Quên mật khẩu?</Link>
              )}
            </div>
          </>
        )}
      </form>
    </section>
  );
}
