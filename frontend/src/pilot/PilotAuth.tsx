import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { Button, DateField, Field } from "../components/ui";
import { TermsConsent } from "../components/auth/TermsConsent";
import { useI18n } from "../i18n";
import { birthDateError, TERMS_VERSION } from "../services/auth";
import { isEduEmail } from "./api";
import { Community, SupportLink } from "./Community";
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
  const { locale, t } = useI18n();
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
  const [accepted, setAccepted] = useState(false);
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
    if (!isEduEmail(address)) return setError(t("error.eduEmail"));
    if (signup && !pending) {
      const dateError = birthDateError(birthDate, locale);
      if (dateError) return setError(dateError);
      if (name.trim().length < 2) return setError(t("error.fullNameMin"));
      if (!accepted) return setError(t("help.required"));
    }
    setBusy(true);
    try {
      if (pending) {
        const result = await auth.verifyOtp({
          email: address,
          token: otp.trim(),
          type: "signup",
        });
        if (result.error) setError(t("auth.otpInvalid"));
      } else {
        const result = signup
          ? await auth.signUp({
              email: address,
              password,
              options: {
                data: {
                  fullname: name.trim(),
                  birthday: birthDate,
                  terms_accepted: accepted,
                  terms_version: TERMS_VERSION,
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
          setError(t("auth.alreadyRegisteredBody"));
        } else if (result.error) {
          if (result.error.code === "email_not_confirmed")
            setConfirmEmail(true);
          else
            setError(
              signup ? t("auth.signupFailed") : t("auth.invalidCredentials"),
            );
        } else if (signup && !result.data.session) {
          setConfirmEmail(true);
          startResendCooldown();
          setNotice(t("auth.otpResent"));
        }
      }
    } catch {
      setError(t("error.network"));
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
      if (result.error) setError(t("auth.otpResendFailed"));
      else {
        startResendCooldown();
        setNotice(t("auth.otpResent"));
      }
    } catch {
      setError(t("error.network"));
    } finally {
      setBusy(false);
    }
  }
  if (!ready)
    return (
      <main className="pilot-center">
        <p role="status">{t("app.checkingSession")}</p>
      </main>
    );
  if (session?.user.email_confirmed_at)
    return <Navigate to={signup ? "/profile" : "/discover"} replace />;
  return (
    <section className="coastal-form-content">
      <h1>
        {pending
          ? t("auth.verifyStudentEmailTitle")
          : signup
            ? t("auth.signUpTitle")
            : t("auth.signInTitle")}
      </h1>
      {!pending && (
        <p className="coastal-form-intro">
          {signup ? t("auth.signupSubtitle") : t("auth.loginSubtitle")}
        </p>
      )}
      {(error || authError) && <AuthAlert message={error || authError} />}
      {notice && <p role="status">{notice}</p>}
      <form className="pilot-form" onSubmit={submit}>
        {pending ? (
          <>
            <p>{t("auth.verifyEmailSpamHint")}</p>
            <Field
              label={`${t("common.studentEmail")} (.edu.vn)`}
              type="email"
              value={address}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Field
              label={t("auth.otpFieldLabel")}
              autoComplete="one-time-code"
              inputMode="numeric"
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              minLength={6}
              maxLength={10}
              required
            />
            <Button type="submit" disabled={busy}>
              {t("auth.verifyStudentEmailButton")}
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
                {t("auth.back")}
              </Button>
            </div>
            {signup && (
              <div className="coastal-form-links">
                <Link to="/login">{t("auth.signInTitle")}</Link>
              </div>
            )}
          </>
        ) : (
          <>
            {signup && (
              <div className="form-grid">
                <Field
                  label={t("common.fullName")}
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  maxLength={80}
                />
                <DateField
                  label={t("common.birthDate")}
                  value={birthDate}
                  onChange={setBirthDate}
                  required
                />
              </div>
            )}
            <Field
              label={`${t("common.studentEmail")} (.edu.vn)`}
              type="email"
              placeholder={t("auth.emailPlaceholder")}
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
              label={t("common.password")}
              type="password"
              autoComplete={signup ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={signup ? 8 : undefined}
              required
            />
            {signup && (
              <>
                <Community />
                <TermsConsent accepted={accepted} onChange={setAccepted} />
              </>
            )}
            <Button type="submit" disabled={busy}>
              {busy
                ? t("mod.processing")
                : signup
                  ? t("auth.submitSignup")
                  : t("auth.submitLogin")}
            </Button>
            <div className="coastal-form-links">
              <Link to={signup ? "/login" : "/register"}>
                {alreadyRegistered
                  ? t("auth.signInTitle")
                  : signup
                    ? t("auth.signInTitle")
                    : `${t("auth.noAccount")} ${t("auth.signUpTitle")}`}
              </Link>
              {(alreadyRegistered || !signup) && (
                <Link to="/forgot-password">{t("auth.forgotPassword")}</Link>
              )}
            </div>
          </>
        )}
      </form>
      {(!signup || pending) && <SupportLink />}
    </section>
  );
}
