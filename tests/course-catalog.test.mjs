import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { posix } from "node:path"
import { test } from "node:test"
import vm from "node:vm"
import ts from "typescript"

function load(file, fetch) {
  const source = readFileSync(
    new URL(`../src/${file}.ts`, import.meta.url),
    "utf8"
  )
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022
    }
  }).outputText
  const context = vm.createContext({
    exports: {},
    URL,
    URLSearchParams,
    Event,
    fetch,
    AbortSignal,
    require: (name) => load(posix.join(posix.dirname(file), name), fetch)
  })
  vm.runInContext(code, context)
  return context.exports
}

const modulePath = "features/course-catalog/model"
const {
  catalogLink,
  matchesPlan,
  readCatalogHash,
  readSchedule,
  isCatalogFrame,
  planNumber,
  programLinkCode
} = load(modulePath)
const { groupSections, selectedState, visibleSection, identity, seatValue } =
  load("features/course-filter/courses")
const {
  gridDays,
  gridSections,
  matchesTeachers,
  restrictionOptions,
  teacherNames,
  timeMatcher
} = load("features/course-filter/criteria")
const { installNativeEnhancements } = load("features/course-filter/native")
const { patchFreeSearch } = load("features/course-catalog/free-search")
const chosen = {
  id: {
    coureNumber: "123",
    coureSequenceNumber: "02",
    executiveEducationPlanNumber: "spring"
  }
}
const schedule = readSchedule([
  {
    dateList: [
      {
        programPlanCode: "001234",
        programPlanName: "主修",
        selectCourseList: [chosen]
      }
    ]
  }
])
const term = { termCode: "spring", courseNum: "123" }
const rows = [
  { ...term, classNum: "01", bkskyl: 3, weekNum: 2 },
  { ...term, classNum: "02", bkskyl: 0 },
  { ...term, classNum: "01", bkskyl: 3, weekNum: 5 },
  { ...term, classNum: "03", bkskyl: -2 },
  { ...term, courseNum: "456", classNum: "04", bkskyl: null }
]

function available(...slots) {
  return timeMatcher(
    gridDays.map((day) =>
      gridSections.map(([start, end]) =>
        slots.includes(`${day}${start}-${end}`)
      )
    )
  )
}

test("不限定时间时不误删未排课的班，指定周四 3-4 后排除无时间和其他日期", () => {
  assert.equal(available(), undefined)
  const matches = available("四3-4")
  const times = [
    "1-5,17周 / 星期四 / 3~4节",
    "11-16周 / 星期四 / 3~4节",
    "6-10周 / 星期四 / 3~4节"
  ]
  assert.ok(times.every(matches))
  for (const extra of [
    "",
    "无 / 无 / 无",
    "1-17周 / 星期二 / 3~4节",
    "星期四 / 3~5节"
  ]) {
    assert.equal([...times, extra].every(matches), false)
  }
})

test("相邻时间格能覆盖延长课次，但不能跨过空档或忽略同一格中的第二次排课", () => {
  const times = ["1-16周 / 星期一 / 5~7节", "第17周 / 星期一 / 5~8节"]
  assert.equal(times.every(available("一5-7")), false)
  assert.equal(times.every(available("一5-6", "一8-9")), false)
  assert.equal(times.every(available("一5-7", "一8-9")), true)
  assert.equal(available("一5-7")("周一5-6节\n星期三 5至7节"), false)
  assert.equal(available("一5-7", "三5-7")("周一5-6节\n星期三 5至7节"), true)
  assert.equal(available("日10-12")("第6周 / 星期天 / 10～12节"), true)
})

