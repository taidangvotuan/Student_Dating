import { expect, it } from "vitest";
import { isEduEmail, signupError, validateLogin } from "./auth";

const valid = {
  email: "24520001@gm.uit.edu.vn",
  password: "Demo12345",
  fullName: "Nguyễn Nhật Minh",
  birthDate: "2004-08-19",
};
it("requires student email and a password to sign in", () => {
  expect(
    validateLogin({ email: "a@gmail.com", password: "123" }),
  ).toMatchObject({ email: expect.any(String), password: expect.any(String) });
  expect(validateLogin(valid)).toEqual({});
});
it("accepts student addresses from any Vietnamese school", () => {
  for (const email of ["sv@hcmus.edu.vn", "a.b@gm.uit.edu.vn"])
    expect(isEduEmail(email)).toBe(true);
  for (const email of [
    "a@gmail.com",
    "a@edu.vn",
    "a@uit.edu.vn.com",
    "a@-x.edu.vn",
  ])
    expect(isEduEmail(email)).toBe(false);
});
it("requires real calendar dates and adult age at signup", () => {
  for (const birthDate of ["2020-01-01", "2004-02-31", "2090-01-01", ""]) {
    expect(signupError({ ...valid, birthDate })).toBeTruthy();
  }
});
it("checks signup fields in the pilot order", () => {
  expect(
    signupError({
      ...valid,
      email: "a@gmail.com",
      birthDate: "",
      fullName: "",
    }),
  ).toMatch(/\.edu\.vn/);
  expect(signupError({ ...valid, birthDate: "", fullName: "" })).toBe(
    "Vui lòng nhập ngày sinh hợp lệ.",
  );
  expect(signupError({ ...valid, fullName: " A ", password: "" })).toBe(
    "Họ và tên cần ít nhất 2 ký tự.",
  );
  expect(signupError({ ...valid, password: "1234567" })).toBe(
    "Mật khẩu cần ít nhất 8 ký tự.",
  );
  expect(signupError(valid)).toBeUndefined();
});
