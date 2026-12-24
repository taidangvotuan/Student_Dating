import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { Button, Field } from "../../components/ui";
import { useDemo } from "../../app/DemoProvider";
import {
  validateLogin,
  type LoginErrors,
  type LoginValues,
} from "../../services/auth";

export default function AuthPage() {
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
    const next = validateLogin(values);
    setErrors(next);
    if (Object.keys(next).length) return;
    update((state) => ({ ...state, session: true }));
    navigate("/discover");
  }
  return (
    <section className="coastal-form-content">
      <h1>Đăng nhập</h1>
      <p className="coastal-form-intro">
        Nhập email sinh viên .edu.vn hoặc mở nhanh bản dùng thử.
      </p>
      <div className="auth-tabs">
        <Link to="/login" className="selected">
          Đăng nhập
        </Link>
        <Link to="/register">Đăng ký</Link>
      </div>
      <form noValidate onSubmit={submit}>
        <Field
          label="Email sinh viên"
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
            label="Mật khẩu"
            type={visible ? "text" : "password"}
            autoComplete="current-password"
            placeholder="Ít nhất 8 ký tự"
            value={values.password}
            error={errors.password}
            onChange={(e) => set("password", e.target.value)}
            required
          />
          <Button
            variant="ghost"
            aria-label={visible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
            onClick={() => setVisible(!visible)}
          >
            {visible ? <EyeOff size={18} /> : <Eye size={18} />}
          </Button>
        </div>
        <Button type="submit" className="full-width">
          Đăng nhập demo
        </Button>
      </form>
      <div className="or-divider">
        <span>hoặc</span>
      </div>
      <Button
        variant="secondary"
        className="full-width"
        onClick={() => {
          update((s) => ({ ...s, session: true }));
          navigate("/discover");
        }}
      >
        Trải nghiệm demo
      </Button>
      <p className="auth-disclaimer">
        Bản mô phỏng cục bộ — mật khẩu không được lưu.
      </p>
      {(notice || storageWarning) && (
        <p role="status">{notice || storageWarning}</p>
      )}
    </section>
  );
}
