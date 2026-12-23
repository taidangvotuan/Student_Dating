import { ageAt } from "./models";

export interface LoginValues {
  email: string;
  password: string;
}
export type LoginErrors = Partial<Record<keyof LoginValues, string>>;

export interface SignupValues {
  fullName: string;
  birthDate: string;
  email: string;
  password: string;
}

/** A student address from any Vietnamese school: name@school.edu.vn or name@sub.school.edu.vn. */
export function isEduEmail(email: string) {
  return /^[^\s@]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+edu\.vn$/i.test(
    email.trim(),
  );
}

export function birthDateError(value: string): string | undefined {
  const date = new Date(`${value}T00:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  )
    return "Vui lòng nhập ngày sinh hợp lệ.";
  if (ageAt(value) < 18 || ageAt(value) > 100)
    return "Student Dating dành cho sinh viên từ 18 đến 100 tuổi.";
}

export function validateLogin(values: LoginValues): LoginErrors {
  const errors: LoginErrors = {};
  if (!/^[^\s@]+@[^\s@]+\.edu\.vn$/i.test(values.email.trim()))
    errors.email = "Sử dụng email sinh viên có đuôi .edu.vn.";
  if (values.password.length < 8)
    errors.password = "Mật khẩu cần ít nhất 8 ký tự.";
  return errors;
}

export const eduEmailError =
  "Vui lòng dùng email sinh viên có đuôi .edu.vn (ví dụ: ten@gm.uit.edu.vn).";

/** The first problem with a signup form, checked in the pilot signup's order. */
export function signupError(values: SignupValues): string | undefined {
  if (!isEduEmail(values.email)) return eduEmailError;
  const dateError = birthDateError(values.birthDate);
  if (dateError) return dateError;
  if (values.fullName.trim().length < 2)
    return "Họ và tên cần ít nhất 2 ký tự.";
  if (values.password.length < 8) return "Mật khẩu cần ít nhất 8 ký tự.";
}
