import { MenuIds } from "~constants/menuIds"

import {
  COURSE_ROOT,
  RENDER_EVENT,
  selectedState,
  type CourseMode,
  type Enrollment
} from "../course-filter/courses"
import { addFreeFields } from "./free-search"
import {
  CATALOG_URL,
  catalogLink,
  isCatalogPage,
  loadSchedule,
  matchesPlan,
  planNumber,
  PROGRAM_PAGE,
  programLinkCode,
  readCatalogHash
} from "./model"

export function injectCourseCatalog(menus: HTMLElement): void {
  const entry =
    menus
      .querySelector('a[href="/student/courseSelect/courseSelect/index"]')
      ?.closest("li") ?? document.getElementById("1002001002")
  if (!entry || document.getElementById(MenuIds.COURSE_CATALOG)) return
  const item = document.createElement("li")
  item.id = MenuIds.COURSE_CATALOG
  item.innerHTML = `<a href="${CATALOG_URL}">&nbsp;&nbsp;开课查询<span style="color:var(--scu-accent,#9e1b32)">✦</span></a><b class="arrow"></b>`
  entry.after(item)

  if (location.pathname === PROGRAM_PAGE) addProgramLinks()
  if (!isCatalogPage(location)) return
  const content = document.getElementById("page-content-template")
  if (!content) return
  menus
    .querySelectorAll("li.active")
    .forEach((li) => li.classList.remove("active"))
  item.classList.add("active")
  for (
    let list = item.parentElement;
    list && list !== menus;
    list = list.parentElement
  ) {
    if (list.matches("ul.submenu")) {
      list.style.display = "block"
      list.classList.add("nav-show")
      list.classList.remove("nav-hide")
      list.parentElement?.classList.add("open")
    }
  }
  const crumbs = document.querySelector("#breadcrumbs .breadcrumb")
  if (crumbs)
    crumbs.innerHTML =
      '<li><a href="/index">首页</a></li><li>选课管理</li><li class="active">开课查询</li>'
  document.title = "开课查询 · " + document.title
  void mountCatalog(content)
}

function addProgramLinks(): void {
  const container = document.getElementById("page_scroll")
  if (!container) return
  const style = document.createElement("style")
  style.textContent = `
    #page_scroll .scu-plan-cell {white-space:nowrap}
    #page_scroll th.scu-plan-cell {text-align:center}
    #page_scroll .scu-plan-cell span {user-select:all;cursor:text;font-variant-numeric:tabular-nums;display:inline-block;min-width:12ch}
    #page_scroll .scu-plan-cell a {margin-left:1em}
  `
  document.head.append(style)

  const update = () => {
    const table = container.querySelector<HTMLTableElement>("#sample-table-2")
    const header = table?.tHead?.rows[0]
    const body = table?.tBodies[0]
    if (!header || !body) return
    let column = header.querySelector<HTMLTableCellElement>("th.scu-plan-cell")
    if (!column) {
      const name = [...header.cells].find(
        (cell) => cell.textContent?.trim() === "方案名称"
      )
      if (!name) return
      column = document.createElement("th")
      column.className = "scu-plan-cell"
      column.scope = "col"
      column.textContent = "培养方案号"
      name.before(column)
    }
    const index = column.cellIndex
    const width = header.cells.length
    for (const row of body.querySelectorAll<HTMLTableRowElement>(
      ":scope > tr"
    )) {
      if (row.cells.length === 1 && row.cells[0].colSpan === width - 1)
        row.cells[0].colSpan = width
      if (
        row.cells.length !== width - 1 ||
        row.cells[index]?.classList.contains("scu-plan-cell")
      )
        continue
      const name = row.cells[index]
      const code = programLinkCode(
        name.querySelector("a[onclick]")?.getAttribute("onclick") ?? null
      )
      const cell = row.insertCell(index)
      cell.className = "scu-plan-cell"
      if (!code) continue
      const number = document.createElement("span")
      number.textContent = code
      const open = document.createElement("a")
      open.dataset.scuPlan = code
      open.href = catalogLink(code)
      open.target = "_blank"
      open.rel = "noopener"
      open.textContent = "查开课"
      open.title = "查询培养方案 " + code + " 的开课情况"
      cell.append(number, open)
    }
  }
  update()
  // 一次查询可能返回数千行，忽略本次补列产生的变更，避免再次扫描整个结果集。
  const observer = new MutationObserver(() => {
    update()
    observer.takeRecords()
  })
  observer.observe(container, { childList: true, subtree: true })
}

