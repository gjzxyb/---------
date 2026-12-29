import {
  createMiniappSessionToken,
  hashMiniappSessionToken,
  miniappLoginSchema,
  isMiniappSessionActive,
} from "@/lib/miniapp/core";

describe("miniapp authentication core", () => {
  it("accepts the first-login binding payload", () => {
    const parsed = miniappLoginSchema.parse({
      code: "wx-code",
      email: "student@example.com",
      password: "correct horse battery staple",
    });

    expect(parsed.email).toBe("student@example.com");
  });

  it("creates a token whose stored hash cannot reveal the token", async () => {
    const token = createMiniappSessionToken();

    expect(token).toHaveLength(64);
    expect(await hashMiniappSessionToken(token)).not.toBe(token);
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
