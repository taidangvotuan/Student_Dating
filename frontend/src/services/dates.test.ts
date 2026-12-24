import { expect, it } from "vitest";
import {
  dateLabel,
  dateTimeLabel,
  formatDay,
  maskDay,
  parseDay,
  timeLabel,
  todayIso,
} from "./dates";

// Built from local parts, so the expectations hold in any time zone.
const morning = new Date(2026, 0, 5, 9, 7).toISOString();

it("shows moments as zero-padded dd/mm/yyyy and 24-hour HH:mm", () => {
  expect(dateLabel(morning)).toBe("05/01/2026");
  expect(timeLabel(morning)).toBe("09:07");
  expect(dateTimeLabel(new Date(2026, 11, 24, 21, 30).toISOString())).toBe(
    "24/12/2026 21:30",
  );
  expect(dateLabel("not a date")).toBe("");
  expect(dateTimeLabel("")).toBe("");
});

it("shows stored days as dd/mm/yyyy without shifting them across time zones", () => {
  expect(formatDay("2004-09-05")).toBe("05/09/2004");
  expect(formatDay("2026-09-01T00:00:00.000Z")).toBe("01/09/2026");
  // Typed text that is not a day yet stays as typed.
  expect(formatDay("12/0")).toBe("12/0");
  expect(formatDay("")).toBe("");
});

it("reads typed dd/mm/yyyy and rejects days that do not exist", () => {
  expect(parseDay("05/09/2004")).toBe("2004-09-05");
  expect(parseDay("5/9/2004")).toBe("2004-09-05");
  expect(parseDay(" 29/02/2004 ")).toBe("2004-02-29");
  expect(parseDay("29/02/2005")).toBeNull();
  expect(parseDay("31/04/2026")).toBeNull();
  expect(parseDay("2004-09-05")).toBeNull();
  expect(parseDay("09/2004")).toBeNull();
  expect(parseDay("")).toBeNull();
});

it("adds slashes to typed digits and keeps the parts typed with slashes", () => {
  expect(maskDay("0")).toBe("0");
  expect(maskDay("0509")).toBe("05/09");
  expect(maskDay("05092004")).toBe("05/09/2004");
  expect(maskDay("050920041")).toBe("05/09/2004");
  expect(maskDay("05/")).toBe("05/");
  expect(maskDay("5/9/2004")).toBe("5/9/2004");
  expect(maskDay("05/09/20041")).toBe("05/09/2004");
  expect(maskDay("a5/0x9/2004/7")).toBe("5/09/2004");
});

it("gives today in the viewer's time zone", () => {
  expect(todayIso(new Date(2026, 1, 3, 23, 59))).toBe("2026-02-03");
});
