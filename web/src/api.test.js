import { test, expect } from "vitest";
import { params, date } from "./api";
test("escapes search text and omits empty filters", () =>
  expect(params({ q: "GET & POST", page: 2, service: "" })).toBe(
    "q=GET+%26+POST&page=2",
  ));
test("UTC display", () =>
  expect(date("2026-12-20T15:30:00+05:30")).toBe("2026-12-20 10:00:00"));
