import { describe, expect, it } from "vitest";
import { createInitialState } from "../mocks/data";
import {
  ACCOUNTS_STORAGE_KEY,
  authenticateAccount,
  loadAccounts,
  registerAccount,
  resetAccountPassword,
  syncAccountProfile,
  type AccountStorage,
} from "./accounts";

function memoryStorage(): AccountStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe("local account auth store", () => {
  it("registers an account without storing the raw password and rejects duplicates", () => {
    const storage = memoryStorage();
    const profile = {
      ...createInitialState().profile,
      fullName: "Đỗ Thanh Hà",
      email: "24520002@gm.uit.edu.vn",
    };

    const created = registerAccount(storage, {
      email: "24520002@gm.uit.edu.vn",
      password: "MySecretPassword!1",
      profile,
    });
    expect(created.ok).toBe(true);

    const raw = storage.getItem(ACCOUNTS_STORAGE_KEY) ?? "";
    expect(raw).not.toContain("MySecretPassword!1");
    expect(raw).not.toContain('"password"');

    const duplicate = registerAccount(storage, {
      email: "24520002@GM.UIT.EDU.VN",
      password: "AnotherPassword!2",
      profile,
    });
    expect(duplicate).toEqual({
      ok: false,
      error: "Email sinh viên này đã được đăng ký. Vui lòng đăng nhập.",
    });
  });

  it("requires matching credentials to authenticate and syncs profile updates", () => {
    const storage = memoryStorage();
    const profile = {
      ...createInitialState().profile,
      fullName: "Lê Minh Khoa",
      email: "24520009@gm.uit.edu.vn",
    };
    registerAccount(storage, {
      email: profile.email,
      password: "Password123!",
      profile,
    });

    expect(
      authenticateAccount(storage, "unknown@gm.uit.edu.vn", "Password123!").ok,
    ).toBe(false);
    expect(
      authenticateAccount(storage, profile.email, "WrongPassword!").ok,
    ).toBe(false);

    const okResult = authenticateAccount(
      storage,
      " 24520009@GM.UIT.EDU.VN ",
      "Password123!",
    );
    expect(okResult.ok).toBe(true);

    const updatedProfile = {
      ...profile,
      bio: "Thích cà phê và đọc sách.",
    };
    syncAccountProfile(storage, updatedProfile);
    const saved = loadAccounts(storage);
    expect(saved[0]?.profile.bio).toBe("Thích cà phê và đọc sách.");
  });

  it("resets password hash cleanly without storing plaintext password", () => {
    const storage = memoryStorage();
    const profile = {
      ...createInitialState().profile,
      fullName: "Nguyễn Minh Anh",
      email: "24520015@gm.uit.edu.vn",
    };
    registerAccount(storage, {
      email: profile.email,
      password: "OldPassword123!",
      profile,
    });

    const resetResult = resetAccountPassword(
      storage,
      " 24520015@GM.UIT.EDU.VN ",
      "NewPassword456!",
    );
    expect(resetResult).toEqual({ ok: true, updated: true });

    expect(
      authenticateAccount(storage, profile.email, "OldPassword123!").ok,
    ).toBe(false);
    expect(
      authenticateAccount(storage, profile.email, "NewPassword456!").ok,
    ).toBe(true);

    const raw = storage.getItem(ACCOUNTS_STORAGE_KEY) ?? "";
    expect(raw).not.toContain("NewPassword456!");
    expect(raw).not.toContain('"password"');

    expect(
      resetAccountPassword(storage, "missing@gm.uit.edu.vn", "NewPassword456!"),
    ).toEqual({ ok: true, updated: false });
  });
});
