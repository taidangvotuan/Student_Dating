import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiError, errorText, pilotRequest } from "./api";

afterEach(() => vi.unstubAllGlobals());

it.each([
  ["INTEREST_GROUP_NAME_TAKEN", "nhóm sở thích", "interest group"],
  ["INTEREST_NAME_TAKEN", "sở thích", "interest"],
  ["SEMESTER_NAME_TAKEN", "học kỳ", "semester"],
])(
  "translates %s without showing raw messages",
  async (code, viName, enName) => {
    vi.stubGlobal("fetch", async () =>
      Response.json({ code, error: "raw db text" }, { status: 409 }),
    );
    const error = await pilotRequest(
      "https://api.test",
      "token",
      "/admin",
      z.never(),
    ).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect(errorText(error, "vi").toLowerCase()).toContain(viName);
    expect(errorText(error, "en").toLowerCase()).toContain(enName);
    expect(errorText(error, "en")).not.toContain("raw db text");
  },
);

it("retains status-based errors for non-JSON replies", async () => {
  vi.stubGlobal(
    "fetch",
    async () => new Response("Gateway error", { status: 503 }),
  );
  const error = await pilotRequest(
    "https://api.test",
    "token",
    "/admin",
    z.never(),
  ).catch((err: unknown) => err);
  expect(errorText(error, "en")).toContain("server");
});
