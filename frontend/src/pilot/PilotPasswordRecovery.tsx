import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Button, Field } from "../components/ui";
import { isEduEmail } from "./api";
import { AuthAlert } from "./AuthAlert";
import { OtpResendButton, useOtpCooldown } from "./OtpResend";
import { usePilot } from "./PilotProvider";

const callbackKeys = ["error", "error_code", "error_description"];

function callbackErrorMessage() {
  const url = new URL(window.location.href);
  const fragment = new URLSearchParams(url.hash.slice(1));
  const hasError = callbackKeys.some(
    (key) => url.searchParams.has(key) || fragment.has(key),
  );
  if (!hasError) return "";
  const code = url.searchParams.get("error_code") || fragment.get("error_code");
  return code === "otp_expired"
    ? "Liên kết hoặc mã khôi phục đã hết hạn hoặc đã được dùng. Hãy yêu cầu mã mới."
    : "Liên kết khôi phục không hợp lệ. Hãy yêu cầu mã mới.";
}

function clearCallbackError() {
  const url = new URL(window.location.href);
  const fragment = new URLSearchParams(url.hash.slice(1));
  if (callbackKeys.some((key) => fragment.has(key))) url.hash = "";
  for (const key of [...callbackKeys, "code"]) url.searchParams.delete(key);
  window.history.replaceState(window.history.state, "", url);
}

