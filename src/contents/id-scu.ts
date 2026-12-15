import type { PlasmoCSConfig } from "plasmo"
import { initSkip2FaBridge } from "~features/skip-2fa/id-scu-skip2fa-bridge"
import { initChangePasswd } from "~features/skip-2fa/id-scu-skip-change-passwd"

export const config: PlasmoCSConfig = {
  matches: ["*://id.scu.edu.cn/*"],
  run_at: "document_start",
}

// 必须同步注册监听，避免页面登录响应早于异步设置加载完成
initSkip2FaBridge()
initChangePasswd()
