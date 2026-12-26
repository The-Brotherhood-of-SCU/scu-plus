import { groupSections, identity, list, RENDER_EVENT, seatValue, sectionKey, selectedState, type CourseMode, type CourseRow } from "./courses"

type Block = [row: CourseRow, html: string, count: number]
interface NativePage extends Window {
  fillfakcbody: (data: CourseRow) => void
  fillListTable: (...block: Block) => void
  checkKchIsContained: (course: string) => boolean
  yxkc?: CourseRow[]
}

// 非选课期 kzm 可能为空，按当前方案的原生下拉框补全名称，不改教务响应或勾选值。
function planGroupColumn(doc: Document) {
  const select = doc.querySelector<HTMLSelectElement>("#kzh")
  const header = doc.querySelector<HTMLTableRowElement>("#courseList_div > table > thead > tr")
  if (!select?.options || !header?.cells) return
  const index = [...header.cells].findIndex(cell => cell.textContent?.trim() === "方案课组名")
  if (index < 0) return
  const names = new Map<string, string>()
  for (const option of select.options) {
    if (option.value) names.set(option.value, option.text.trim())
  }
  return { index, names }
}

// 原生函数按 #kyl 二选一生成行，再交给 fillListTable 处理跨行与附属班。
// 只在同步生成行的过程中收集原生参数，复原函数后按响应顺序挂载一次。
function render(page: NativePage, fill: NativePage["fillfakcbody"], data: CourseRow, field: string,
                body: HTMLTableSectionElement, kyl: HTMLInputElement, readOnly: boolean) {
  const sections = groupSections(list(data[field]))
  if (!sections.size) return fill.call(page, { ...data, [field]: [] })
  const blocks = new Map<string, Block>()
  const excluded = new Set<string>()
  const append = page.fillListTable
  const check = page.checkKchIsContained
  const original = kyl.value
  const buckets: CourseRow[][] = [[], []]
  for (const group of sections.values()) {
    const bucket = Number(group[0].bkskyl) > 0 ? 1 : 0
    buckets[bucket].push(...group)
  }
  try {
    page.checkKchIsContained = course => {
      if (!check.call(page, course)) excluded.add(String(course))
      return true
    }
    page.fillListTable = (...block) => {
      if (!block[0] || !block[1]) return
      blocks.set(sectionKey(identity(block[0])), block)
    }
    for (const [index, rows] of buckets.entries()) {
      if (!rows.length) continue
      kyl.value = String(index)
      fill.call(page, { ...data, [field]: rows })
    }
  } finally {
    page.fillListTable = append
    page.checkKchIsContained = check
    kyl.value = original
  }
  // 先核对全部教学班，再修改列表。原生分组方式变化时不能展示部分结果。
  const main: Block[] = []
  const children: Block[] = []
  for (const key of sections.keys()) {
    const block = blocks.get(key)
    if (!block) throw new Error("教务教学班分组不完整")
    if (block[0].zkxh) children.push(block)
    else main.push(block)
  }
  body.replaceChildren()
  for (const block of main) append.call(page, ...block)
  for (const block of children) append.call(page, ...block)

  const enrolled = Array.isArray(page.yxkc) ? page.yxkc.filter(Boolean).map(identity) : []
  const groupColumn = field === "rwfalist" ? planGroupColumn(page.document) : undefined
  for (const box of body.querySelectorAll<HTMLInputElement>('input[name="kcId"]')) {
    const group = sections.get(box.id)
    const row = box.closest("tr")
    if (!group || !row) throw new Error("未识别教务教学班标识")
    const first = group[0]
    const id = identity(first)
    const state = selectedState(id, enrolled)
    const hiddenBySystem = excluded.has(id.course)
    if (groupColumn && row.parentElement === body) {
      const cell = row.cells[groupColumn.index]
      if (cell && !cell.childElementCount && !cell.textContent?.trim()) {
        const labels = new Set(group.map(r => groupColumn.names.get(String(r.kzh ?? ""))).filter(Boolean))
        if (labels.size) cell.textContent = [...labels].join("、")
      }
    }
    row.dataset.scuSelected = hiddenBySystem && state === "none" ? "course" : state
    row.dataset.scuSeats = seatValue(first)
    row.dataset.scuPlace = group.map(r => [r.campusName, r.xqm, r.jxlm, r.jasm].join(" ")).join(" ")
    // 选课备注 (xkbz) 和选课限制说明是不同的列。
    row.dataset.scuRestriction = String(first.xkxzsm ?? "")
    // 已选同课只供查看，移出原生 kcId 集合，避免参与勾选、冲突或提交计算。
    if (readOnly || hiddenBySystem || state === "section") {
      const cell = box.closest("td")!
      const badge = body.ownerDocument.createElement("span")
      badge.className = "scu-selection"
      cell.replaceChildren(badge)
    }
    row.dataset.scuCourse = id.course
    row.dataset.scuSection = id.section
    row.dataset.scuTerm = id.term
  }
}

export function installNativeEnhancements(win: Window, mode: CourseMode, readOnly: boolean): void {
  const page = win as NativePage
  const doc = win.document
  const body = doc.querySelector<HTMLTableSectionElement>(mode === "plan" ? "#fakcxkbody" : "#xirxkxkbody")
  const kyl = doc.querySelector<HTMLInputElement>("#kyl")
  const fill = page.fillfakcbody
  if (!body || !kyl || typeof fill !== "function" || typeof page.fillListTable !== "function"
      || typeof page.checkKchIsContained !== "function" || doc.documentElement.dataset.scuCourses) return
  const field = mode === "plan" ? "rwfalist" : "rwRxkZlList"
  page.fillfakcbody = function (data) {
    const status = readOnly ? doc.getElementById("scu-query-status") : null
    try {
      if (!(field in data)) throw new Error("未识别教务课程列表")
      render(page, fill, data, field, body, kyl, readOnly)
      if (status) status.textContent = ""
    } catch (error) {
      console.warn("SCU+ 无法增强教务课程列表", error)
      if (readOnly) {
        // 只读页遇到未知结构时不生成可操作的选课行。
        body.replaceChildren()
        if (status) status.textContent = "暂时无法显示教务课程列表，请刷新页面。"
      } else {
        page.fillfakcbody = fill
        delete doc.documentElement.dataset.scuCourses
        fill.call(this, data)
      }
    }
    doc.dispatchEvent(new Event(RENDER_EVENT))
  }
  doc.documentElement.dataset.scuCourses = readOnly ? "catalog" : "selection"
}
