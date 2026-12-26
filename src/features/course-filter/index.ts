import { RENDER_EVENT, type CourseFilters } from "./courses"
import {
  gridDays,
  gridSections,
  matchesTeachers,
  restrictionOptions,
  teacherNames,
  timeMatcher
} from "./criteria"
import { createFilterPanel, showFilterModal } from "./panel"
import { addVisibilityControls } from "./visibility"

// 筛选状态的 sessionStorage 键：随标签页存续，切换选课页/整页跳转后自动恢复筛选
const FILTER_STATE_KEY = "scuPlusCourseFilterState"

// 扩展 Window 接口
declare global {
  interface Window {
    scuCourseFilterLoaded?: boolean
  }
}

export function initCourseFilter(defaults?: CourseFilters): void {
  if (window.scuCourseFilterLoaded) return
  window.scuCourseFilterLoaded = true

  const CAMPUS_LIST: string[] = ["江安", "望江", "华西", "其他"]
  let selectedTimeGrid: boolean[][] = gridDays.map(() =>
    gridSections.map(() => false)
  )
  let campusFilterValue: string = ""
  let teacherWhiteList: string[] = []
  let teacherBlackList: string[] = []
  let restrictionFilters: string[] = []
  let useFilter: boolean = false
  let visibility: ReturnType<typeof addVisibilityControls> | undefined

  function findCourseTableBody(): HTMLElement | null {
    const byId =
      document.getElementById("xirxkxkbody") ||
      document.getElementById("fakcxkbody")
    if (byId) return byId
    // 兜底按课程行特征（kcId 复选框）定位 tbody，避免误注入到无关表格
    const checkbox: HTMLElement | null = document.querySelector(
      'input[type="checkbox"][name="kcId"]'
    )
    return checkbox ? (checkbox.closest("tbody") as HTMLElement | null) : null
  }

  function groupCourseRows(): HTMLTableRowElement[][] {
    const tbody = findCourseTableBody()
    const groups: HTMLTableRowElement[][] = []
    if (!tbody) return groups

    // 附属班在嵌套表中，不能把它的外层容器算作主课的第二次排课。
    for (const section of [tbody, ...tbody.querySelectorAll("tbody")]) {
      let current: HTMLTableRowElement[] | undefined
      for (const row of Array.from(section.children) as HTMLTableRowElement[]) {
        if (row.querySelector("table")) {
          current = undefined
          continue
        }
        if (
          row.dataset.scuCourse ||
          row.querySelector('input[type="checkbox"][name="kcId"]')
        ) {
          current = [row]
          groups.push(current)
        } else if (current) current.push(row)
      }
    }
    return groups
  }

  function getCourseTimesForGroup(rows: HTMLTableRowElement[]): string[] {
    const headings = rows[0].closest("table")?.tHead?.rows[0]?.cells
    const timeLast =
      headings?.[headings.length - 1]?.textContent?.trim() === "上课时间"
    return rows.map((row) => {
      // 非选课期可能没有地点列，跨行的第二次排课也可能只有一个单元格。
      const last = row.cells[row.cells.length - 1]?.textContent?.trim() ?? ""
      if (
        timeLast ||
        row.cells.length === 1 ||
        /(?:周|星期)[一二三四五六七日天]/.test(last)
      )
        return last
      return row.cells[row.cells.length - 2]?.textContent?.trim() ?? ""
    })
  }

  function getCourseCampusForGroup(rows: HTMLTableRowElement[]): string[] {
    const campusSet: Set<string> = new Set<string>()
    rows.forEach((row) => {
      const tds: NodeListOf<HTMLTableCellElement> = row.querySelectorAll("td")
      if (tds.length > 0) {
        // 最后一列为上课地点
        const locationText =
          (row.dataset.scuPlace ?? "") + (tds[tds.length - 1].textContent || "")
        CAMPUS_LIST.forEach((c) => {
          if (locationText.includes(c)) campusSet.add(c)
        })
      }
    })
    // 位置文本无法识别校区时归入“其他”，避免启用校区筛选后这类课程被整体隐藏
    if (campusSet.size === 0) campusSet.add("其他")
    return Array.from(campusSet)
  }

  function getCourseTeacherForGroup(rows: HTMLTableRowElement[]): string[] {
    // 教师单元格带有原生悬浮详情，合授教师按完整姓名匹配。
    return rows.flatMap((row) =>
      Array.from(row.querySelectorAll("td[onmouseenter]")).flatMap((cell) =>
        teacherNames(cell.textContent ?? "")
      )
    )
  }

  function getCourseRestrictionForGroup(rows: HTMLTableRowElement[]): string {
    if (rows[0].dataset.scuRestriction !== undefined)
      return rows[0].dataset.scuRestriction
    const checkbox =
      rows[0].querySelector<HTMLInputElement>('input[name="kcId"]')
    if (checkbox?.value) {
      try {
        const data = JSON.parse(checkbox.value)
        if (typeof data?.xkxzsm === "string") return data.xkxzsm
      } catch {
        // 旧版页面可能只提供单元格提示文本。
      }
    }

    for (const row of rows) {
      const spanWithTitle = row.querySelector(
        "span[title]"
      ) as HTMLElement | null
      if (spanWithTitle) {
        const t: string = (spanWithTitle.getAttribute("title") || "").trim()
        if (t) return t
      }
    }
    return ""
  }

  function restrictionsForGroup(rows: HTMLTableRowElement[]): string[] {
    return restrictionOptions(getCourseRestrictionForGroup(rows))
  }

  function filterCoursesByAllFilters(): void {
    updateFilterLabels()
    const groups = groupCourseRows()
    const matchesTime = timeMatcher(selectedTimeGrid)
    const filterTeachers = teacherWhiteList.length || teacherBlackList.length
    const matchesFilters = (rows: HTMLTableRowElement[]) =>
      (!matchesTime || getCourseTimesForGroup(rows).every(matchesTime)) &&
      (!campusFilterValue ||
        getCourseCampusForGroup(rows).includes(campusFilterValue)) &&
      (!filterTeachers ||
        matchesTeachers(
          getCourseTeacherForGroup(rows),
          teacherWhiteList,
          teacherBlackList
        )) &&
      (!restrictionFilters.length ||
        restrictionsForGroup(rows).some((item) =>
          restrictionFilters.includes(item)
        ))
    let visible = 0

    for (const rows of groups) {
      const inRange = visibility?.matches(rows[0]) ?? true
      const checked = rows[0].querySelector('input[name="kcId"]:checked')
      const allFit =
        !!checked || (inRange && (!useFilter || matchesFilters(rows)))
      if (allFit) visible++
      rows.forEach((row) => row.classList.toggle("scu-course-hidden", !allFit))
    }
    for (const nested of findCourseTableBody()?.querySelectorAll("table") ??
      []) {
      nested
        .closest("tr")
        ?.classList.toggle(
          "scu-course-hidden",
          !nested.querySelector("tbody > tr:not(.scu-course-hidden)")
        )
    }
    visibility?.update(visible, groups.length)
  }

  // 筛选状态持久化：sessionStorage 随标签页存续，切页/整页跳转后恢复
  function persistState(): void {
    try {
      sessionStorage.setItem(
        FILTER_STATE_KEY,
        JSON.stringify({
          time: selectedTimeGrid,
          campus: campusFilterValue,
          white: teacherWhiteList,
          black: teacherBlackList,
          restrict: restrictionFilters,
          apply: useFilter
        })
      )
    } catch (e) {
      // 存储不可用时静默降级为不持久化
    }
  }

  function restoreState(): void {
    try {
      const raw: string | null = sessionStorage.getItem(FILTER_STATE_KEY)
      if (!raw) return
      const s = JSON.parse(raw) as Record<string, unknown>
      if (Array.isArray(s.time) && s.time.length === 7) {
        selectedTimeGrid = s.time.map((row: unknown) => {
          const arr: boolean[] = Array(gridSections.length).fill(false)
          if (Array.isArray(row)) {
            row.forEach((v: unknown, i: number) => {
              if (i < arr.length) arr[i] = Boolean(v)
            })
          }
          return arr
        })
      }
      if (typeof s.campus === "string") campusFilterValue = s.campus
      if (Array.isArray(s.white))
        teacherWhiteList = s.white.filter(
          (x): x is string => typeof x === "string"
        )
      if (Array.isArray(s.black))
        teacherBlackList = s.black.filter(
          (x): x is string => typeof x === "string"
        )
      if (Array.isArray(s.restrict))
        restrictionFilters = s.restrict
          .filter((x): x is string => typeof x === "string")
          .flatMap(restrictionOptions)
      useFilter = Boolean(s.apply)
    } catch (e) {
      // 状态损坏时忽略，使用默认值
    }
  }

  function updateFilterLabels(): void {
    const time = selectedTimeGrid.flatMap((day, i) =>
      day.flatMap((selected, j) =>
        selected ? [`周${gridDays[i]} ${gridSections[j].join("-")}节`] : []
      )
    )
    const teachers = [
      teacherWhiteList.length && `白 ${teacherWhiteList.length}`,
      teacherBlackList.length && `黑 ${teacherBlackList.length}`
    ]
      .filter(Boolean)
      .join(" / ")
    function label(
      id: string,
      name: string,
      value: string | number,
      details = ""
    ) {
      const button = document.getElementById(id)
      if (!button) return
      const text = useFilter && value ? `${name} · ${value}` : name
      if (button.textContent !== text) button.textContent = text
      button.title = value
        ? (useFilter ? "" : "未应用：") + (details || value)
        : name
    }
    label("cf-time", "时间", time.length, time.join("、"))
    label("cf-campus", "校区", campusFilterValue)
    label(
      "cf-restrict",
      "限制",
      restrictionFilters.length,
      restrictionFilters.map(restrictionLabel).join("\n")
    )
    label("cf-teacher", "教师", teachers)
  }

  function applyFilters(enabled: boolean): void {
    useFilter = enabled
    document.querySelector<HTMLInputElement>("#cf-apply")!.checked = enabled
    persistState()
    filterCoursesByAllFilters()
  }

  function confirmFilters(): void {
    document.querySelector(".scu-filter-modal")?.remove()
    applyFilters(true)
  }

  function createPanel(): void {
    if (document.getElementById("scu-filter-panel")) return
    const panel = createFilterPanel()
    panel
      .querySelector("#cf-time")
      ?.addEventListener("click", showTimeGridModal)
    panel
      .querySelector("#cf-campus")
      ?.addEventListener("click", showCampusFilterModal)
    panel
      .querySelector("#cf-restrict")
      ?.addEventListener("click", showRestrictionFilterModal)
    panel
      .querySelector("#cf-teacher")
      ?.addEventListener("click", showTeacherFilterModal)
    const apply = panel.querySelector<HTMLInputElement>("#cf-apply")!
    apply.checked = useFilter
    apply.onchange = () => applyFilters(apply.checked)
    if (defaults && document.documentElement.dataset.scuCourses) {
      visibility = addVisibilityControls(
        panel,
        defaults,
        filterCoursesByAllFilters
      )
    }
  }

  function showTimeGridModal(): void {
    const draft = selectedTimeGrid.map((day) => day.slice())

    const gridDaysHeader: string = gridDays
      .map((d) => `<th>周${d}</th>`)
      .join("")
    const rowsHtml: string = gridSections
      .map(
        (sec, sIdx) => `
      <tr>
        <td>${sec.join("-")}</td>
        ${gridDays.map((d, dIdx) => `<td><button type="button" class="cf-cell" data-day="${dIdx}" data-sec="${sIdx}" aria-label="周${d} ${sec.join("-")}节" aria-pressed="${draft[dIdx][sIdx]}"></button></td>`).join("")}
      </tr>`
      )
      .join("")

    const modal = showFilterModal(
      "cf-time",
      "可上课时间",
      `
      <table border="1" cellpadding="6" style="border-collapse:collapse;">
        <thead><tr><th>节/周</th>${gridDaysHeader}</tr></thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>`
    )

    const cells = modal.querySelectorAll<HTMLButtonElement>(".cf-cell")
    cells.forEach((cell) => {
      const day = Number(cell.dataset.day)
      const section = Number(cell.dataset.sec)
      cell.onclick = () => {
        draft[day][section] = !draft[day][section]
        cell.setAttribute("aria-pressed", String(draft[day][section]))
      }
    })
    document.getElementById("cf-time-ok")!.onclick = () => {
      selectedTimeGrid = draft
      confirmFilters()
    }
    document.getElementById("cf-time-clear")!.onclick = () => {
      draft.forEach((day) => day.fill(false))
      cells.forEach((cell) => cell.setAttribute("aria-pressed", "false"))
    }
  }

  function showCampusFilterModal(): void {
    const modal = showFilterModal(
      "cf-campus",
      "校区筛选",
      `
      <select id="cf-campus-select" aria-label="校区" style="width:100%"><option value="">全部校区</option></select>`
    )
    const select = modal.querySelector<HTMLSelectElement>("#cf-campus-select")!
    for (const campus of CAMPUS_LIST) select.add(new Option(campus, campus))
    select.value = campusFilterValue
    document.getElementById("cf-campus-ok")!.onclick = () => {
      campusFilterValue = select.value
      confirmFilters()
    }
  }

  function showTeacherFilterModal(): void {
    const allTeachersSet = new Set(
      groupCourseRows().flatMap(getCourseTeacherForGroup)
    )
    const modal = showFilterModal(
      "cf-teacher",
      "教师筛选",
      `
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
        <select id="cf-teacher-select" aria-label="授课教师" style="flex:1;min-width:120px;"></select>
        <button id="cf-teacher-add">加入白名单</button>
        <button id="cf-teacher-exclude" class="scu-secondary">加入黑名单</button>
      </div>
      <div id="cf-teacher-list" style="background:var(--scu-surface-dim,#f5f5f5);padding:8px;border-radius:4px;min-height:40px;"></div>`
    )

    const white = new Set(teacherWhiteList)
    const black = new Set(teacherBlackList)
    const select = modal.querySelector<HTMLSelectElement>("#cf-teacher-select")!
    for (const teacher of allTeachersSet)
      select.add(new Option(teacher, teacher))
    const listDiv = document.getElementById("cf-teacher-list")!

    function renderList(): void {
      listDiv.replaceChildren()
      for (const [label, names] of [
        ["白名单", white],
        ["黑名单", black]
      ] as const) {
        const row = document.createElement("div")
        row.style.cssText =
          "display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-height:32px"
        row.textContent = label + "：" + (names.size ? "" : "无")
        for (const name of names) {
          const remove = document.createElement("button")
          remove.className = "scu-secondary"
          remove.textContent = `${name} ×`
          remove.title = `从${label}移除${name}`
          remove.onclick = () => {
            names.delete(name)
            renderList()
          }
          row.append(remove)
        }
        listDiv.append(row)
      }
    }

    function moveTo(target: Set<string>) {
      if (!select.value) return
      ;(target === white ? black : white).delete(select.value)
      target.add(select.value)
      renderList()
    }
    const add = modal.querySelector<HTMLButtonElement>("#cf-teacher-add")!
    const exclude = modal.querySelector<HTMLButtonElement>(
      "#cf-teacher-exclude"
    )!
    add.disabled = exclude.disabled = !allTeachersSet.size
    add.onclick = () => moveTo(white)
    exclude.onclick = () => moveTo(black)
    document.getElementById("cf-teacher-ok")!.onclick = () => {
      teacherWhiteList = [...white]
      teacherBlackList = [...black]
      confirmFilters()
    }
    renderList()
  }

  function restrictionLabel(option: string): string {
    return option === "；" ? "无" : option
  }

  function showRestrictionFilterModal(): void {
    const modal = showFilterModal(
      "cf-restrict",
      "选课限制筛选",
      `
      <div id="cf-restrict-list" style="max-height:58vh;overflow:auto;"></div>`
    )

    // 已选项置顶，即使切换页签后新的查询结果不含该条件，也仍能取消。
    const options = new Set(groupCourseRows().flatMap(restrictionsForGroup))
    const ordered = new Set([
      ...restrictionFilters,
      ...[...options].sort((a, b) => a.length - b.length)
    ])
    const list = modal.querySelector<HTMLElement>("#cf-restrict-list")!
    if (!ordered.size) list.textContent = "暂无可选条件"
    for (const value of ordered) {
      const label = document.createElement("label")
      label.style.cssText =
        "display:flex;align-items:flex-start;gap:8px;margin:0;padding:8px;white-space:pre-line;overflow-wrap:anywhere;border-bottom:1px solid var(--scu-line,#ddd);cursor:pointer"
      const box = document.createElement("input")
      box.type = "checkbox"
      box.value = value
      box.checked = restrictionFilters.includes(value)
      label.append(box, restrictionLabel(value))
      list.append(label)
    }
    const boxes = list.querySelectorAll("input")
    document.getElementById("cf-restrict-ok")!.onclick = () => {
      restrictionFilters = [...boxes]
        .filter((box) => box.checked)
        .map((box) => box.value)
      confirmFilters()
    }
    document.getElementById("cf-restrict-clear")!.onclick = () => {
      boxes.forEach((box) => {
        box.checked = false
      })
    }
  }

  function refreshTable(): void {
    if (!findCourseTableBody()) return
    createPanel()
    if (useFilter || visibility) filterCoursesByAllFilters()
  }

  // 只有缺少原生渲染事件的旧版页面需要观察 DOM。首次插入表格和后续换页共用同一条路径。
  function watchTableAndRefilter(): void {
    let pending = false
    const hasRows = (node: Node) =>
      node instanceof Element &&
      (node.matches('tr, tbody, table, input[name="kcId"]') ||
        node.querySelector('tbody, input[name="kcId"]'))
    const observer = new MutationObserver((records) => {
      if (
        pending ||
        !records.some((record) => [...record.addedNodes].some(hasRows))
      )
        return
      if (!useFilter && document.getElementById("scu-filter-panel")) return
      pending = true
      window.requestAnimationFrame(() => {
        pending = false
        refreshTable()
      })
    })
    observer.observe(document.body, { childList: true, subtree: true })
  }

  restoreState()
  if (defaults && document.documentElement.dataset.scuCourses) {
    const onRender = () => {
      filterCoursesByAllFilters()
      if (!document.documentElement.dataset.scuCourses) {
        document.removeEventListener(RENDER_EVENT, onRender)
        watchTableAndRefilter()
      }
    }
    document.addEventListener(RENDER_EVENT, onRender)
    document.addEventListener("change", (event) => {
      if ((event.target as Element).matches('input[name="kcId"]'))
        filterCoursesByAllFilters()
    })
    window.addEventListener("storage", (event) => {
      if (event.key !== FILTER_STATE_KEY) return
      restoreState()
      const apply = document.querySelector<HTMLInputElement>("#cf-apply")
      if (apply) apply.checked = useFilter
      filterCoursesByAllFilters()
    })
  } else {
    watchTableAndRefilter()
  }
  refreshTable()
}
