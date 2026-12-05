import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { Button, Field, SelectField } from "../../components/ui";
import { useDemo } from "../../app/DemoProvider";
import { createInitialState, faculties } from "../../mocks/data";
import {
  validateAuth,
  type AuthErrors,
  type AuthValues,
} from "../../services/auth";

let previousAuthTab: "login" | "signup" | null = null;

export default function AuthPage({ signup = false }: { signup?: boolean }) {
  const { update, notice, storageWarning } = useDemo();
  const navigate = useNavigate();
  const currentTab = signup ? "signup" : "login";
  const [tabGlide] = useState(() => {
    const from = previousAuthTab;
    return from && from !== currentTab ? `from-${from}` : "";
  });
  useEffect(() => {
    previousAuthTab = currentTab;
  }, [currentTab]);
  const [values, setValues] = useState<AuthValues>({
    email: "",
    password: "",
    fullName: "",
    birthDate: "",
    accepted: false,
  });
  const [gender, setGender] = useState("");
  const [faculty, setFaculty] = useState("");
  const [cohort, setCohort] = useState("");
  const [errors, setErrors] = useState<AuthErrors>({});
  const [visible, setVisible] = useState(false);
  function set(name: keyof AuthValues, value: string | boolean) {
    setValues((old) => ({ ...old, [name]: value }));
    setErrors((old) => ({ ...old, [name]: undefined }));
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const next = validateAuth(values, signup);
    setErrors(next);
    if (Object.keys(next).length) return;
    if (signup)
      update(() => {
        const fresh = createInitialState();
        return {
          ...fresh,
          session: true,
          profile: {
            ...fresh.profile,
            fullName: values.fullName.trim(),
            email: values.email.trim(),
            birthDate: values.birthDate,
            gender,
            faculty,
            cohort,
            bio: "",
            interests: [],
          },
        };
      });
    else update((state) => ({ ...state, session: true }));
    navigate(signup ? "/profile?setup=1" : "/discover");
  }
  return (
    <section className="coastal-form-content">
      <h1>{signup ? "Tạo tài khoản" : "Đăng nhập"}</h1>
      <p className="coastal-form-intro">
        {signup
          ? "Dùng email sinh viên .edu.vn để thiết lập hồ sơ thử nghiệm."
          : "Nhập email sinh viên .edu.vn hoặc mở nhanh bản dùng thử."}
      </p>
      <div
        className="auth-tabs"
        data-active={currentTab}
        data-glide={tabGlide || undefined}
      >
        <Link to="/login" className={!signup ? "selected" : ""}>
          Đăng nhập
        </Link>
        <Link to="/register" className={signup ? "selected" : ""}>
          Đăng ký
        </Link>
      </div>
      <form noValidate onSubmit={submit}>
        {signup && (
          <Field
            label="Họ và tên"
            autoComplete="name"
            value={values.fullName}
            error={errors.fullName}
            maxLength={80}
            onChange={(e) => set("fullName", e.target.value)}
            required
          />
        )}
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
            autoComplete={signup ? "new-password" : "current-password"}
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
        {signup && (
          <>
            <div className="form-grid">
              <Field
                label="Ngày sinh"
                type="date"
                value={values.birthDate}
                error={errors.birthDate}
                onChange={(e) => set("birthDate", e.target.value)}
                required
              />
              <SelectField
                label="Giới tính (tùy chọn)"
                value={gender}
                onChange={(e) => setGender(e.target.value)}
              >
                <option value="">Chưa chia sẻ</option>
                <option>Nam</option>
                <option>Nữ</option>
                <option>Khác</option>
              </SelectField>
            </div>
            <div className="form-grid">
              <SelectField
                label="Khoa (tùy chọn)"
                value={faculty}
                onChange={(e) => setFaculty(e.target.value)}
              >
                <option value="">Chọn khoa</option>
                {faculties.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </SelectField>
              <Field
                label="Khóa học (tùy chọn)"
                placeholder="2024"
                value={cohort}
                inputMode="numeric"
                maxLength={4}
                onChange={(e) => setCohort(e.target.value.replace(/\D/g, ""))}
              />
            </div>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={values.accepted}
                onChange={(e) => set("accepted", e.target.checked)}
                aria-describedby={errors.accepted ? "consent-error" : undefined}
              />
              Tôi đủ 18 tuổi và đồng ý dùng dữ liệu thử nghiệm.
            </label>
            {errors.accepted && (
              <p className="error" id="consent-error">
                {errors.accepted}
              </p>
            )}
          </>
        )}
        <Button type="submit" className="full-width">
          {signup ? "Tạo hồ sơ demo" : "Đăng nhập demo"}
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
