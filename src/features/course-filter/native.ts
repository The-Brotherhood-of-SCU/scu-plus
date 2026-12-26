import {
  groupSections,
  identity,
  list,
  RENDER_EVENT,
  seatValue,
  sectionKey,
  selectedState,
  type CourseMode,
  type CourseRow
} from "./courses"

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
  const header = doc.querySelector<HTMLTableRowElement>(
    "#courseList_div > table > thead > tr"
  )
  if (!select?.options || !header?.cells) return
  const index = [...header.cells].findIndex(
    (cell) => cell.textContent?.trim() === "方案课组名"
  )
  if (index < 0) return
  const names = new Map<string, string>()
  for (const option of select.options) {
    if (option.value) names.set(option.value, option.text.trim())
  }
  return { index, names }
}

// 原生函数按 #kyl 二选一生成行，再交给 fillListTable 处理跨行与附属班。
// 只在同步生成行的过程中收集原生参数，复原函数后按响应顺序挂载一次。
function collectBlocks(
  page: NativePage,
  fill: NativePage["fillfakcbody"],
  data: CourseRow,
  field: string,
  sections: Map<string, CourseRow[]>,
  kyl: HTMLInputElement
) {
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
    page.checkKchIsContained = (course) => {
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
  return { blocks, excluded }
}

function render(
  page: NativePage,
  fill: NativePage["fillfakcbody"],
  data: CourseRow,
  mode: CourseMode,
  readOnly: boolean
) {
  const field = mode === "plan" ? "rwfalist" : "rwRxkZlList"
  if (!(field in data)) throw new Error("未识别教务课程列表")
  const sections = groupSections(list(data[field]))
  if (!sections.size) return fill.call(page, { ...data, [field]: [] })
  const kyl = page.document.querySelector<HTMLInputElement>("#kyl")
  if (!kyl) throw new Error("找不到余量开关")
  const { blocks, excluded } = collectBlocks(
    page,
    fill,
    data,
    field,
    sections,
    kyl
  )
  const main: Block[] = []
  const children: Block[] = []
  for (const key of sections.keys()) {
    const block = blocks.get(key)
    if (!block) throw new Error("教务教学班分组不完整")
    if (block[0].zkxh) children.push(block)
    else main.push(block)
  }
  // 查询时教务可能整体替换表格，不能沿用安装增强时的 tbody。
  const body = page.document.querySelector<HTMLTableSectionElement>(
    bodySelector[mode]
  )
  if (!body) throw new Error("找不到课程列表")
  body.replaceChildren()
  for (const block of main) page.fillListTable(...block)
  for (const block of children) page.fillListTable(...block)

  // 收集到的分组不一定都能挂载（例如附属班找不到主课）。核对实际控件后再改写单元格。
  const boxes = body.querySelectorAll<HTMLInputElement>('input[name="kcId"]')
  const pending = new Set(sections.keys())
  for (const box of boxes) {
    if (!pending.delete(box.id)) throw new Error("教学班标识未知或重复")
  }
  if (pending.size) throw new Error("教务课程列表缺少教学班")
  const enrolled = Array.isArray(page.yxkc)
    ? page.yxkc.filter(Boolean).map(identity)
    : []
  const groupColumn =
    mode === "plan" ? planGroupColumn(page.document) : undefined
  for (const box of boxes) {
    const group = sections.get(box.id)!
    const row = box.closest("tr")
    if (!row) throw new Error("找不到教学班所在行")
    const first = group[0]
    const id = identity(first)
    const state = selectedState(id, enrolled)
    const hiddenBySystem = excluded.has(id.course)
    if (groupColumn && row.parentElement === body) {
      const cell = row.cells[groupColumn.index]
      if (cell && !cell.childElementCount && !cell.textContent?.trim()) {
        const labels = new Set(
          group
            .map((r) => groupColumn.names.get(String(r.kzh ?? "")))
            .filter(Boolean)
        )
        if (labels.size) cell.textContent = [...labels].join("、")
      }
    }
    row.dataset.scuSelected =
      hiddenBySystem && state === "none" ? "course" : state
    row.dataset.scuSeats = seatValue(first)
    row.dataset.scuPlace = group
      .map((r) => [r.campusName, r.xqm, r.jxlm, r.jasm].join(" "))
      .join(" ")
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

const bodySelector = { plan: "#fakcxkbody", free: "#xirxkxkbody" }

export function installNativeEnhancements(
  win: Window,
  mode: CourseMode,
  readOnly: boolean
): void {
  const page = win as NativePage
  const doc = win.document
  const fill = page.fillfakcbody
  if (
    !doc.querySelector(bodySelector[mode]) ||
    !doc.querySelector("#kyl") ||
    typeof fill !== "function" ||
    typeof page.fillListTable !== "function" ||
    typeof page.checkKchIsContained !== "function" ||
    doc.documentElement.dataset.scuCourses
  )
    return
  page.fillfakcbody = function (data) {
    const status = readOnly ? doc.getElementById("scu-query-status") : null
    try {
      render(page, fill, data, mode, readOnly)
      if (status) status.textContent = ""
    } catch (error) {
      console.warn("SCU+ 无法增强教务课程列表", error)
      if (readOnly) {
        // 只读页遇到未知结构时不生成可操作的选课行。
        doc.querySelector(bodySelector[mode])?.replaceChildren()
        if (status)
          status.textContent = "暂时无法显示教务课程列表，请刷新页面。"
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