export function PilotPasswordRecovery() {
  const { auth, ready, recoveryVerified, recoveryExpiresAt, clearRecovery } =
    usePilot();
  const [callbackError] = useState(callbackErrorMessage);
  const [callbackBlocked, setCallbackBlocked] = useState(
    Boolean(callbackError),
  );
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [stage, setStage] = useState<"request" | "code" | "done">("request");
  const [error, setError] = useState(callbackError);
  const [codeError, setCodeError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<
    "send" | "verify" | "update" | "signout" | null
  >(null);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const cooldown = useOtpCooldown();
  const address = email.trim().toLowerCase();
  const canSetPassword = recoveryVerified && !callbackBlocked;
  const wasVerified = useRef(false);

  useEffect(() => {
    if (canSetPassword) {
      wasVerified.current = true;
    } else if (wasVerified.current && stage !== "done") {
      wasVerified.current = false;
      setStage("request");
      setPassword("");
      setCode("");
      setCodeError("");
      setNotice("");
      setError(
        "Phiên khôi phục đã hết hạn. Mã đã xác minh không dùng lại được; hãy gửi mã mới.",
      );
    }
  }, [canSetPassword, stage]);

  useEffect(() => {
    if (!callbackError) return;
    clearRecovery();
    clearCallbackError();
  }, [callbackError, clearRecovery]);

  function enterCode() {
    if (!isEduEmail(address)) {
      setError("Vui lòng nhập email sinh viên của tài khoản.");
      return;
    }
    clearRecovery();
    setError("");
    setNotice("");
    setCode("");
    setCodeError("");
    setStage("code");
  }

  async function sendCode() {
    if (busy || cooldown.isCoolingDown()) return;
    if (!isEduEmail(address)) {
      setError("Vui lòng nhập email sinh viên của tài khoản.");
      return;
    }
    clearRecovery();
    setError("");
    setNotice("");
    setCodeError("");
    setBusy("send");
    try {
      const result = await auth.resetPasswordForEmail(address, {
        redirectTo: new URL("/reset-password", window.location.origin).href,
      });
      if (result.error) {
        if (
          result.error.status === 429 ||
          result.error.code === "over_email_send_rate_limit"
        ) {
          cooldown.start();
          setError(
            "Bạn gửi yêu cầu quá nhanh. Hãy đợi 60 giây rồi thử lại, hoặc nhập mã đã nhận.",
          );
        } else {
          setError("Chưa gửi được mã khôi phục. Vui lòng thử lại.");
        }
        return;
      }
      cooldown.start();
      setCode("");
      setStage("code");
      setNotice(
        "Mã khôi phục 6 chữ số đã được gửi nếu email hợp lệ. Kiểm tra hộp thư trường hoặc thư rác (mã có hiệu lực 10 phút).",
      );
    } catch {
      setError("Không kết nối được với dịch vụ gửi mã. Vui lòng thử lại.");
    } finally {
      setBusy(null);
    }
  }

  async function verifyCode() {
    if (!isEduEmail(address) || !/^\d{6}$/.test(code.trim())) {
      setCodeError("Nhập email sinh viên và mã khôi phục gồm 6 chữ số.");
      return;
    }
    setBusy("verify");
    setError("");
    setCodeError("");
    setNotice("");
    try {
      const result = await auth.verifyOtp({
        email: address,
        token: code.trim(),
        type: "recovery",
      });
      if (result.error || !result.data.session) {
        setCodeError(
          "Mã không đúng, đã dùng hoặc đã hết hạn. Kiểm tra email mới nhất hoặc gửi lại mã.",
        );
        return;
      }
      setCallbackBlocked(false);
      setCode("");
      setNotice("Mã hợp lệ. Hãy đặt mật khẩu mới.");
    } catch {
      setError("Không xác minh được mã do lỗi kết nối. Vui lòng thử lại.");
    } finally {
      setBusy(null);
    }
  }

  async function finishSignout() {
    setBusy("signout");
    try {
      const result = await auth.signOut({ scope: "local" });
      if (result.error) throw result.error;
      setLogoutFailed(false);
      setError("");
      setNotice("Đã đổi mật khẩu và đăng xuất. Vui lòng đăng nhập lại.");
    } catch {
      let localSessionCleared = false;
      try {
        const current = await auth.getSession();
        localSessionCleared = !current.error && !current.data.session;
      } catch {
        localSessionCleared = false;
      }
      setLogoutFailed(!localSessionCleared);
      setNotice(
        localSessionCleared
          ? "Mật khẩu đã đổi và bạn đã đăng xuất trên thiết bị này."
          : "",
      );
      setError(
        localSessionCleared
          ? "Máy chủ chưa xác nhận đăng xuất hoàn tất. Bạn có thể đăng nhập lại."
          : "Mật khẩu đã đổi, nhưng chưa xác nhận được trạng thái đăng xuất. Hãy thử đăng xuất lại.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function updatePassword() {
    if (
      !canSetPassword ||
      !recoveryExpiresAt ||
      Date.now() >= recoveryExpiresAt
    ) {
      clearRecovery();
      setError(
        "Phiên khôi phục đã hết hạn. Hãy xác minh mã mới trước khi đặt mật khẩu.",
      );
      return;
    }
    setBusy("update");
    setError("");
    setNotice("");
    try {
      const result = await auth.updateUser({ password });
      if (result.error) {
        if (result.error.code === "same_password") {
          setError("Mật khẩu mới phải khác mật khẩu hiện tại.");
        } else if (result.error.code === "weak_password") {
          setError(
            "Mật khẩu chưa đủ mạnh. Hãy dùng mật khẩu dài hơn, có chữ, số và ký tự đặc biệt.",
          );
        } else if (
          result.error.status === 401 ||
          result.error.code === "session_not_found"
        ) {
          clearRecovery();
          setError("Phiên khôi phục đã hết hạn. Hãy gửi và xác minh mã mới.");
        } else {
          setError("Chưa đổi được mật khẩu. Vui lòng thử lại.");
        }
        return;
      }
      clearRecovery();
      setStage("done");
      await finishSignout();
    } catch {
      setError(
        "Không kết nối được với dịch vụ đổi mật khẩu. Vui lòng thử lại.",
      );
    } finally {
      setBusy(null);
      setPassword("");
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (canSetPassword) void updatePassword();
    else if (stage === "code") void verifyCode();
    else void sendCode();
  }

  if (!ready)
    return (
      <main className="pilot-center">
        <p role="status">Đang kiểm tra phiên khôi phục…</p>
      </main>
    );
  return (
    <section className="coastal-form-content">
      <h1>
        {canSetPassword || stage === "done"
          ? "Đặt lại mật khẩu"
          : stage === "code"
            ? "Nhập mã khôi phục"
            : "Quên mật khẩu"}
      </h1>
      {error && <AuthAlert message={error} />}
      {notice && <p role="status">{notice}</p>}
      {stage === "done" ? (
        <div className="pilot-form">
          {logoutFailed ? (
            <Button
              disabled={Boolean(busy)}
              onClick={() => void finishSignout()}
            >
              {busy ? "Đang đăng xuất…" : "Thử đăng xuất lại"}
            </Button>
          ) : (
            !busy && (
              <div className="coastal-form-links">
                <Link to="/login">Đăng nhập</Link>
              </div>
            )
          )}
        </div>
      ) : (
        <form className="pilot-form" onSubmit={submit}>
          {canSetPassword ? (
            <Field
              label="Mật khẩu mới"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              value={password}
              disabled={Boolean(busy)}
              onChange={(event) => setPassword(event.target.value)}
            />
          ) : (
            <>
              {stage === "request" && (
                <p>
                  Nhập email sinh viên để nhận mã 6 chữ số. Nếu tải lại trang sau khi
                  xác minh, hãy gửi mã mới vì mã cũ đã được dùng.
                </p>
              )}
              <Field
                label="Email sinh viên (.edu.vn)"
                type="email"
                autoComplete="username"
                value={email}
                required
                disabled={Boolean(busy) || stage === "code"}
                onChange={(event) => setEmail(event.target.value)}
              />
              {stage === "code" && (
                <div className="pilot-recovery-code">
                  <Field
                    label="Mã khôi phục"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    minLength={6}
                    maxLength={6}
                    value={code}
                    required
                    aria-invalid={Boolean(codeError)}
                    aria-describedby={
                      codeError ? "recovery-code-error" : undefined
                    }
                    disabled={Boolean(busy)}
                    onChange={(event) => {
                      setCode(event.target.value);
                      setCodeError("");
                    }}
                  />
                  {codeError && (
                    <AuthAlert
                      id="recovery-code-error"
                      title="Mã chưa hợp lệ"
                      message={codeError}
                    />
                  )}
                </div>
              )}
            </>
          )}
          <Button
            type="submit"
            disabled={
              Boolean(busy) ||
              (!canSetPassword && stage === "request" && cooldown.seconds > 0)
            }
          >
            {busy === "send"
              ? "Đang gửi mã…"
              : busy === "verify"
                ? "Đang xác minh…"
                : busy === "update" || busy === "signout"
                  ? "Đang lưu mật khẩu…"
                  : canSetPassword
                    ? "Lưu mật khẩu"
                    : stage === "code"
                      ? "Xác minh mã"
                      : cooldown.seconds > 0
                        ? `Gửi mã sau ${cooldown.seconds} giây`
                        : "Gửi mã khôi phục"}
          </Button>
          {!canSetPassword &&
            (stage === "code" ? (
              <div className="pilot-otp-actions">
                <OtpResendButton
                  seconds={cooldown.seconds}
                  busy={Boolean(busy)}
                  onClick={() => void sendCode()}
                />
                <Button
                  variant="ghost"
                  disabled={Boolean(busy)}
                  onClick={() => {
                    setStage("request");
                    setCode("");
                    setCodeError("");
                    setNotice("");
                    setError("");
                  }}
                >
                  Dùng email khác
                </Button>
              </div>
            ) : (
              <Button
                variant="secondary"
                disabled={Boolean(busy)}
                onClick={enterCode}
              >
                Đã có mã? Nhập mã
              </Button>
            ))}
          <div className="coastal-form-links">
            <Link to="/login">Quay lại đăng nhập</Link>
          </div>
        </form>
      )}
    </section>
  );
}