test("时间筛选逐节核对列举和区间，不把分散的节次误作连续区间", () => {
  const matches = available("一5-6", "一8-9")
  assert.equal(matches("周一第5、6、7节"), false)
  assert.equal(matches("周一第5、6、8节"), true)
  assert.equal(matches("周一 5，8节"), true)
  assert.equal(matches("周一 5-6、8-9节"), true)
  assert.equal(matches("周一 5-6、8-10节"), false)
  for (const dash of ["–", "—", "－", "至"]) {
    assert.equal(matches(`星期一 / 5${dash}7节`), false)
    assert.equal(matches(`星期一 / 6${dash}5节`), false)
  }
  assert.equal(matches("周一 5-6节\n周三 / 未排课"), false)
})

test("空限制、分号占位共用无选项，不混淆相似的专业与年级", () => {
  for (const text of ["", "无", ";", "；", " \r\n; ； "])
    assert.deepEqual([...restrictionOptions(text)], ["；"])
  const a = "允许院系专业：计算机学院\n允许年级：2026级"
  const b = a.replace("2026", "2025")
  assert.deepEqual([...restrictionOptions(a.replace("\n", "\r\n") + ";")], [a])
  assert.equal(restrictionOptions(b).includes(a), false)
  assert.deepEqual([...restrictionOptions("主修;辅修；")], ["主修", "辅修"])
})

test("合授教师白名单匹配任一完整姓名，黑名单优先排除", () => {
  const teachers = teacherNames("王甲* 李乙、张丙；陈丁")
  assert.equal(matchesTeachers(teachers, ["李乙"], []), true)
  assert.equal(matchesTeachers(teachers, ["李"], []), false)
  assert.equal(matchesTeachers(teachers, ["王甲"], ["李乙"]), false)
  assert.equal(matchesTeachers(teachers, [], ["陈丁"]), false)
  assert.equal(matchesTeachers(teachers, [], ["王甲乙"]), true)
})

test("已选 02 可保留 01，同班的不同排课合并，余量未知不算满班", () => {
  const result = Array.from(groupSections(rows).values())
  const visible = (courseEnrollment, courseSeats = "all") =>
    result
      .filter(([row]) =>
        visibleSection(
          selectedState(identity(row), schedule.enrolled),
          seatValue(row),
          { courseEnrollment, courseSeats }
        )
      )
      .map(([row]) => row.classNum)
  assert.equal(result[0].length, 2)
  assert.deepEqual(visible("all"), ["01", "02", "03", "04"])
  assert.deepEqual(visible("section"), ["01", "03", "04"])
  assert.deepEqual(visible("course"), ["04"])
  assert.deepEqual(visible("all", "full"), ["02", "03"])
  assert.deepEqual(visible("section", "available"), ["01"])
  assert.deepEqual(visible("section", "full"), ["03"])
})

test("自由课只有课程号时不猜测已选班，不同学期同班分别判断", () => {
  const row = { kch: "123", kxh: "02", zxjxjhh: "spring", bkskyl: "0" }
  const state = selectedState(identity(row), [identity({ kch: "123" })])
  assert.equal(state, "course")
  assert.equal(
    visibleSection(state, "0", {
      courseEnrollment: "section",
      courseSeats: "full"
    }),
    true
  )
  assert.equal(selectedState(identity(row), schedule.enrolled), "section")
  assert.equal(
    selectedState(identity({ ...row, zxjxjhh: "fall" }), schedule.enrolled),
    "none"
  )
})

test("课表明细 xkxx 补全培养方案和已选班，合并列表重复项但保留不同学期", () => {
  const course = { ...chosen, programPlanNumber: "0012" }
  const next = {
    ...chosen,
    id: { ...chosen.id, executiveEducationPlanNumber: "fall" }
  }
  const result = readSchedule({
    dateList: [{ selectCourseList: [chosen] }],
    xkxx: [{ "123_02": course }, { "123_02": next }]
  })
  assert.deepEqual([...result.plans.keys()], ["0012"])
  assert.deepEqual(
    Array.from(result.enrolled, (row) => row.term),
    ["spring", "fall"]
  )
  const onlyDetails = readSchedule({ xkxx: { "123_02": course } })
  assert.equal(
    selectedState(identity(rows[1]), onlyDetails.enrolled),
    "section"
  )
  assert.equal(readSchedule({ xkxx: [null, {}] }).enrolled.length, 0)
})

