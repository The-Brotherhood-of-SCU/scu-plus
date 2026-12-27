import type { SettingItem } from "~common/types"

export const COURSE_ROOT = "/student/courseSelect/"
export const RENDER_EVENT = "scu-courses-rendered"
export type CourseMode = "plan" | "free"
export type CourseFilters = Pick<
  SettingItem,
  "courseEnrollment" | "courseSeats"
>
export type CourseRow = Record<string, unknown>
export type Enrollment = { term: string; course: string; section: string }
export type Selected = "section" | "course" | "none"

export function courseMode(path: string): CourseMode | undefined {
  if (path === COURSE_ROOT + "planCourse/index") return "plan"
  if (path === COURSE_ROOT + "freeCourse/index") return "free"
}

function text(value: unknown): string {
  return typeof value === "number" ||
    (typeof value === "string" && value !== "null")
    ? String(value).trim()
    : ""
}

export function identity(row: CourseRow): Enrollment {
  const id = (row.id ?? {}) as CourseRow
  return {
    term: text(
      row.termCode ??
        row.zxjxjhh ??
        id.executiveEducationPlanNumber ??
        row.executiveEducationPlanNumber
    ),
    course: text(
      row.courseNum ??
        row.kch ??
        id.coureNumber ??
        id.courseNumber ??
        row.coureNumber ??
        row.courseNumber
    ),
    section: text(
      row.classNum ??
        row.kxh ??
        id.coureSequenceNumber ??
        id.courseSequenceNumber ??
        row.coureSequenceNumber ??
        row.courseSequenceNumber
    )
  }
}

// 教务复选框的 id 也按这一顺序拼接。
export function sectionKey({ course, section, term }: Enrollment): string {
  return `${course}_${section}_${term}`
}

export function selectedState(
  item: Enrollment,
  enrolled: Enrollment[]
): Selected {
  let state: Selected = "none"
  for (const other of enrolled) {
    if (
      item.course !== other.course ||
      (item.term && other.term && item.term !== other.term)
    )
      continue
    if (item.section && item.section === other.section) return "section"
    state = "course"
  }
  return state
}

export function visibleSection(
  selected: Selected,
  seats: string,
  filters: CourseFilters
): boolean {
  if (filters.courseEnrollment === "course" && selected !== "none") return false
  if (filters.courseEnrollment === "section" && selected === "section")
    return false
  if (filters.courseSeats === "all") return true
  if (!seats || !Number.isFinite(Number(seats))) return false
  return filters.courseSeats === "available"
    ? Number(seats) > 0
    : Number(seats) <= 0
}

export function list(value: unknown): unknown[] {
  if (value == null || value === "") return []
  const rows = typeof value === "string" ? JSON.parse(value) : value
  if (rows === null) return []
  if (!Array.isArray(rows)) throw new Error("课程列表格式异常")
  return rows
}

// 教务把同一教学班的多次排课拆成多条记录，原生填表依赖同班记录相邻。
export function groupSections(rows: unknown[]): Map<string, CourseRow[]> {
  const sections = new Map<string, CourseRow[]>()
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") throw new Error("无法识别教学班记录")
    const row = raw as CourseRow
    const id = identity(row)
    if (!id.course || !id.section) throw new Error("缺少课程号或课序号")
    const key = sectionKey(id)
    const group = sections.get(key)
    if (group) group.push(row)
    else sections.set(key, [row])
  }
  return sections
}

export function seatValue(row: CourseRow): string {
  return text(row.bkskyl)
}
