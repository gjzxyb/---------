/// <reference types="vitest/globals" />

import {
  createMiniappSessionToken,
  hashMiniappSessionToken,
  miniappLoginSchema,
  isMiniappSessionActive,
  evaluationAvailability,
  validateMiniappAnswers,
} from "../../lib/miniapp/core";

describe("miniapp authentication core", () => {
  it("accepts the first-login binding payload", () => {
    const parsed = miniappLoginSchema.parse({
      code: "wx-code",
      email: "student@example.com",
      password: "correct horse battery staple",
    });

    expect("email" in parsed && parsed.email).toBe("student@example.com");
  });

  it("creates a token whose stored hash cannot reveal the token", async () => {
    const token = createMiniappSessionToken();

    expect(token).toHaveLength(64);
    expect(await hashMiniappSessionToken(token)).not.toBe(token);
    expect(await hashMiniappSessionToken(token)).toBe(await hashMiniappSessionToken(token));
  });

  it("treats only unexpired sessions as active", () => {
    const now = new Date("2026-12-29T08:00:00.000Z");

    expect(
      isMiniappSessionActive({ expiresAt: new Date("2026-12-30T08:00:00.000Z") }, now),
    ).toBe(true);
    expect(
      isMiniappSessionActive({ expiresAt: new Date("2026-12-28T08:00:00.000Z") }, now),
    ).toBe(false);
  });
});

describe("miniapp evaluation rules", () => {
  const questions = [
    { id: "scale", required: true, type: "SCALE", maxScore: 3 },
    { id: "text", required: false, type: "TEXT", maxScore: null },
  ];

  it("allows empty drafts and reports unanswered required questions on submit", () => {
    expect(validateMiniappAnswers("assignment", [], questions, false)).toEqual([]);
    expect(() => validateMiniappAnswers("assignment", [], questions, true))
      .toThrow(expect.objectContaining({ questionId: "scale" }));
  });

  it("rejects scores that the Web questionnaire never offers", () => {
    expect(() => validateMiniappAnswers("assignment", [{ questionId: "scale", score: 4 }], questions, true))
      .toThrow();
    expect(validateMiniappAnswers("assignment", [{ questionId: "scale", score: 3 }], questions, true))
      .toEqual([{ questionId: "scale", score: 3 }]);
  });

  it("makes submitted and closed assignments read-only", () => {
    const task = { status: "OPEN", startsAt: null, endsAt: null };
    expect(evaluationAvailability(task, "PENDING", "SUBMITTED")).toBe("SUBMITTED");
    expect(evaluationAvailability({ ...task, status: "CLOSED" }, "IN_PROGRESS", "DRAFT")).toBe("CLOSED");
  });
});
