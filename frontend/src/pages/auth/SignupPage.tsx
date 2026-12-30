import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, DateField, Field } from "../../components/ui";
import { useDemo } from "../../app/DemoProvider";
import { useI18n } from "../../i18n";
import { createInitialState } from "../../mocks/data";
import { getEduEmailError, isEduEmail, signupError } from "../../services/auth";
import { Terms, TermsConsent } from "../../components/auth/TermsConsent";
import { AuthAlert } from "../../pilot/AuthAlert";
import { OtpResendButton, useOtpCooldown } from "../../pilot/OtpResend";

/** The demo sends no email, so every demo signup verifies with this code. */
const DEMO_OTP = "123456";

/** Demo signup that follows the pilot flow: details, then a 6-digit email code. */
export default function SignupPage() {
  const { locale, t } = useI18n();
  const { update, notice: demoNotice, storageWarning } = useDemo();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [pending, setPending] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const { seconds, isCoolingDown, start: startCooldown } = useOtpCooldown();
  const address = email.trim().toLowerCase();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (pending) return verify();
    const problem = signupError(
      {
        fullName: name,
        birthDate,
        email: address,
        password,
      },
      locale,
    );
    if (problem) return setError(problem);
    if (!accepted) return setError(t("help.required"));
    setPassword("");
    setOtp("");
    setPending(true);
    startCooldown();
    setNotice(t("auth.demoCodeSent"));
  }

  function verify() {
    if (!isEduEmail(address)) return setError(getEduEmailError(locale));
    if (otp.trim() !== DEMO_OTP) return setError(t("auth.otpInvalid"));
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
    setNotice(t("auth.demoCodeSent"));
  }

  return (
    <section className="coastal-form-content">
      <h1>
        {pending ? t("auth.verifyStudentEmailTitle") : t("auth.signUpTitle")}
      </h1>
      {!pending && (
        <p className="coastal-form-intro">{t("auth.signupSubtitle")}</p>
      )}
      {error && <AuthAlert message={error} />}
      {notice && <p role="status">{notice}</p>}
      <form className="pilot-form" onSubmit={submit}>
        {pending ? (
          <>
            <p>{t("auth.verifyEmailDesc", { email: address })}</p>
            <p className="muted">
              Demo OTP: <strong>{DEMO_OTP}</strong>
            </p>
            <Field
              label={`${t("common.studentEmail")} (.edu.vn)`}
              type="email"
              autoComplete="username"
              value={email}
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
            <Button type="submit">{t("auth.verifyStudentEmailButton")}</Button>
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
                {t("auth.back")}
              </Button>
            </div>
            <div className="coastal-form-links">
              <Link to="/login">{t("auth.signInTitle")}</Link>
            </div>
          </>
        ) : (
          <>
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
            <Field
              label={`${t("common.studentEmail")} (.edu.vn)`}
              type="email"
              placeholder={t("auth.emailPlaceholder")}
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Field
              label={t("common.password")}
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
            <Terms />
            <TermsConsent accepted={accepted} onChange={setAccepted} />
            <Button type="submit">{t("auth.submitSignup")}</Button>
            <div className="coastal-form-links">
              <Link to="/login">{t("auth.signInTitle")}</Link>
            </div>
          </>
        )}
      </form>
      {!pending && <p className="auth-disclaimer">{t("auth.demoBanner")}</p>}
      {(demoNotice || storageWarning) && (
        <p role="status">{demoNotice || storageWarning}</p>
      )}
    </section>
  );
}