test("全校方案只读取方案详情的数字编号，保留前导零，不混入计划详情", () => {
  assert.equal(programLinkCode("info(202601234567,1);"), "202601234567")
  assert.equal(programLinkCode("info(7,1)"), "7")
  assert.equal(programLinkCode(" info( 001234, 1 ); "), "001234")
  for (const handler of [
    null,
    "info(123,2);",
    "info(abc,1)",
    "info(123,1);other()"
  ])
    assert.equal(programLinkCode(handler), "")
})

test("切换方案后刷新保留最新编号，子页和表单同时跳回旧方案也不得误认", () => {
  const old = "0011"
  const next = "0012"
  const url = new URL(catalogLink(old), "https://zhjw.scu.edu.cn")
  const current = new URL(catalogLink(next), url)
  assert.equal(new URLSearchParams(current.hash.slice(1)).get("plan"), next)
  assert.equal(new URL(catalogLink(""), current).hash, "")
  const frame = new URL(
    "/student/courseSelect/planCourse/index?fajhh=" + next,
    current
  )
  assert.equal(matchesPlan(next, frame.href, next), true)
  assert.equal(matchesPlan(next, frame.href, old), false)
  frame.searchParams.set("fajhh", old)
  assert.equal(matchesPlan(next, frame.href, old), false)
  assert.equal(matchesPlan(next, frame.href, next), false)
})

test("刷新自由选课后保留页签和外部方案，未指定方案时仍从课表识别", () => {
  const restore = (link) =>
    readCatalogHash(new URL(link, "https://zhjw.scu.edu.cn").hash)
  const free = restore(catalogLink("0012", "free"))
  assert.equal(free.mode, "free")
  assert.equal(free.code, "0012")
  assert.equal(catalogLink(free.code, "plan"), catalogLink("0012"))
  assert.equal(restore(catalogLink("0012")).mode, "plan")
  assert.equal(restore(catalogLink("")).mode, undefined)
  for (const mode of ["plan", "free"]) {
    const route = restore(catalogLink("", mode))
    assert.equal(route.mode, mode)
    assert.equal(route.code, "")
  }
  assert.equal(readCatalogHash("#free&plan=invalid").code, "")
})

test("优先选课学期，行课学期只补方案号，不混入上学期已选记录", async () => {
  const calls = []
  const { loadSchedule } = load(modulePath, async (url) => {
    calls.push(url)
    return {
      ok: true,
      json: async () =>
        calls.length === 1
          ? {}
          : {
              dateList: [
                {
                  programPlanCode: "01",
                  selectCourseList: [{ ...chosen, programPlanNumber: "02" }]
                }
              ]
            }
    }
  })
  assert.equal(schedule.plans.get("001234"), "主修")
  const fallback = await loadSchedule()
  assert.equal(calls.length, 2)
  assert.deepEqual([...fallback.plans.keys()], ["01", "02"])
  assert.equal(fallback.enrolled.length, 0)
  assert.equal(planNumber("1&extra=2"), "")
})

test("只补自由课缺失的搜索字段，原生请求的其他参数和详情请求原样保留", () => {
  const fields = {}
  let prefilter, flag
  const page = {
    document: {
      URL: "https://zhjw.scu.edu.cn/",
      getElementById: (key) => fields[key],
      addEventListener() {}
    },
    jQuery: {
      ajaxPrefilter: (f) => {
        prefilter = f
      }
    },
    guolv: (value) => {
      flag = value
    }
  }
  patchFreeSearch(page)
  page.guolv(2)
  assert.equal(flag, undefined)
  fields.kch = { value: " 123 " }
  fields.skjs = { value: "王 & 李" }
  page.guolv(2)
  assert.equal(flag, 2)
  const req = {
    url: "/student/courseSelect/freeCourse/courseList",
    data: "xq=0&jc=0&kch=&newField=n"
  }
  prefilter(req)
  const data = new URLSearchParams(req.data)
  assert.deepEqual(data.getAll("kch"), ["123"])
  assert.equal(data.get("skjs"), "王 & 李")
  assert.equal(data.has("kclbdm2"), false)
  assert.equal(data.get("newField"), "n")
  const detail = {
    url: "/student/courseSelect/queryTeacherJL",
    data: "foo=bar"
  }
  prefilter(detail)
  assert.equal(detail.data, "foo=bar")
  const outside = {
    url: "https://example.com/student/courseSelect/freeCourse/courseList",
    data: "xq=0"
  }
  prefilter(outside)
  assert.equal(outside.data, "xq=0")
})

