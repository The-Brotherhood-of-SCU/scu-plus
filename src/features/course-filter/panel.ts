export function createFilterPanel(): HTMLElement {
  const panel: HTMLDivElement = document.createElement("div")
  panel.id = "scu-filter-panel"
  const style = document.createElement("style")
  style.textContent = `
    tr.scu-course-hidden {display:none!important}
    html[data-scu-courses] #div_kbt {display:none!important}
    /* 原生滚动回调会给表头写入滞后的 translateY，主表改由浏览器直接吸顶。 */
    html[data-scu-courses] #courseList_div > table > thead {
      position:sticky;top:0;z-index:2;transform:none!important;background:var(--scu-surface,#fff)
    }
    .scu-selection {color:var(--scu-accent,#9e1b32);white-space:nowrap}
    #div-timetj [hidden], #scu-filter-panel [hidden], #scu-filter-panel[hidden], #scu-filter-ball[hidden] {display:none!important}
    #scu-filter-panel, #scu-filter-ball {
      position:fixed;right:20px;bottom:20px;z-index:10000;box-shadow:0 6px 18px rgba(0,0,0,.15)
    }
    #scu-filter-panel {
      box-sizing:border-box;width:min(264px,calc(100vw - 28px));max-height:calc(100vh - 28px);overflow:auto;
      border:2px solid var(--scu-accent,#9e1b32);border-radius:8px;background:var(--scu-surface,#fff);color:var(--scu-ink,#333)
    }
    #scu-filter-header, #scu-filter-ball, #cf-time, .scu-filter-modal button:not(.cf-cell) {
      background:var(--scu-accent-fill,#9e1b32);color:#fff
    }
    #scu-filter-header {
      position:sticky;top:0;display:flex;justify-content:space-between;align-items:center;
      padding:8px 10px;cursor:move;user-select:none;touch-action:none
    }
    #scu-filter-panel button, #scu-filter-ball {border:none;cursor:pointer}
    #scu-filter-toggle {background:transparent;color:inherit;font-size:16px}
    #scu-filter-ball {width:56px;height:56px;border-radius:50%;font-size:28px}
    #scu-filter-body, .scu-course-range {display:grid;gap:8px}
    #scu-filter-body {padding:10px}
    #scu-filter-body > button {padding:8px;border-radius:4px;text-align:left}
    #cf-campus {background:var(--scu-c2,#4caf50);color:var(--scu-paper,#171615)}
    #cf-restrict {background:var(--scu-ink,#333);color:var(--scu-paper,#fff)}
    #cf-teacher {background:var(--scu-c4,#ff9800);color:var(--scu-paper,#171615)}
    @media (max-height:420px) {
      #scu-filter-body, .scu-course-range {gap:6px}
      #scu-filter-body > button {padding:4px 8px}
    }
    #scu-filter-body label {display:flex;align-items:center;gap:6px;margin:0;font-size:14px}
    #cf-apply {width:16px;height:16px;margin:0;accent-color:var(--scu-accent,#9e1b32)}
    .scu-course-range {border-top:1px solid var(--scu-line,#ddd);padding-top:8px}
    .scu-course-range label {justify-content:space-between}
    .scu-course-range select {width:166px;max-width:calc(100% - 64px);height:28px;font-size:13px;border-radius:4px}
    .scu-course-range [role=status] {color:var(--scu-ink-soft,#555);text-align:center}
    .scu-course-range [role=status]:empty {display:none}
    .scu-filter-modal {
      position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:20000;
      box-sizing:border-box;max-width:96vw;max-height:90vh;overflow:auto;padding:14px;
      border:1px solid var(--scu-line,#ddd);border-radius:8px;background:var(--scu-surface,#fff);color:var(--scu-ink,#333)
    }
    .scu-filter-modal > strong {display:block;margin-bottom:8px}
    .scu-filter-actions {display:flex;justify-content:flex-end;gap:6px;margin-top:8px}
    .scu-filter-modal button:not(.cf-cell) {border:none;padding:6px 12px;border-radius:4px;cursor:pointer}
    .scu-filter-modal button.scu-secondary {
      background:var(--scu-line,#eee);color:var(--scu-ink,#333)
    }
    .scu-filter-modal button:disabled {opacity:.55;cursor:default}
    #cf-campus-modal {width:220px}
    #cf-teacher-modal {width:min(720px,90vw)}
    #cf-restrict-modal {width:min(920px,92vw)}
    #cf-time-modal :is(th,td) {text-align:center;white-space:nowrap}
    #cf-time-modal .cf-cell {width:100%;min-width:34px;height:30px;border:0;cursor:pointer;background:var(--scu-label-default-bg,#f0f0f0)}
    #cf-time-modal .cf-cell[aria-pressed=true] {background:var(--scu-c2,#4caf50);color:var(--scu-paper,#fff)}
    #cf-time-modal .cf-cell[aria-pressed=true]::after {content:'✓'}
  `
  document.head.append(style)

  panel.innerHTML = `
    <div id="scu-filter-header">
      <span>✦ 选课筛选</span>
      <button type="button" id="scu-filter-toggle" title="收起筛选" aria-label="收起筛选">－</button>
    </div>
    <div id="scu-filter-body">
      <button type="button" id="cf-time">时间</button>
      <button type="button" id="cf-campus">校区</button>
      <button type="button" id="cf-restrict">限制</button>
      <button type="button" id="cf-teacher">教师</button>
      <label><input type="checkbox" id="cf-apply"> 应用筛选</label>
    </div>
  `

  const ball = document.createElement("button")
  ball.type = "button"
  ball.id = "scu-filter-ball"
  ball.textContent = "✦"
  ball.title = "展开选课筛选"
  ball.setAttribute("aria-label", ball.title)
  ball.hidden = true
  document.body.append(panel, ball)

  const toggle = panel.querySelector<HTMLButtonElement>("#scu-filter-toggle")!
  toggle.onclick = ball.onclick = () => {
    panel.hidden = !panel.hidden
    ball.hidden = !panel.hidden
    ;(panel.hidden ? ball : toggle).focus()
  }

  const header = panel.querySelector<HTMLElement>("#scu-filter-header")!
  header.onpointerdown = (start) => {
    if (
      !start.isPrimary ||
      start.button !== 0 ||
      toggle.contains(start.target as Node)
    )
      return
    const rect = panel.getBoundingClientRect()
    header.setPointerCapture(start.pointerId)
    header.onpointermove = (event) => {
      if (event.pointerId !== start.pointerId) return
      panel.style.right = panel.style.bottom = "auto"
      panel.style.left = `clamp(0px, ${rect.left + event.clientX - start.clientX}px, 100vw - ${rect.width}px)`
      panel.style.top = `clamp(0px, ${rect.top + event.clientY - start.clientY}px, 100vh - ${rect.height}px)`
    }
  }
  header.onlostpointercapture = () => {
    header.onpointermove = null
  }
  return panel.querySelector<HTMLElement>("#scu-filter-body")!
}

export function showFilterModal(
  id: string,
  title: string,
  content: string
): HTMLElement {
  document.querySelector(".scu-filter-modal")?.remove()
  const modal = document.createElement("div")
  modal.id = `${id}-modal`
  modal.className = "scu-filter-modal"
  modal.setAttribute("role", "dialog")
  modal.setAttribute("aria-label", title)
  modal.innerHTML = `
    <strong>${title}</strong>
    ${content}
    <div class="scu-filter-actions">
      <button id="${id}-ok">确定</button>
      ${id === "cf-time" || id === "cf-restrict" ? `<button id="${id}-clear">清空</button>` : ""}
      <button id="${id}-cancel" class="scu-secondary">取消</button>
    </div>`
  modal.querySelector<HTMLButtonElement>(`#${id}-cancel`)!.onclick = () =>
    modal.remove()
  document.body.append(modal)
  return modal
}
