import {
  COURSE_ROOT,
  courseMode,
  identity,
  sectionKey,
  type CourseMode,
  type CourseRow,
  type Enrollment
} from "../course-filter/courses"

export const CATALOG_URL = "/index?scu-plus-catalog=1"
export const PROGRAM_PAGE =
  "/student/comprehensiveQuery/search/trainProgram/index"

export function isCatalogPage(location: Location): boolean {
  return (
    location.pathname === "/index" &&
    new URLSearchParams(location.search).get("scu-plus-catalog") === "1"
  )
}

// 正常选课也使用 id=ifra 和相同子页面。必须同时确认父页面和插件创建的标记。
export function isCatalogFrame(win: Window): boolean {
  const mode = courseMode(win.location.pathname)
  return (
    !!mode &&
    win.parent === win.top &&
    win.frameElement?.getAttribute("data-scu-catalog") === mode &&
    isCatalogPage(win.parent.location)
  )
}

export function planNumber(raw: unknown): string {
  const code =
    typeof raw === "string" || Number.isSafeInteger(raw)
      ? String(raw).trim()
      : ""
  return /^\d+$/.test(code) ? code : ""
}

export function catalogLink(code: string, mode?: CourseMode): string {
  const plan = planNumber(code)
  if (!plan) return mode ? `${CATALOG_URL}#${mode}` : CATALOG_URL
  return `${CATALOG_URL}#${mode === "free" ? "free&" : ""}plan=${plan}`
}

export function readCatalogHash(hash: string): {
  mode?: CourseMode
  code: string
} {
  const params = new URLSearchParams(hash.slice(1))
  const mode = params.has("free")
    ? "free"
    : params.has("plan")
      ? "plan"
      : undefined
  return { mode, code: planNumber(params.get("plan")) }
}

export function matchesPlan(
  requested: string,
  url: string,
  formCode: string | undefined
): boolean {
  return (
    !!requested &&
    new URL(url).searchParams.get("fajhh") === requested &&
    formCode === requested
  )
}

// 方案名称和计划名称分别调用 info(方案号, 1) 和 info(方案号, 2)。只读前者，不执行脚本。
export function programLinkCode(handler: string | null): string {
  return handler?.match(/^\s*info\(\s*(\d+)\s*,\s*1\s*\)\s*;?\s*$/)?.[1] ?? ""
}

export function readSchedule(data: unknown) {
  const plans = new Map<string, string>()
  const enrolled = new Map<string, Enrollment>()
  const addPlan = (raw: unknown, label: unknown) => {
    const code = planNumber(raw)
    const name = typeof label === "string" ? label.trim() : ""
    if (code && !plans.get(code)) plans.set(code, name)
  }
  const addCourse = (raw: unknown) => {
    if (!raw || typeof raw !== "object") return
    const course = raw as CourseRow
    addPlan(course.programPlanNumber, course.programPlanName)
    const item = identity(course)
    if (item.course) enrolled.set(sectionKey(item), item)
  }
  for (const term of Array.isArray(data) ? data : [data]) {
    const groups = Array.isArray(term?.dateList) ? term.dateList : []
    for (const group of [term, ...groups]) {
      addPlan(group?.programPlanCode, group?.programPlanName)
      if (Array.isArray(group?.selectCourseList))
        group.selectCourseList.forEach(addCourse)
    }
    // xkxx 外层的键不含学期，使用明细中的完整标识合并两处课表记录。
    for (const index of Array.isArray(term?.xkxx) ? term.xkxx : [term?.xkxx]) {
      if (index && typeof index === "object")
        Object.values(index).forEach(addCourse)
    }
  }
  return { plans, enrolled: [...enrolled.values()] }
}

export async function loadSchedule() {
  // 行课学期只用于补取培养方案，不能混入选课学期的已选记录。
  const schedule = readSchedule(null)
  for (const path of ["callback", "ajaxStudentSchedule/callback"]) {
    try {
      const response = await fetch(
        COURSE_ROOT + "thisSemesterCurriculum/" + path,
        {
          cache: "no-store",
          signal: AbortSignal.timeout(6500)
        }
      )
      if (!response.ok || response.redirected) continue
      const { plans, enrolled } = readSchedule(await response.json())
      if (path === "callback") schedule.enrolled = enrolled
      if (plans.size) return { plans, enrolled: schedule.enrolled }
    } catch {
      // 课表不可用时仍可使用自由查询和手填方案。
    }
  }
  return schedule
}