test("教务提供完整自由课表单时保留查询函数和请求参数", () => {
  const guolv = () => {}
  const page = {
    document: { getElementById: (key) => (key === "kclbdm2" ? null : {}) },
    guolv
  }
  assert.equal(patchFreeSearch(page), true)
  assert.equal(page.guolv, guolv)
})

function nativeBody() {
  const boxes = []
  return {
    ownerDocument: { createElement: () => ({}) },
    replaceChildren() {
      boxes.length = 0
    },
    querySelectorAll: () => boxes.slice(),
    appendSection(row) {
      const td = {
        replaceChildren: (badge) => {
          td.badge = badge
        }
      }
      const tr = {
        parentElement: this,
        cells: [td, { textContent: row.kzm ?? "", childElementCount: 0 }],
        dataset: {}
      }
      boxes.push({
        id: `${row.courseNum}_${row.classNum}_${row.termCode}`,
        closest: (selector) => (selector === "tr" ? tr : td)
      })
    }
  }
}

function nativePage() {
  const kyl = { value: "1" }
  const calls = []
  const page = {
    document: {
      body: nativeBody(),
      querySelector(id) {
        return id === "#kyl" ? kyl : id === "#fakcxkbody" ? this.body : null
      },
      getElementById: () => null,
      documentElement: { dataset: {} },
      dispatchEvent() {}
    },
    checkKchIsContained: (course) => course !== "123",
    fillListTable(row, html, count) {
      calls.push([row.classNum, html, count])
      page.document.body.appendSection(row)
    },
    fillfakcbody(data) {
      assert.equal(data.nativeFlag, "keep")
      page.document.body.replaceChildren()
      for (const group of groupSections(data.rwfalist).values()) {
        const row = group[0]
        if (
          row.bkskyl > 0 !== (kyl.value === "1") ||
          !page.checkKchIsContained(row.courseNum)
        )
          continue
        page.fillListTable(row, `native-${row.classNum}`, group.length)
      }
    }
  }
  return { page, calls, kyl }
}

test("用当前培养方案的课组号补空名，不覆盖原生值，不把未知课组当成全部", () => {
  const { page } = nativePage()
  const doc = page.document
  const query = doc.querySelector
  const header = {
    cells: [{ textContent: "已选" }, { textContent: "方案课组名" }]
  }
  const select = {
    options: [
      { value: "", text: "全部" },
      { value: "012", text: "学科基础课/必修" }
    ]
  }
  doc.querySelector = (s) =>
    s === "#kzh" ? select : s.includes("thead") ? header : query.call(doc, s)
  installNativeEnhancements(page, "plan", true)
  const courses = rows.slice(0, 4).map((r) => ({
    ...r,
    kzh: r.classNum === "03" ? null : "012",
    kzm: r.classNum === "02" ? "教务原名" : null
  }))
  page.fillfakcbody({ rwfalist: courses, nativeFlag: "keep" })
  const cells = doc.body
    .querySelectorAll()
    .map((box) => box.closest("tr").cells[1])
  assert.deepEqual(
    cells.map((c) => c.textContent),
    ["学科基础课/必修", "教务原名", ""]
  )
  assert.equal(courses[0].kzm, null)
})

