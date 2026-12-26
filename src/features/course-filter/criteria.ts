export const gridDays = ["一", "二", "三", "四", "五", "六", "日"]
export const gridSections = [
  [1, 2],
  [3, 4],
  [5, 6],
  [5, 7],
  [8, 9],
  [9, 10],
  [10, 11],
  [10, 12]
]

// 每轮筛选只展开一次。一次排课可以跨格，但每一天的每一节都必须在可用时间内。
export function timeMatcher(grid: boolean[][]) {
  if (!grid.some((day) => day.some(Boolean))) return undefined
  const allowed = grid.map((day) => {
    const periods = new Set<number>()
    gridSections.forEach(([start, end], index) => {
      if (day[index]) for (let n = start; n <= end; n++) periods.add(n)
    })
    return periods
  })
  return (time: string): boolean => {
    // 从星期开始取节次，避免把前面的周次（如 1-5,17周）当作上课时间。
    const parts = time.split(/(?:周|星期)([一二三四五六七日天])/)
    if (parts.length === 1) return false
    for (let i = 1; i < parts.length; i += 2) {
      const day = parts[i]
      const periods =
        allowed[gridDays.indexOf(day === "天" || day === "七" ? "日" : day)]
      const label = parts[i + 1]
        .replace(/[~～至–—－]/g, "-")
        .match(/^[^\d\r\n]*(\d+(?:\s*[-、,，]\s*\d+)*)/)?.[1]
      if (!label) return false
      for (const slot of label.split(/[、,，]/)) {
        const [start, end = start, extra] = slot.split("-").map(Number)
        if (extra !== undefined || end < start) return false
        for (let n = start; n <= end; n++) {
          if (!periods?.has(n)) return false
        }
      }
    }
    return true
  }
}

// 教务用单独的半角分号表示无限制。选项生成与命中判断必须采用同一种表示。
export function restrictionOptions(text: string): string[] {
  const value = text
    .replace(/\r\n?/g, "\n")
    .replace(/[；;\s]+$/, "")
    .trim()
  if (!value || value === "无") return ["；"]
  // 多行限制描述的是一整组条件，不能把其中某个专业当成独立选项。
  if (value.includes("\n")) return [value]
  return value
    .split(/[；;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

export function teacherNames(text: string): string[] {
  return text.split(/[\s*，,、；;]+/).filter(Boolean)
}

export function matchesTeachers(
  names: string[],
  white: string[],
  black: string[]
): boolean {
  return (
    !names.some((name) => black.includes(name)) &&
    (!white.length || names.some((name) => white.includes(name)))
  )
}
