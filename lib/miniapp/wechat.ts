import { MiniappError } from "./core";

let cachedToken:
  | { appId: string; value: string; expiresAt: number }
  | undefined;

export function wechatAppId() {
  const value = process.env.WECHAT_MINIAPP_APP_ID ?? process.env.MINIAPP_APP_ID;
  if (!value)
    throw new MiniappError(503, "WECHAT_NOT_CONFIGURED", "微信服务尚未配置。");
  return value;
}

async function accessToken() {
  const appId = wechatAppId();
  if (cachedToken?.appId === appId && cachedToken.expiresAt > Date.now())
    return cachedToken.value;
  const secret =
    process.env.WECHAT_MINIAPP_APP_SECRET ?? process.env.MINIAPP_APP_SECRET;
  if (!secret)
    throw new MiniappError(503, "WECHAT_NOT_CONFIGURED", "微信服务尚未配置。");
  const response = await fetch(
    "https://api.weixin.qq.com/cgi-bin/stable_token",
    {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grant_type: "client_credential",
        appid: appId,
        secret,
        force_refresh: false,
      }),
    },
  );
  if (!response.ok)
    throw new MiniappError(502, "WECHAT_UNAVAILABLE", "微信服务暂时不可用。");
  const data = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!data.access_token)
    throw new MiniappError(
      502,
      "WECHAT_TOKEN_FAILED",
      "请检查微信服务配置和接口权限。",
    );
  cachedToken = {
    appId,
    value: data.access_token,
    expiresAt: Date.now() + Math.max(0, (data.expires_in ?? 7200) - 120) * 1000,
  };
  return data.access_token;
}

export async function wechatPost(path: string, payload: unknown) {
  const token = await accessToken();
  try {
    return await fetch(
      `https://api.weixin.qq.com/${path}?access_token=${encodeURIComponent(token)}`,
      {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
  } catch {
    // Do not expose request URLs containing access tokens through error logs.
    throw new MiniappError(
      502,
      "WECHAT_UNAVAILABLE",
      "微信服务请求未确认，请稍后查看状态。",
    );
  }
}

export async function prepareWechat() {
  await accessToken();
}

export async function generateEntryCode(scene: string, envVersion: string) {
  const response = await wechatPost("wxa/getwxacodeunlimit", {
    scene,
    page: "pages/entry/index",
    check_path: envVersion === "release",
    env_version: envVersion,
    width: 430,
  });
  if (
    !response.ok ||
    !response.headers.get("content-type")?.startsWith("image/")
  )
    throw new MiniappError(
      502,
      "QRCODE_FAILED",
      "生成小程序码失败，请检查 AppID、页面版本和接口权限。",
    );
  return new Uint8Array(await response.arrayBuffer());
}
