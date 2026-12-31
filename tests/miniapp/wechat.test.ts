import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.resetModules();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("WECHAT_MINIAPP_APP_ID", "synthetic-app");
  vi.stubEnv("WECHAT_MINIAPP_APP_SECRET", "synthetic-secret");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("WeChat QR integration", () => {
  it("gets a stable token and generates a shared entry QR for the selected environment", async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: "synthetic-access",
          expires_in: 7200,
        }),
      })
      .mockResolvedValue({
        ok: true,
        headers: new Headers({ "Content-Type": "image/png" }),
        arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
      });
    const { generateEntryCode } = await import("../../lib/miniapp/wechat");
    expect(
      await generateEntryCode("0123456789abcdef01234567", "develop"),
    ).toEqual(new Uint8Array([1, 2, 3]));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      force_refresh: false,
      grant_type: "client_credential",
    });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      scene: "0123456789abcdef01234567",
      page: "pages/entry/index",
      check_path: false,
      env_version: "develop",
      width: 430,
    });
    await generateEntryCode("0123456789abcdef01234567", "release");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(JSON.parse(fetchMock.mock.calls[2][1].body).check_path).toBe(true);
  });

  it("rejects a JSON permission error instead of downloading it as an image", async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: "synthetic-access",
          expires_in: 7200,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ "Content-Type": "application/json" }),
      });
    const { generateEntryCode } = await import("../../lib/miniapp/wechat");
    await expect(
      generateEntryCode("0123456789abcdef01234567", "release"),
    ).rejects.toMatchObject({ code: "QRCODE_FAILED" });
  });

  it("returns a sanitized error for unconfirmed outbound requests", async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: "synthetic-access",
          expires_in: 7200,
        }),
      })
      .mockRejectedValueOnce(new Error("synthetic-access"));
    const { wechatPost } = await import("../../lib/miniapp/wechat");
    await expect(wechatPost("wxa/getwxacodeunlimit", {})).rejects.toMatchObject(
      { code: "WECHAT_UNAVAILABLE" },
    );
  });
});
