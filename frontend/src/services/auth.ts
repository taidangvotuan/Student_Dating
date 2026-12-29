import { ageAt } from "./models";
import { translate, type Locale } from "../i18n";

// Change together with the database consent trigger when publishing new terms.
export const TERMS_VERSION = "2026-12-29";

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

export function birthDateError(
  value: string,
  locale: Locale = "vi",
): string | undefined {
  const date = new Date(`${value}T00:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  )
    return translate(locale, "error.invalidBirthDate");
  if (ageAt(value) < 18 || ageAt(value) > 100)
    return translate(locale, "error.ageRange");
}

export function validateLogin(
  values: LoginValues,
  locale: Locale = "vi",
): LoginErrors {
  const errors: LoginErrors = {};
  if (!/^[^\s@]+@[^\s@]+\.edu\.vn$/i.test(values.email.trim()))
    errors.email = translate(locale, "error.loginEduEmail");
  if (values.password.length < 8)
    errors.password = translate(locale, "error.passwordMin");
  return errors;
}

export const getEduEmailError = (locale: Locale = "vi") =>
  translate(locale, "error.eduEmail");

export const eduEmailError = getEduEmailError("vi");

/** The first problem with a signup form, checked in the pilot signup's order. */
export function signupError(
  values: SignupValues,
  locale: Locale = "vi",
): string | undefined {
  if (!isEduEmail(values.email)) return getEduEmailError(locale);
  const dateError = birthDateError(values.birthDate, locale);
  if (dateError) return dateError;
  if (values.fullName.trim().length < 2)
    return translate(locale, "error.fullNameMin");
  if (values.password.length < 8) return translate(locale, "error.passwordMin");
}