function prepareReadOnly(
  doc: Document,
  mode: CourseMode,
  requested: string,
  enrolled: Enrollment[]
): void {
  const form = doc.querySelector<HTMLFormElement>('form[name="frm"]')
  const tools = doc.getElementById("div-timetj")
  if (!form || !tools || doc.documentElement.dataset.scuCourses !== "catalog")
    throw new Error("找不到原生课程表单或只读增强脚本")
  if (
    mode === "plan" &&
    !matchesPlan(
      requested,
      doc.URL,
      form.querySelector<HTMLInputElement>('[name="fajhh"]')?.value
    )
  ) {
    throw new PlanMismatchError(
      "教务返回的培养方案与所选方案不符，请重新选择方案。"
    )
  }
  form.removeAttribute("action")
  form.removeAttribute("target")
  form.addEventListener("submit", (event) => event.preventDefault())
  const status = doc.createElement("span")
  status.id = "scu-query-status"
  status.setAttribute("role", "status")
  tools.append(status)
  if (mode === "free") addFreeFields(doc, form)
  form.addEventListener("keydown", (event) => {
    if (
      event.key !== "Enter" ||
      event.isComposing ||
      (event.target as Element).tagName !== "INPUT"
    )
      return
    event.preventDefault()
    doc.getElementById("queryButton")?.click()
  })
  const style = doc.createElement("style")
  style.textContent = `
    #div_kbt, #courseList_div input[name=kcId], #courseList_div input[name=kcId]+.lbl {display:none!important}
    #div_kc_tj {display:flex;flex-direction:column;height:100vh;overflow:hidden!important}
    #div_kc_tj > form {margin:0;max-height:65vh;overflow:auto;flex:none}
    #courseList_div {flex:1;min-height:0;height:auto!important}
    #div_kc_tj > form > .profile-user-info {box-sizing:border-box}
    #div_kc_tj > form > .center {text-align:center}
    #div_kc_tj .center #queryButton {margin:10px 0}
    #div-timetj {padding:0!important}
    #scu-query-status:not(:empty) {display:block;text-align:center;padding-top:6px;color:var(--scu-ink-soft,#555)}
    @media (max-width:1160px) {
      #div_kc_tj .profile-user-info {display:grid;grid-template-columns:repeat(2,auto minmax(0,1fr))}
      #div_kc_tj .profile-info-row {display:contents}
      #div_kc_tj .profile-info-row > div {width:auto;min-width:0}
      #div_kc_tj .profile-info-value :is(input[type=text],select) {box-sizing:border-box;max-width:100%}
    }
    @media (max-width:590px) {
      #div_kc_tj .profile-user-info {grid-template-columns:auto minmax(0,1fr)}
    }
  `
  doc.head.append(style)
  const header = doc.querySelector("#courseList_div thead th")
  if (header) header.textContent = "已选"
  // 非选课期列表可能没有回传已选信息，先用选课学期课表补全，再由通用筛选器更新可见性。
  const supplement = () => {
    for (const row of doc.querySelectorAll<HTMLTableRowElement>(
      "tr[data-scu-course]"
    )) {
      const { scuCourse, scuSection, scuTerm } = row.dataset
      const state = selectedState(
        { course: scuCourse, section: scuSection, term: scuTerm },
        enrolled
      )
      if (state === "section" || row.dataset.scuSelected === "none")
        row.dataset.scuSelected = state
      // 计划学期可能只有学年，不能用实际开课学期补齐原生页的空季别。
      if (mode === "plan") {
        const cell = row.cells[1]
        const year = cell?.textContent
          ?.trim()
          .match(/^(\d{4}-\d{4}学年)季学期$/)?.[1]
        if (year && !cell.childElementCount) cell.textContent = year
      }
    }
  }
  doc.addEventListener(RENDER_EVENT, supplement, true)
  if (doc.querySelector("tr[data-scu-course]"))
    doc.dispatchEvent(new Event(RENDER_EVENT))
}

class PlanMismatchError extends Error {}

