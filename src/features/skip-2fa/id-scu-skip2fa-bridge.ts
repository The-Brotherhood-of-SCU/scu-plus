import { Actions } from "~constants/actions"
import {
  DIRECT_SSO_URL,
  saveDirectSession,
} from "~features/skip-2fa/direct-login"

const REQUEST_TYPE = "SCU_PLUS_SKIP_2FA_DIRECT_LOGIN"
const RESULT_TYPE = "SCU_PLUS_SKIP_2FA_DIRECT_LOGIN_RESULT"

function isSkip2FaEnabled(): boolean {
  return document.documentElement.dataset.__scu_skip2fa === "true"
}

function postResult(requestId: string, ok: boolean, error?: string): void {
  window.postMessage(
    { source: "scu-plus", type: RESULT_TYPE, requestId, ok, error },
    window.location.origin
  )
}

/**
 * ISOLATED world 桥接：
 * MAIN world 脚本没有 chrome.runtime 权限，检测到登录 token 后通过
 * window.postMessage 发过来，这里在当前页面执行 session/save，
 * 再让 background 安装临时请求头规则，最后顶层跳转 SSO。
 */
export function initSkip2FaBridge(): void {
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return
    const data = event.data
    if (!data || data.source !== "scu-plus" || data.type !== REQUEST_TYPE) return
    if (!isSkip2FaEnabled()) return

    const requestId = typeof data.requestId === "string" ? data.requestId : ""
    const token = data.token
    if (typeof token !== "string" || token.length === 0 || token.length > 8192) {
      console.warn("[SCU+] 跳过2FA：忽略非法登录 token")
      postResult(requestId, false, "invalid token")
      return
    }

    ;(async () => {
      try {
        // 必须在 id.scu.edu.cn 第一方上下文中调用，否则 SameSite Cookie 不会随导航发送
        const sessionResult = await saveDirectSession(token)
        if (!sessionResult.success) {
          console.warn(
            "[SCU+] 跳过2FA直接登录失败，回退正常登录流程:",
            sessionResult.error || "session/save failed"
          )
          postResult(requestId, false, sessionResult.error)
          return
        }

        const response = await chrome.runtime.sendMessage({
          action: Actions.SKIP_2FA_LOGIN,
          token,
        })
        if (!response?.success) {
          console.warn(
            "[SCU+] 跳过2FA直接登录失败，回退正常登录流程:",
            response?.error || "unknown error"
          )
          postResult(requestId, false, response?.error || "unknown error")
          return
        }

        console.log("[SCU+] 跳过2FA直接登录成功，跳转教务系统")
        window.location.replace(DIRECT_SSO_URL)
      } catch (e) {
        console.warn("[SCU+] 跳过2FA直接登录请求异常，回退正常登录流程:", e)
        postResult(requestId, false, String(e))
      }
    })()
  })
}
