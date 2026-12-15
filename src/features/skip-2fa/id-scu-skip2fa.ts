// 此 content script 运行在 MAIN world，用于观察页面登录响应中的 access_token。
// 必须运行在 MAIN world 才能拦截页面的 fetch/XHR 响应（ISOLATED world 的 window.fetch 是独立副本）。
// 检测到 token 后通过 window.postMessage 交给 ISOLATED world 桥接脚本，由 background
// 按不高山上（Bugaoshan）的方式直接请求 session/save + JWT SSO，绕过前端 2FA 页面。
// 开关状态通过 document.documentElement.dataset.__scu_skip2fa 从 ISOLATED world 传入。

const REQUEST_TYPE = "SCU_PLUS_SKIP_2FA_DIRECT_LOGIN";
const RESULT_TYPE = "SCU_PLUS_SKIP_2FA_DIRECT_LOGIN_RESULT";

// 登录成功后页面会立刻用 access_token 请求这些接口并进入 2FA 页面；
// 直接登录期间必须暂缓这些请求，否则服务端会话会被标记为 2factor-pending。
const STALLED_URL_PATTERNS = [
  "/api/bff/v1.2/commons/user_setting_info",
  "/api/bff/v1.2/commons/application_2factor",
  "/api/bff/v1.2/2factor/",
];

function isEnabled(): boolean {
  return document.documentElement.dataset.__scu_skip2fa === "true";
}

function isLoginPage(): boolean {
  const path = window.location.pathname;
  return path.startsWith("/frontend/login") || path === "/login" || path.startsWith("/login/");
}

function resolveUrl(url: string): URL | null {
  try {
    const parsed = new URL(url, window.location.href);
    return parsed.origin === window.location.origin ? parsed : null;
  } catch {
    return null;
  }
}

function shouldInspectUrl(url: string): boolean {
  if (!isEnabled() || !isLoginPage()) return false;
  const parsed = resolveUrl(url);
  return !!parsed && parsed.pathname.startsWith("/api/");
}

function isStalledUrl(url: string): boolean {
  const parsed = resolveUrl(url);
  if (!parsed) return false;
  return STALLED_URL_PATTERNS.some((pattern) => parsed.pathname.startsWith(pattern));
}

function extractAccessToken(json: any): string | null {
  const value =
    json?.data?.access_token ??
    json?.data?.accessToken ??
    json?.access_token ??
    json?.accessToken;
  return typeof value === "string" && value.length > 0 ? value : null;
}

const handledTokens = new Set<string>();

let directLoginInFlight = false;
let currentRequestId = "";
let releaseTimer: number | null = null;
const stalledRequests: Array<() => void> = [];

function releaseStalledRequests(): void {
  directLoginInFlight = false;
  if (releaseTimer !== null) {
    window.clearTimeout(releaseTimer);
    releaseTimer = null;
  }
  const pending = stalledRequests.splice(0);
  for (const run of pending) {
    try {
      run();
    } catch {
      // 释放被暂缓请求失败时忽略，页面仍会按正常流程继续
    }
  }
}

function triggerDirectLogin(token: string, sourceUrl: string, json?: any): void {
  if (!isEnabled()) return;
  if (handledTokens.has(token)) return;
  handledTokens.add(token);
  if (handledTokens.size > 20) {
    const oldest = handledTokens.values().next().value;
    if (oldest) handledTokens.delete(oldest);
  }

  directLoginInFlight = true;
  currentRequestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  if (releaseTimer !== null) window.clearTimeout(releaseTimer);
  // 兜底：桥接脚本异常时，最多暂缓 15 秒后恢复页面原流程
  releaseTimer = window.setTimeout(() => {
    if (directLoginInFlight && currentRequestId) {
      console.warn("[SCU+] 跳过2FA直接登录超时，回退正常登录流程");
      releaseStalledRequests();
    }
  }, 15000);

  console.log("[SCU+] 检测到登录 token，尝试直接完成 SSO 跳过 2FA:", sourceUrl);
  window.postMessage(
    { source: "scu-plus", type: REQUEST_TYPE, requestId: currentRequestId, token },
    window.location.origin
  );
}

