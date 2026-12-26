import { courseEnrollmentOptions, courseSeatOptions } from "~common/types"

import { visibleSection, type CourseFilters, type Selected } from "./courses"

export function addVisibilityControls(
  panel: HTMLElement,
  defaults: CourseFilters,
  apply: () => void
) {
  const native = document
    .querySelector('#div-timetj [onclick*="changeKyl"]')
    ?.closest("span")
  const controls = document.createElement("div")
  controls.className = "scu-course-range"
  function add(id: string, title: string, options: Record<string, string>) {
    const label = document.createElement("label")
    label.textContent = title
    const select = document.createElement("select")
    select.id = id
    for (const [value, name] of Object.entries(options))
      select.add(new Option(name, value))
    label.append(select)
    controls.append(label)
    return select
  }
  const selection = add("scu-enrollment", "已选课程", courseEnrollmentOptions)
  const seats = add("scu-seats", "课余量", courseSeatOptions)
  const count = document.createElement("span")
  count.setAttribute("role", "status")
  controls.append(count)
  panel.append(controls)

  // 同一选课主页面中的子页共享临时选择，刷新主页面后重新取插件默认值。
  const host = window.frameElement?.ownerDocument ?? document
  const root = host.documentElement
  const sync = () => {
    selection.value = root.dataset.scuEnrollment || defaults.courseEnrollment
    seats.value = root.dataset.scuSeats || defaults.courseSeats
  }
  sync()
  const changed = () => {
    sync()
    apply()
  }
  controls.onchange = () => {
    root.dataset.scuEnrollment = selection.value
    root.dataset.scuSeats = seats.value
    host.dispatchEvent(new Event("scu-course-range"))
  }
  host.addEventListener("scu-course-range", changed)
  window.addEventListener("pagehide", (e) => {
    if (!e.persisted) host.removeEventListener("scu-course-range", changed)
  })

  function update(visible: number, total: number) {
    const active = !!document.documentElement.dataset.scuCourses
    if (native) native.hidden = active
    controls.hidden = !active
    const text = total ? `显示 ${visible} / ${total} 个教学班` : ""
    if (count.textContent !== text) count.textContent = text
  }
  update(0, 0)
  function matches(row: HTMLTableRowElement) {
    const state = row.dataset.scuSelected as Selected | undefined
    if (!state) return true
    const badge = row.querySelector<HTMLElement>(".scu-selection")
    const text =
      state === "section" ? "已选" : state === "course" ? "同课已选" : "-"
    if (badge && badge.textContent !== text) badge.textContent = text
    return visibleSection(state, row.dataset.scuSeats, {
      courseEnrollment: selection.value as CourseFilters["courseEnrollment"],
      courseSeats: seats.value as CourseFilters["courseSeats"]
    })
  }
  return { matches, update }
}
