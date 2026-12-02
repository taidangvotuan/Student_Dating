import { describe, expect, it } from "vitest";
import { createInitialState } from "../mocks/data";
import { profileSchema } from "./models";
import { loadDemo, saveDemo, STORAGE_KEY } from "./storage";

describe("demo persistence boundary", () => {
  it("recovers safely from corrupt or outdated storage", () => {
    for (const raw of ["{", '{"version":0}', '{"version":1,"session":true}']) {
      expect(
        loadDemo({ getItem: () => raw, setItem: () => {} }).recovered,
      ).toBe(true);
    }
  });
  it("does not persist unknown fields such as a password", () => {
    let saved = "";
    const state = { ...createInitialState(), password: "never-save-this" };
    expect(
      saveDemo(
        {
          getItem: () => null,
          setItem: (_key, value) => {
            saved = value;
          },
        },
        state,
      ),
    ).toBe(true);
    expect(saved).not.toContain("password");
    expect(loadDemo({ getItem: () => saved, setItem: () => {} }).state).toEqual(
      createInitialState(),
    );
  });
  it("reports storage denial without crashing", () => {
    expect(
      saveDemo(
        {
          getItem: () => null,
          setItem: () => {
            throw Error("quota");
          },
        },
        createInitialState(),
      ),
    ).toBe(false);
  });
  it("preserves legacy v1 payloads and persists optional photos, orientation, and hidden flag", () => {
    const legacy = createInitialState();
    const legacyResult = loadDemo({
      getItem: (key) => (key === STORAGE_KEY ? JSON.stringify(legacy) : null),
      setItem: () => {},
    });
    expect(legacyResult.recovered).toBe(false);
    expect(legacyResult.state).toEqual(legacy);

    const extended = createInitialState();
    extended.profile = {
      ...extended.profile,
      photos: [
        { url: "/images/minh.jpg", status: "approved" },
        { url: "/images/linh.jpg", status: "pending" },
      ],
      sexualOrientation: "Dị tính",
      hidden: true,
    };

    let stored = "";
    expect(
      saveDemo(
        {
          getItem: () => null,
          setItem: (_key, value) => {
            stored = value;
          },
        },
        extended,
      ),
    ).toBe(true);

    const loaded = loadDemo({ getItem: () => stored, setItem: () => {} });
    expect(loaded.recovered).toBe(false);
    expect(loaded.state.profile).toEqual(extended.profile);

    const tooManyPhotos = {
      ...extended.profile,
      photos: Array.from({ length: 7 }, (_, idx) => ({
        url: `/images/p${idx}.jpg`,
        status: "approved" as const,
      })),
    };
    expect(profileSchema.safeParse(tooManyPhotos).success).toBe(false);
  });

  it("persists optional className, publicVisibility, and extended studentVerification fields cleanly", () => {
    const withVerification = createInitialState();
    withVerification.profile = {
      ...withVerification.profile,
      className: "KTPM2024",
      publicVisibility: {
        sexualOrientation: false,
        connectionGoal: true,
        bio: true,
        interests: false,
      },
    };
    withVerification.studentVerification = {
      status: "pending",
      studentId: "24520001",
      university: "Đại học Công nghệ Thông tin – ĐHQG TP.HCM",
      className: "KTPM2024",
      cohort: "Khóa 19 / 2024",
      notifyOnApproval: true,
    };

    let stored = "";
    expect(
      saveDemo(
        {
          getItem: () => null,
          setItem: (_key, value) => {
            stored = value;
          },
        },
        withVerification,
      ),
    ).toBe(true);

    const loaded = loadDemo({ getItem: () => stored, setItem: () => {} });
    expect(loaded.recovered).toBe(false);
    expect(loaded.state.profile).toEqual(withVerification.profile);
    expect(loaded.state.studentVerification).toEqual(
      withVerification.studentVerification,
    );
  });
});
