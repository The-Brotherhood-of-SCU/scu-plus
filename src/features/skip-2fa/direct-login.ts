// 参考不高山上（Bugaoshan）的认证流程：
// 拿到 id.scu.edu.cn 的 access_token 后，不通过前端 2FA 页面，
// 在统一认证页面内直接调用 session/save 建立第一方 Cookie 会话，
// 再带 Authorization: Bearer 走 JWT SSO。

const ID_ORIGIN = "https://id.scu.edu.cn";

export const SESSION_SAVE_URL = `${ID_ORIGIN}/api/bff/v1.2/commons/session/save`;
export const DIRECT_SSO_URL =
  `${ID_ORIGIN}/enduser/sp/sso/scdxplugin_jwt23?enterpriseId=scdx&target_url=index`;
export const SKIP_2FA_SSO_RULE_ID = 1001;

const REQUEST_TIMEOUT_MS = 15000;

export interface DirectLoginResult {
  success: boolean;
  url?: string;
  error?: string;
}

/**
 * 使用 DNR 给顶层 SSO 导航临时附加 Authorization 头。
 * 浏览器 fetch 无法在跨域重定向中可靠携带 Cookie/Authorization，
 * 而页面顶层导航会正常携带 id.scu.edu.cn 的第一方 Cookie。
 */
export function buildSkip2FaSsoRule(token: string) {
  return {
    id: SKIP_2FA_SSO_RULE_ID,
    priority: 1,
    action: {
      type: "modifyHeaders" as const,
      requestHeaders: [
        {
          header: "authorization",
          operation: "set" as const,
          value: `Bearer ${token}`,
        },
      ],
    },
    condition: {
      urlFilter: "||id.scu.edu.cn/enduser/sp/sso/scdxplugin_jwt23",
      resourceTypes: ["main_frame" as const],
    },
  };
}

/**
 * 在 id.scu.edu.cn 页面内执行 session/save，确保 Set-Cookie 作为第一方 Cookie 保存。
 */
export async function saveDirectSession(
  token: string,
  fetchImpl: typeof fetch = fetch
): Promise<DirectLoginResult> {
  const sessionResp = await fetchImpl(SESSION_SAVE_URL, {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json, text/plain, */*",
      "Content-Type": "application/json;charset=UTF-8",
      Authorization: `Bearer ${token}`,
    },
    body: "{}",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (sessionResp.status === 401 || sessionResp.status === 403) {
    return { success: false, error: `session/save rejected (${sessionResp.status})` };
  }
  if (!sessionResp.ok) {
    return { success: false, error: `session/save failed (${sessionResp.status})` };
  }

  let sessionJson: any = null;
  try {
    sessionJson = await sessionResp.json();
  } catch {
    // 响应不是 JSON 时按失败处理，避免把未建立会话当成成功
  }
  if (sessionJson?.error?.toString().toLowerCase() === "invalid_token") {
    return { success: false, error: "access token rejected" };
  }
  if (sessionJson?.success !== true) {
    return { success: false, error: "session/save did not return success" };
  }

  return { success: true };
}
