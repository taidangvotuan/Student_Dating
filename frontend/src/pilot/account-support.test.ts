import { afterEach, expect, it, vi } from "vitest";
import { accountResponse, getCommunityRules, supportUrl } from "./api";

afterEach(() => vi.unstubAllGlobals());

it("keeps in-app support usable when the external address is absent or unsafe", () => {
  for (const bad of [
    undefined,
    "",
    "javascript:alert(1)",
    "data:text/html,hello",
    "/relative/path",
    "https://user:password@support.test/",
  ])
    expect(supportUrl.parse(bad)).toBeUndefined();
  expect(supportUrl.parse("https://support.test/help")).toBe(
    "https://support.test/help",
  );
});

it("reads only community rules before sign-up and sends no access token", async () => {
  const fetch = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(
    async () =>
      Response.json({
        status: "success",
        data: { communityRules: "Line 1\nLine 2", version: 1, secret: "staff" },
      }),
  );
  vi.stubGlobal("fetch", fetch);
  const rules = await getCommunityRules(
    "https://api.test",
    new AbortController().signal,
  );
  expect(rules).toEqual({ communityRules: "Line 1\nLine 2" });
  expect(fetch.mock.calls[0][0]).toBe(
    "https://api.test/api/account/community-rules",
  );
  expect(fetch.mock.calls[0][1].headers).not.toHaveProperty("Authorization");
});

it("accepts legacy sessions without a sanction record and validates restriction dates", () => {
  const data = {
    id: "test",
    role: "USER",
    accountStatus: "TAM_KHOA",
    deactivated: false,
    verified: true,
    email: "test@school.edu.vn",
    emailVerified: true,
    canReactivate: false,
  };
  expect(
    accountResponse.parse({ status: "success", data }).restrictionReason,
  ).toBeUndefined();
  expect(
    accountResponse.safeParse({
      status: "success",
      data: { ...data, restrictionEndsAt: "bad" },
    }).success,
  ).toBe(false);
});