test("正式页和只读页都委托原生函数生成与挂载，主课先于附属班，保留原始状态", () => {
  for (const readOnly of [true, false]) {
    const { page, calls, kyl } = nativePage()
    const { fillListTable, checkKchIsContained } = page
    installNativeEnhancements(page, "plan", readOnly)
    const fullRows = [{ ...rows[1], zkxh: "01" }, rows[0], rows[2], rows[3]]
    const data = { rwfalist: fullRows, nativeFlag: "keep" }
    page.fillfakcbody(data)
    assert.deepEqual(calls, [
      ["01", "native-01", 2],
      ["03", "native-03", 1],
      ["02", "native-02", 1]
    ])
    assert.equal(data.rwfalist, fullRows)
    assert.equal(kyl.value, "1")
    assert.equal(page.checkKchIsContained, checkKchIsContained)
    assert.equal(page.fillListTable, fillListTable)
  }
})

test("原生协议改变时复原渲染函数与余量开关，后续请求直接交还原生页", () => {
  const { page, kyl } = nativePage()
  const { fillListTable, checkKchIsContained } = page
  let attempts = 0
  const original = (page.fillfakcbody = () => {
    if (!attempts++) throw new Error("changed")
  })
  installNativeEnhancements(page, "plan", false)
  page.fillfakcbody({ rwfalist: rows })
  assert.equal(attempts, 2)
  assert.equal(kyl.value, "1")
  assert.equal(page.fillfakcbody, original)
  assert.equal(page.fillListTable, fillListTable)
  assert.equal(page.checkKchIsContained, checkKchIsContained)
})

test("原生分组只返回部分教学班时，正式页恢复原查询，只读页明确提示", () => {
  for (const readOnly of [false, true]) {
    const { page, calls, kyl } = nativePage()
    const status = { textContent: "" }
    page.document.getElementById = () => status
    const fill = page.fillfakcbody
    const partial = (page.fillfakcbody = (data) =>
      fill({
        ...data,
        rwfalist: data.rwfalist.filter((row) => row.classNum !== "02")
      }))
    const items = [
      rows[0],
      { ...rows[1], courseNum: "456" },
      { ...rows[2], courseNum: "789" }
    ]
    installNativeEnhancements(page, "plan", readOnly)
    page.fillfakcbody({ rwfalist: items, nativeFlag: "keep" })
    assert.equal(kyl.value, "1")
    if (readOnly) {
      assert.match(status.textContent, /无法显示/)
      assert.equal(calls.length, 0)
    } else {
      assert.equal(page.fillfakcbody, partial)
      assert.equal(calls.length, 1)
    }
  }
})

test("已选同课只供查看，正式页面保留其他课程的原生控件，只读页移除全部选择控件", () => {
  for (const readOnly of [true, false]) {
    const { page } = nativePage()
    page.yxkc = [chosen]
    installNativeEnhancements(page, "plan", readOnly)
    page.fillfakcbody({
      rwfalist: rows.map((row) => ({
        ...row,
        xkxzsm: row.classNum === "01" ? ";" : "",
        xkbz: "备注"
      })),
      nativeFlag: "keep"
    })
    const boxes = page.document.body.querySelectorAll()
    assert.deepEqual(
      boxes.map((box) => box.closest("tr").dataset.scuSelected),
      ["course", "section", "course", "none"]
    )
    assert.deepEqual(
      boxes.map((box) => box.closest("tr").dataset.scuRestriction),
      [";", "", "", ""]
    )
    assert.deepEqual(
      boxes.map((box) => !!box.closest("td").badge),
      [true, true, true, readOnly]
    )
  }
})

test("教务替换表格后只读标记和筛选数据写入当前教学班", () => {
  const { page } = nativePage()
  installNativeEnhancements(page, "plan", true)
  page.document.body = nativeBody()
  page.fillfakcbody({ rwfalist: [rows[0]], nativeFlag: "keep" })
  const [box] = page.document.body.querySelectorAll()
  assert.equal(box.closest("tr").dataset.scuSection, "01")
  assert.ok(box.closest("td").badge)
})