function inspectJsonText(text: string, sourceUrl: string): void {
  try {
    const json = JSON.parse(text);
    const token = extractAccessToken(json);
    if (token) triggerDirectLogin(token, sourceUrl);
  } catch {
    // 非 JSON 响应忽略
  }
}

function inspectXhr(xhr: XMLHttpRequest, url: string): void {
  if (xhr.readyState !== 4 || xhr.status !== 200) return;
  try {
    if (xhr.responseType === "" || xhr.responseType === "text") {
      inspectJsonText(xhr.responseText, url);
    } else if (xhr.responseType === "json") {
      const token = extractAccessToken(xhr.response);
      if (token) triggerDirectLogin(token, url);
    }
  } catch {
    // 忽略读取响应失败
  }
}

function onDirectLoginResult(event: MessageEvent): void {
  if (event.source !== window || event.origin !== window.location.origin) return;
  const data = event.data;
  if (!data || data.source !== "scu-plus" || data.type !== RESULT_TYPE) return;
  if (!currentRequestId || data.requestId !== currentRequestId) return;
  if (data.ok !== true) {
    releaseStalledRequests();
  }
}

// 兜底：页面已经把 token 写入 sessionStorage（例如刷新后停留在 second/auth），
// 或登录请求不是由当前页面的 fetch/XHR 封装发出时，仍能直接触发。
function checkStoredToken(): void {
  if (!isEnabled() || !isLoginPage() || directLoginInFlight) return;
  try {
    const token = window.sessionStorage.getItem("token");
    if (token) triggerDirectLogin(token, "sessionStorage");
  } catch {
    // 忽略 sessionStorage 不可用
  }
}

function initSkip2Fa() {
  window.addEventListener("message", onDirectLoginResult);

  // ===== 1. Intercept fetch (观察登录 token，并在直接登录期间暂缓后续 2FA 请求) =====
  const origFetch = window.fetch;
  window.fetch = function (input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const url = typeof input === "string" ? input : (input instanceof URL ? input.href : input.url);
    if (directLoginInFlight && isStalledUrl(url)) {
      return new Promise<Response>((resolve, reject) => {
        stalledRequests.push(() => {
          origFetch.call(window, input, init).then(resolve, reject);
        });
      });
    }
    return origFetch.call(window, input, init).then(async function (response) {
      if (response.ok && shouldInspectUrl(url)) {
        try {
          const text = await response.clone().text();
          inspectJsonText(text, url);
        } catch {
          // 忽略读取响应失败
        }
      }
      return response;
    });
  };

  // ===== 2. Intercept XHR (观察登录 token，并在直接登录期间暂缓后续 2FA 请求) =====
  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (
    method: string,
    url: string | URL,
    async?: boolean,
    username?: string | null,
    password?: string | null
  ) {
    const resolved = typeof url === "string" ? url : (url as URL).href;
    (this as any).__scu_skip_url = resolved;
    if (shouldInspectUrl(resolved)) {
      // 在 open 阶段注册，确保早于页面自己的回调拿到 token 并暂停后续请求
      this.addEventListener("readystatechange", () => {
        try {
          inspectXhr(this, resolved);
        } catch {
          // 忽略监听异常
        }
      });
    }
    return origOpen.call(this, method, url, async as boolean, username, password);
  };

  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body?: Document | XMLHttpRequestBodyInit | null) {
    const xhr = this;
    const url: string = (xhr as any).__scu_skip_url || "";
    if (directLoginInFlight && isStalledUrl(url)) {
      stalledRequests.push(() => {
        origSend.call(xhr, body);
      });
      return;
    }
    if (shouldInspectUrl(url)) {
      xhr.addEventListener("load", function () {
        inspectXhr(xhr, url);
      });
    }
    return origSend.call(this, body);
  };

  checkStoredToken();
  setInterval(checkStoredToken, 1000);
  window.addEventListener("hashchange", checkStoredToken);

  console.log("[SCU+] 2FA direct-login observer injected (main world)");
}

export { initSkip2Fa };