async function mountCatalog(content: HTMLElement): Promise<void> {
  const view = document.createElement("section")
  view.id = "scu-catalog-view"
  view.innerHTML = `
    <style>
      #scu-catalog-view .scu-tools, #scu-catalog-view form, #scu-catalog-view label {
        display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin:0;
      }
      #scu-catalog-view [hidden] {display:none!important}
      #scu-catalog-view .scu-tools {margin-bottom:12px; gap:10px 18px}
      #scu-catalog-view select {max-width:min(340px,65vw)}
      #scu-catalog-view .nav-tabs {margin:0}
      #scu-catalog-view input {width:16ch}
      #scu-catalog-view iframe {display:block; border:0; width:100%; min-height:460px}
      #scu-catalog-view iframe:not([data-loaded]) {visibility:hidden}
      #scu-catalog-view small {margin-left:auto; color:var(--scu-ink-soft,#666)}
      #scu-catalog-view [role=status] {color:var(--scu-ink-soft,#555); margin:6px 0}
    </style>
    <div class="scu-tools">
      <ul class="nav nav-tabs">
        <li><a href="#plan">方案选课</a></li>
        <li><a href="#free">自由选课</a></li>
      </ul>
      <form hidden>
        <label for="scu-plans">培养方案</label>
        <select id="scu-plans" aria-label="培养方案"></select>
        <input type="text" inputmode="numeric" pattern="[0-9]+" aria-label="培养方案号" placeholder="输入培养方案号" required>
        <button type="submit" class="btn btn-xs btn-primary btn-round">载入</button>
        <a href="${PROGRAM_PAGE}" target="_blank" rel="noopener">全校方案 ↗</a>
      </form>
      <small>只读</small>
    </div>
    <div role="status">正在读取培养方案…</div>`
  content.replaceChildren(view)

  const form = view.querySelector("form")!
  const select = form.querySelector("select")!
  const input = form.querySelector("input")!
  const apply = form.querySelector("button")!
  const status = view.querySelector<HTMLElement>("[role=status]")!
  const tabs = view.querySelectorAll<HTMLAnchorElement>(".nav-tabs a")
  const frames = new Map<CourseMode, HTMLIFrameElement>()
  const initial = readCatalogHash(location.hash)
  let current: CourseMode | undefined
  // 只有用户明确指定的方案写入地址，自动识别的方案每次从当前课表读取。
  let explicitPlan = initial.code
  const schedule = loadSchedule()

  const resize = () => {
    const frame = view.querySelector<HTMLIFrameElement>("#ifra")
    if (frame)
      frame.style.height =
        Math.max(
          460,
          window.innerHeight - frame.getBoundingClientRect().top - 18
        ) + "px"
  }
  window.addEventListener("resize", resize)
  new ResizeObserver(resize).observe(view.querySelector(".scu-tools")!)

  function show(mode: CourseMode): void {
    current = mode
    form.hidden = mode !== "plan" || !select.options.length
    for (const tab of tabs)
      tab.parentElement!.classList.toggle("active", tab.hash === "#" + mode)
    for (const frame of frames.values()) {
      frame.hidden = true
      frame.removeAttribute("id")
    }
    const requested = mode === "plan" ? planNumber(select.value) : ""
    if (mode === "plan" && !requested) {
      status.textContent = select.options.length
        ? "请选择或输入培养方案号，也可以从全校方案中打开。"
        : "正在读取培养方案…"
      return
    }
    const path =
      COURSE_ROOT +
      mode +
      "Course/index" +
      (requested ? "?fajhh=" + requested : "")
    let frame = frames.get(mode)
    if (frame?.getAttribute("src") !== path) {
      frame?.remove()
      frame = document.createElement("iframe")
      frame.dataset.scuCatalog = mode
      frame.title = mode === "plan" ? "方案选课查询" : "自由选课查询"
      frame.setAttribute("sandbox", "allow-scripts allow-same-origin")
      frame.src = path
      const fail = (message: string) => {
        if (frames.get(mode) !== frame) return
        frames.delete(mode)
        frame.remove()
        if (!frame.hidden) status.textContent = message
      }
      const timeout = window.setTimeout(
        () => fail("教务查询页加载超时，请点击当前页签重试。"),
        15000
      )
      frame.addEventListener("load", async () => {
        window.clearTimeout(timeout)
        const doc = frame.contentDocument
        const snapshot = await schedule
        if (frames.get(mode) !== frame || frame.contentDocument !== doc) return
        try {
          if (!doc || doc.location.pathname !== path.split("?")[0])
            throw new Error("查询页已跳转")
          prepareReadOnly(doc, mode, requested, snapshot.enrolled)
          frame.dataset.loaded = "true"
        } catch (error) {
          console.warn("SCU+ 无法加载原生查询页", error)
          fail(
            error instanceof PlanMismatchError
              ? error.message
              : "原生查询页未就绪，请检查教务登录状态，点击页签重试。"
          )
          return
        }
        if (!frame.hidden) {
          status.textContent = ""
          resize()
        }
      })
      frames.set(mode, frame)
      view.append(frame)
    }
    frame.id = "ifra"
    frame.hidden = false
    status.textContent = frame.dataset.loaded ? "" : "正在加载教务查询页…"
    resize()
  }

  function navigate(mode: CourseMode): void {
    history.replaceState(history.state, "", catalogLink(explicitPlan, mode))
    show(mode)
  }
  for (const tab of tabs)
    tab.onclick = (event) => {
      event.preventDefault()
      navigate(tab.hash === "#plan" ? "plan" : "free")
    }
  function choose(): void {
    explicitPlan = planNumber(select.value)
    input.hidden = apply.hidden = !!explicitPlan
    input.disabled = input.hidden
    if (!explicitPlan) input.focus()
    navigate("plan")
  }
  select.onchange = choose
  form.onsubmit = (event) => {
    event.preventDefault()
    const custom = planNumber(input.value)
    if (!custom) return
    if (![...select.options].some((o) => o.value === custom))
      select.add(new Option(custom, custom), 0)
    select.value = custom
    choose()
  }

  const { plans } = await schedule
  if (explicitPlan && !plans.has(explicitPlan)) plans.set(explicitPlan, "")
  for (const [id, name] of plans)
    select.add(new Option(name ? name + " · " + id : id, id))
  select.add(new Option("手动输入方案号", ""))
  select.value =
    explicitPlan || (plans.size === 1 ? select.options[0].value : "")
  input.hidden = apply.hidden = input.disabled = !!select.value
  if (current !== "free")
    show(current ?? initial.mode ?? (plans.size ? "plan" : "free"))
}