test("原生挂载漏班或重复时，只读页清空并提示，正式页交还原生渲染", () => {
  for (const readOnly of [true, false]) {
    for (const duplicate of [true, false]) {
      const { page } = nativePage()
      const status = { textContent: "" }
      page.document.getElementById = () => status
      const { fillfakcbody, fillListTable } = page
      page.fillListTable = (row, html, count) => {
        if (row.classNum !== "02") fillListTable(row, html, count)
        else if (duplicate) fillListTable(rows[0], html, count)
      }
      installNativeEnhancements(page, "plan", readOnly)
      page.fillfakcbody({ rwfalist: rows, nativeFlag: "keep" })
      if (readOnly) {
        assert.match(status.textContent, /无法显示/)
        assert.equal(page.document.body.querySelectorAll().length, 0)
      } else {
        assert.equal(page.fillfakcbody, fillfakcbody)
        assert.equal(
          page.document.documentElement.dataset.scuCourses,
          undefined
        )
      }
    }
  }
})

test("只读入口遇到未知协议不回退到可勾选列表", () => {
  const { page, calls } = nativePage()
  const status = { textContent: "" }
  page.document.getElementById = () => status
  installNativeEnhancements(page, "plan", true)
  page.fillfakcbody({ wrongField: rows })
  assert.equal(calls.length, 0)
  assert.match(status.textContent, /无法显示/)
  page.fillfakcbody({ rwfalist: rows, nativeFlag: "keep" })
  assert.equal(status.textContent, "")
})

test("原生填表不再经过分组函数时，只读页清除未处理的选课行，正式页恢复原生逻辑", () => {
  for (const readOnly of [true, false]) {
    const { page, kyl } = nativePage()
    const body = page.document.querySelector("#fakcxkbody")
    let contents = []
    body.querySelector = () => contents[0]
    body.replaceChildren = () => {
      contents = []
    }
    const fill = (page.fillfakcbody = (data) => {
      contents = data.rwfalist
    })
    installNativeEnhancements(page, "plan", readOnly)
    page.fillfakcbody({ rwfalist: rows })
    assert.equal(contents.length, readOnly ? 0 : rows.length)
    if (!readOnly) assert.equal(page.fillfakcbody, fill)
    assert.equal(kyl.value, "1")
  }
})

test("正式选课、其他框架、顶层页面均不进入只读适配", () => {
  const parent = {
    location: new URL("https://zhjw.scu.edu.cn/index?scu-plus-catalog=1")
  }
  const win = {
    frameElement: { getAttribute: () => "plan" },
    location: new URL(
      "https://zhjw.scu.edu.cn/student/courseSelect/planCourse/index"
    ),
    parent,
    top: parent
  }
  assert.ok(isCatalogFrame(win))
  assert.equal(isCatalogFrame({ ...win, frameElement: null }), false)
  assert.equal(
    isCatalogFrame({ ...win, frameElement: { getAttribute: () => "free" } }),
    false
  )
  parent.location = new URL(
    "https://zhjw.scu.edu.cn/student/courseSelect/courseSelect/index"
  )
  assert.equal(isCatalogFrame(win), false)
})

test("旧设置、非法枚举值回到全部显示，有效筛选值可导入", () => {
  const { sanitizeSettings } = load("common/types")
  const fallback = sanitizeSettings({
    courseEnrollment: "constructor",
    courseSeats: "other"
  })
  assert.equal(fallback.courseCatalogSwitch, true)
  assert.equal(fallback.courseEnrollment, "all")
  assert.equal(fallback.courseSeats, "all")
  const user = sanitizeSettings({
    courseCatalogSwitch: false,
    courseEnrollment: "section",
    courseSeats: "full"
  })
  assert.equal(user.courseEnrollment, "section")
  assert.equal(user.courseSeats, "full")
})
