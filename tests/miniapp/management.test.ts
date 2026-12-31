import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn(), user: vi.fn() }));
vi.mock("next-auth", () => ({ getServerSession: mocks.session }));
vi.mock("@/lib/auth/config", () => ({ authOptions: {} }));
vi.mock("@/lib/db", () => ({ prisma: { user: { findUnique: mocks.user } } }));
import { requireMiniappManager } from "../../lib/miniapp/management";

function request(method = "GET", origin = "http://localhost:3000") {
  return {
    url: "http://localhost:3000/api/miniapp/management",
    method,
    headers: new Headers({ origin }),
  } as Request;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXTAUTH_URL", "");
  mocks.session.mockResolvedValue({ user: { id: "manager" } });
  mocks.user.mockResolvedValue({
    id: "manager",
    role: "SCHOOL_ADMIN",
    status: "ACTIVE",
  });
});
afterEach(() => vi.unstubAllEnvs());

describe("miniapp management authorization", () => {
  it("checks live account status and allows school admins to configure reminders", async () => {
    expect((await requireMiniappManager(request("PATCH"))).canConfigure).toBe(
      true,
    );
    expect(mocks.user).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "manager" } }),
    );
  });
  it("allows teachers only QR management", async () => {
    mocks.user.mockResolvedValue({
      id: "teacher",
      role: "TEACHER",
      status: "ACTIVE",
    });
    expect((await requireMiniappManager(request())).canConfigure).toBe(false);
  });
  it("rejects logged-out, inactive, student and department accounts", async () => {
    mocks.session.mockResolvedValueOnce(null);
    await expect(requireMiniappManager(request())).rejects.toMatchObject({
      status: 401,
    });
    for (const user of [
      { role: "SCHOOL_ADMIN", status: "INACTIVE" },
      { role: "STUDENT", status: "ACTIVE" },
      { role: "DEPARTMENT_ADMIN", status: "ACTIVE" },
    ]) {
      mocks.user.mockResolvedValue(user);
      await expect(requireMiniappManager(request())).rejects.toMatchObject({
        status: 403,
      });
    }
  });
  it("rejects cross-origin writes before reading a session", async () => {
    await expect(
      requireMiniappManager(request("POST", "https://example.com")),
    ).rejects.toMatchObject({ code: "INVALID_ORIGIN" });
    expect(mocks.session).not.toHaveBeenCalled();
  });
  it("uses the configured public origin behind a reverse proxy", async () => {
    vi.stubEnv("NEXTAUTH_URL", "https://campus.example.test");
    expect(
      (
        await requireMiniappManager(
          request("PATCH", "https://campus.example.test"),
        )
      ).canConfigure,
    ).toBe(true);
    await expect(requireMiniappManager(request("PATCH"))).rejects.toMatchObject(
      { code: "INVALID_ORIGIN" },
    );
  });
});
