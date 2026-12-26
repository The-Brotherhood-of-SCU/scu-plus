import type { PlasmoCSConfig } from "plasmo"
import { isCatalogFrame } from "~features/course-catalog/model"
import { patchFreeSearch } from "~features/course-catalog/free-search"
import { courseMode } from "~features/course-filter/courses"
import { installNativeEnhancements } from "~features/course-filter/native"

export const config: PlasmoCSConfig = {
  matches: [
    "*://zhjw.scu.edu.cn/student/courseSelect/planCourse/index*",
    "*://zhjw.scu.edu.cn/student/courseSelect/freeCourse/index*"
  ],
  all_frames: true,
  run_at: "document_end",
  world: "MAIN"
}

const mode = courseMode(location.pathname)
if (mode) {
  const readOnly = isCatalogFrame(window)
  if (!readOnly || mode !== "free" || patchFreeSearch(window)) {
    installNativeEnhancements(window, mode, readOnly)
  }
}
