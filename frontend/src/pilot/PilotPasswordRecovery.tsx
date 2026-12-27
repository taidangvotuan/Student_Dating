import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Button, Field } from "../components/ui";
import { useI18n } from "../i18n";
import { isEduEmail } from "./api";
import { AuthAlert } from "./AuthAlert";
import { OtpResendButton, useOtpCooldown } from "./OtpResend";
import { usePilot } from "./PilotProvider";

const callbackKeys = ["error", "error_code", "error_description"];

function getCallbackErrorCode(): string | null {
  const url = new URL(window.location.href);
  const fragment = new URLSearchParams(url.hash.slice(1));
  const hasError = callbackKeys.some(
    (key) => url.searchParams.has(key) || fragment.has(key),
  );
  if (!hasError) return null;
  return url.searchParams.get("error_code") || fragment.get("error_code") || "";
}

function clearCallbackError() {
  const url = new URL(window.location.href);
  const fragment = new URLSearchParams(url.hash.slice(1));
  if (callbackKeys.some((key) => fragment.has(key))) url.hash = "";
  for (const key of [...callbackKeys, "code"]) url.searchParams.delete(key);
  window.history.replaceState(window.history.state, "", url);
}

export function PilotPasswordRecovery() {
  const { t } = useI18n();
  const { auth, ready, recoveryVerified, recoveryExpiresAt, clearRecovery } =
    usePilot();
  const [callbackErrorCode] = useState(getCallbackErrorCode);
  const initialCallbackError =
    callbackErrorCode === null
      ? ""
      : callbackErrorCode === "otp_expired"
        ? t("auth.recoveryLinkExpired")
        : t("auth.recoveryLinkInvalid");
  const [callbackBlocked, setCallbackBlocked] = useState(
    callbackErrorCode !== null,
  );
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [stage, setStage] = useState<"request" | "code" | "done">("request");
  const [error, setError] = useState(initialCallbackError);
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
      setError(t("auth.resetExpired"));
    }
  }, [canSetPassword, stage, t]);

  useEffect(() => {
    if (callbackErrorCode === null) return;
    clearRecovery();
    clearCallbackError();
  }, [callbackErrorCode, clearRecovery]);

  function enterCode() {
    if (!isEduEmail(address)) {
      setError(t("error.eduEmail"));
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
      setError(t("error.eduEmail"));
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
          setError(t("auth.rateLimited"));
        } else {
          setError(t("auth.recoveryFailed"));
        }
        return;
      }
      cooldown.start();
      setCode("");
      setStage("code");
      setNotice(t("auth.recoverySent"));
    } catch {
      setError(t("error.network"));
    } finally {
      setBusy(null);
    }
  }

  async function verifyCode() {
    if (!isEduEmail(address) || !/^\d{6}$/.test(code.trim())) {
      setCodeError(t("auth.wrongOtp"));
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
        setCodeError(t("auth.wrongOtp"));
        return;
      }
      setCallbackBlocked(false);
      setCode("");
      setNotice(t("auth.codeValidSetNew"));
    } catch {
      setError(t("error.network"));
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
      setNotice(t("auth.passwordUpdated"));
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
        localSessionCleared ? t("auth.signoutLocalClearedNotice") : "",
      );
      setError(
        localSessionCleared
          ? t("auth.signoutRemoteUnconfirmedError")
          : t("auth.signoutPendingError"),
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
      setError(t("auth.resetExpired"));
      return;
    }
    setBusy("update");
    setError("");
    setNotice("");
    try {
      const result = await auth.updateUser({ password });
      if (result.error) {
        if (result.error.code === "same_password") {
          setError(t("auth.samePassword"));
        } else if (result.error.code === "weak_password") {
          setError(t("auth.weakPassword"));
        } else if (
          result.error.status === 401 ||
          result.error.code === "session_not_found"
        ) {
          clearRecovery();
          setError(t("auth.resetExpired"));
        } else {
          setError(t("auth.resetFailed"));
        }
        return;
      }
      clearRecovery();
      setStage("done");
      await finishSignout();
    } catch {
      setError(t("error.network"));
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
        <p role="status">{t("auth.checkingRecovery")}</p>
      </main>
    );
  return (
    <section className="coastal-form-content">
      <h1>
        {canSetPassword || stage === "done"
          ? t("auth.resetPasswordHeading")
          : stage === "code"
            ? t("auth.recoveryCodeTitle")
            : t("auth.recoveryTitle")}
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
              {busy ? t("mod.processing") : t("auth.retrySignOut")}
            </Button>
          ) : (
            !busy && (
              <div className="coastal-form-links">
                <Link to="/login">{t("auth.signInTitle")}</Link>
              </div>
            )
          )}
        </div>
      ) : (
        <form className="pilot-form" onSubmit={submit}>
          {canSetPassword ? (
            <Field
              label={t("auth.newPassword")}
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
              {stage === "request" && <p>{t("auth.recoveryRequestHint")}</p>}
              <Field
                label={`${t("common.studentEmail")} (.edu.vn)`}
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
                    label={t("auth.recoveryCodeLabel")}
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
                      title={t("auth.invalidCodeTitle")}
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
              ? t("auth.sendingCode")
              : busy === "verify"
                ? t("auth.verifyingCode")
                : busy === "update" || busy === "signout"
                  ? t("auth.savingPassword")
                  : canSetPassword
                    ? t("auth.savePassword")
                    : stage === "code"
                      ? t("auth.verifyRecoveryCode")
                      : cooldown.seconds > 0
                        ? t("auth.sendAfter", { seconds: cooldown.seconds })
                        : t("auth.sendRecoveryCode")}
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
                  {t("auth.changeEmail")}
                </Button>
              </div>
            ) : (
              <Button
                variant="secondary"
                disabled={Boolean(busy)}
                onClick={enterCode}
              >
                {t("auth.haveCode")}
              </Button>
            ))}
          <div className="coastal-form-links">
            <Link to="/login">{t("auth.backToLogin")}</Link>
          </div>
        </form>
      )}
    </section>
  );
}
