import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { Button, Field } from "../../components/ui";
import { useDemo } from "../../app/DemoProvider";
import { useI18n } from "../../i18n";
import {
  validateLogin,
  type LoginErrors,
  type LoginValues,
} from "../../services/auth";

export default function AuthPage() {
  const { locale, t } = useI18n();
  const { update, notice, storageWarning } = useDemo();
  const navigate = useNavigate();
  const [values, setValues] = useState<LoginValues>({
    email: "",
    password: "",
  });
  const [errors, setErrors] = useState<LoginErrors>({});
  const [visible, setVisible] = useState(false);
  function set(name: keyof LoginValues, value: string) {
    setValues((old) => ({ ...old, [name]: value }));
    setErrors((old) => ({ ...old, [name]: undefined }));
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const next = validateLogin(values, locale);
    setErrors(next);
    if (Object.keys(next).length) return;
    update((state) => ({ ...state, session: true }));
    navigate("/discover");
  }
  return (
    <section className="coastal-form-content">
      <h1>{t("auth.signInTitle")}</h1>
      <p className="coastal-form-intro">{t("auth.demoLoginSubtitle")}</p>
      <div className="auth-tabs">
        <Link to="/login" className="selected">
          {t("auth.signInTitle")}
        </Link>
        <Link to="/register">{t("auth.tabRegister")}</Link>
      </div>
      <form noValidate onSubmit={submit}>
        <Field
          label={t("common.studentEmail")}
          type="email"
          autoComplete="email"
          placeholder="24520001@gm.uit.edu.vn"
          value={values.email}
          error={errors.email}
          onChange={(e) => set("email", e.target.value)}
          required
        />
        <div className="password-field">
          <Field
            label={t("common.password")}
            type={visible ? "text" : "password"}
            autoComplete="current-password"
            placeholder={t("auth.passwordPlaceholder")}
            value={values.password}
            error={errors.password}
            onChange={(e) => set("password", e.target.value)}
            required
          />
          <Button
            variant="ghost"
            aria-label={
              visible ? t("auth.hidePassword") : t("auth.showPassword")
            }
            onClick={() => setVisible(!visible)}
          >
            {visible ? <EyeOff size={18} /> : <Eye size={18} />}
          </Button>
        </div>
        <Button type="submit" className="full-width">
          {t("auth.demoSignInButton")}
        </Button>
      </form>
      <div className="or-divider">
        <span>{t("common.or")}</span>
      </div>
      <Button
        variant="secondary"
        className="full-width"
        onClick={() => {
          update((s) => ({ ...s, session: true }));
          navigate("/discover");
        }}
      >
        {t("welcome.tryDemo")}
      </Button>
      <p className="auth-disclaimer">{t("auth.demoBanner")}</p>
      {(notice || storageWarning) && (
        <p role="status">{notice || storageWarning}</p>
      )}
    </section>
  );
}
