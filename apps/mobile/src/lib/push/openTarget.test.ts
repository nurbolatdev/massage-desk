import { describe, expect, it } from "@jest/globals";

import { DAILY_SUMMARY_TYPE, openTarget } from "./openTarget";

const VALID_ID = "123e4567-e89b-12d3-a456-426614174000";

describe("openTarget", () => {
  it("opens the appointment card for created, cancelled and rescheduled pushes with a valid UUID", () => {
    for (const type of [
      "appointment_created",
      "appointment_cancelled",
      "appointment_rescheduled",
    ]) {
      expect(openTarget({ type, appointmentId: VALID_ID })).toEqual({
        kind: "appointment",
        id: VALID_ID,
      });
    }
  });

  it("accepts an uppercase UUID", () => {
    const upperId = VALID_ID.toUpperCase();
    expect(
      openTarget({ type: "appointment_created", appointmentId: upperId }),
    ).toEqual({
      kind: "appointment",
      id: upperId,
    });
  });

  it("opens the appointment card when a valid appointmentId is present without type", () => {
    expect(openTarget({ appointmentId: VALID_ID })).toEqual({
      kind: "appointment",
      id: VALID_ID,
    });
  });

  it("opens Today for a daily_summary push without an appointmentId", () => {
    expect(DAILY_SUMMARY_TYPE).toBe("daily_summary");
    expect(openTarget({ type: "daily_summary" })).toEqual({
      kind: "today",
    });
  });

  it("prefers the appointment card when a valid appointmentId is paired with daily_summary", () => {
    expect(
      openTarget({ type: "daily_summary", appointmentId: VALID_ID }),
    ).toEqual({
      kind: "appointment",
      id: VALID_ID,
    });
  });

  it("returns null for non-object payloads and an empty object", () => {
    expect(openTarget(null)).toBeNull();
    expect(openTarget(undefined)).toBeNull();
    expect(openTarget("appointment")).toBeNull();
    expect(openTarget(123)).toBeNull();
    expect(openTarget([VALID_ID])).toBeNull();
    expect(openTarget({})).toBeNull();
  });

  it("returns null when appointmentId is missing, not a string, empty, or not a UUID", () => {
    expect(openTarget({ type: "appointment_created" })).toBeNull();
    expect(
      openTarget({ type: "appointment_created", appointmentId: 42 }),
    ).toBeNull();
    expect(
      openTarget({ type: "appointment_created", appointmentId: "" }),
    ).toBeNull();
    expect(
      openTarget({ type: "appointment_created", appointmentId: "abc" }),
    ).toBeNull();
    expect(
      openTarget({ type: "appointment_created", appointmentId: null }),
    ).toBeNull();
  });

  it("returns null for an unknown type without a valid appointmentId", () => {
    expect(openTarget({ type: "something_else" })).toBeNull();
  });
});
