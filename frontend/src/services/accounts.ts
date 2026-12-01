import { z } from "zod";
import { profileSchema, type Profile } from "./models";

export const ACCOUNTS_STORAGE_KEY = "student-dating:accounts:v1";

export interface AccountStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const storedAccountSchema = z.object({
  email: z.string().email(),
  passwordHash: z.string().min(1),
  profile: profileSchema,
});

const accountsListSchema = z.array(storedAccountSchema);

export type StoredAccount = z.infer<typeof storedAccountSchema>;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function hashPassword(email: string, password: string): string {
  const input = `sd-auth-v1:${normalizeEmail(email)}:${password}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

export function loadAccounts(storage: AccountStorage): StoredAccount[] {
  try {
    const raw = storage.getItem(ACCOUNTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = accountsListSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

function saveAccounts(
  storage: AccountStorage,
  accounts: StoredAccount[],
): boolean {
  try {
    storage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
    return true;
  } catch {
    return false;
  }
}

export function registerAccount(
  storage: AccountStorage,
  input: { email: string; password: string; profile: Profile },
): { ok: true; account: StoredAccount } | { ok: false; error: string } {
  const email = normalizeEmail(input.email);
  const accounts = loadAccounts(storage);
  if (accounts.some((item) => normalizeEmail(item.email) === email)) {
    return {
      ok: false,
      error: "Email sinh viên này đã được đăng ký. Vui lòng đăng nhập.",
    };
  }
  const account: StoredAccount = {
    email,
    passwordHash: hashPassword(email, input.password),
    profile: { ...input.profile, email },
  };
  saveAccounts(storage, [...accounts, account]);
  return { ok: true, account };
}

export function authenticateAccount(
  storage: AccountStorage,
  emailInput: string,
  password: string,
): { ok: true; account: StoredAccount } | { ok: false; error: string } {
  const email = normalizeEmail(emailInput);
  const accounts = loadAccounts(storage);
  const expectedHash = hashPassword(email, password);
  const account = accounts.find(
    (item) =>
      normalizeEmail(item.email) === email &&
      item.passwordHash === expectedHash,
  );
  if (!account) {
    return {
      ok: false,
      error:
        "Email hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại hoặc đăng ký tài khoản mới.",
    };
  }
  return { ok: true, account };
}

export function syncAccountProfile(
  storage: AccountStorage,
  profile: Profile,
): void {
  const email = normalizeEmail(profile.email);
  const accounts = loadAccounts(storage);
  const index = accounts.findIndex(
    (item) => normalizeEmail(item.email) === email,
  );
  if (index === -1) return;
  const next = [...accounts];
  next[index] = { ...next[index], profile: { ...profile, email } };
  saveAccounts(storage, next);
}

export function resetAccountPassword(
  storage: AccountStorage,
  emailInput: string,
  newPassword: string,
): { ok: true; updated: boolean } {
  const email = normalizeEmail(emailInput);
  const accounts = loadAccounts(storage);
  const index = accounts.findIndex(
    (item) => normalizeEmail(item.email) === email,
  );
  if (index === -1) {
    return { ok: true, updated: false };
  }
  const next = [...accounts];
  next[index] = {
    ...next[index],
    passwordHash: hashPassword(email, newPassword),
  };
  saveAccounts(storage, next);
  return { ok: true, updated: true };
}
