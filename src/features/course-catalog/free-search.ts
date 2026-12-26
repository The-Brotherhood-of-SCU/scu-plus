import { COURSE_ROOT } from "../course-filter/courses"

const labels = {
  kkxsh: "开课院系",
  kch: "课程号",
  kcm: "课程名",
  skjs: "上课教师",
  kclbdm: "课程类别"
}
const fieldIds = Object.keys(labels)

// 非选课期 JSP 可能跳过 guolv 中读取查询条件的分支。
interface QueryOptions {
  url: string
  data?: string
}
interface FreePage extends Window {
  guolv: (flag: number) => void
  jQuery: { ajaxPrefilter: (filter: (options: QueryOptions) => void) => void }
  before_html: string
}

export function patchFreeSearch(win: Window): boolean {
  const page = win as FreePage
  const doc = page.document
  if (
    doc.getElementById("queryButton") &&
    fieldIds.every((id) => doc.getElementById(id))
  )
    return true
  const query = page.guolv
  const $ = page.jQuery
  if (typeof query !== "function" || !$?.ajaxPrefilter) return false
  const fields = () =>
    [...fieldIds, "kclbdm2"].flatMap((id) => {
      const field = doc.getElementById(id) as
        | HTMLInputElement
        | HTMLSelectElement
        | null
      return field && !field.disabled ? [[id, field.value.trim()]] : []
    })
  $.ajaxPrefilter((options) => {
    const url = new URL(options.url, doc.URL)
    if (
      url.origin !== new URL(doc.URL).origin ||
      url.pathname !== COURSE_ROOT + "freeCourse/courseList"
    )
      return
    // jQuery 在运行 prefilter 之前已序列化 data。保留教务提供的其他字段。
    const data = new URLSearchParams(options.data)
    for (const [key, value] of fields()) data.set(key, value)
    options.data = data.toString()
  })
  page.guolv = function (flag) {
    const status = doc.getElementById("scu-query-status")
    if (!fields().some(([, value]) => value)) {
      if (status) status.textContent = "请至少填写一项查询条件。"
      return
    }
    if (status) status.textContent = ""
    query.call(this, flag)
  }
  doc.addEventListener("scu-free-search", () => {
    const button = doc.querySelector<HTMLButtonElement>("#queryButton")
    if (!button || button.disabled) return
    page.before_html = button.innerHTML
    page.guolv(2)
  })
  return true
}

// 只读取教务下拉框的名称和编码，不复制脚本和事件。
async function loadOptions(url: string): Promise<Document | undefined> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) })
    if (response.ok && !response.redirected)
      return new DOMParser().parseFromString(await response.text(), "text/html")
  } catch {
    // 单个下拉框加载失败不影响其他条件查询。
  }
}

function copyOptions(
  select: HTMLSelectElement,
  source?: HTMLSelectElement | null
): void {
  for (const option of source?.options ?? []) {
    if (option.value) select.add(new Option(option.text, option.value))
  }
  select.disabled = select.options.length < 2
  if (select.disabled) select.options[0].text = "选项未加载"
}

export function addFreeFields(doc: Document, form: HTMLFormElement): void {
  // 与方案选课使用同一套教务表单类。原生自由课表单存在时保留其控件和事件。
  const grid = doc.createElement("div")
  grid.className = "profile-user-info profile-user-info-striped self"
  grid.style.width = "100%"
  let row: HTMLDivElement | undefined
  function addField(
    id: string,
    title: string,
    field: HTMLInputElement | HTMLSelectElement
  ) {
    if (!row || row.childElementCount === 8) {
      row = doc.createElement("div")
      row.className = "profile-info-row"
      grid.append(row)
    }
    const label = doc.createElement("div")
    label.className = "profile-info-name"
    label.textContent = title
    const value = doc.createElement("div")
    value.className = "profile-info-value"
    if ("options" in field) {
      field.className = "form-control value_element"
      field.add(new Option("全部", ""))
      field.disabled = true
    } else field.type = "text"
    field.id = id
    field.setAttribute("aria-label", title)
    value.append(field)
    row.append(label, value)
  }
  for (const [id, title] of Object.entries(labels)) {
    if (form.querySelector("#" + id)) continue
    addField(
      id,
      title,
      id === "kkxsh" || id === "kclbdm"
        ? doc.createElement("select")
        : doc.createElement("input")
    )
  }
  if (!form.querySelector("#queryButton")) {
    const actions = doc.createElement("div")
    actions.className = "center"
    const button = doc.createElement("button")
    button.id = "queryButton"
    button.type = "button"
    button.className = "btn btn-xs btn-info btn-round"
    button.innerHTML = '<i class="fa fa-search bigger-120"></i> 查询'
    button.onclick = () => doc.dispatchEvent(new Event("scu-free-search"))
    actions.append(button)
    form.append(actions)
  }
  if (!grid.childElementCount) return
  form.prepend(grid)
  const department = grid.querySelector<HTMLSelectElement>("#kkxsh")
  if (department)
    void loadOptions("/student/teachingResources/courseCurriculum/index").then(
      (source) => {
        copyOptions(department, source?.querySelector('select[name="kkxsh"]'))
      }
    )
  const category = grid.querySelector<HTMLSelectElement>("#kclbdm")
  if (category)
    void loadOptions(COURSE_ROOT + "planCourse/index").then((source) => {
      copyOptions(category, source?.querySelector("#kclbdm"))
      // 部分学期只有一个课程类别维度。
      const extra = source?.querySelector<HTMLSelectElement>("select#kclbdm2")
      if (
        extra &&
        [...extra.options].some((option) => option.value) &&
        !form.querySelector("#kclbdm2")
      ) {
        const select = doc.createElement("select")
        addField("kclbdm2", "课程类别2", select)
        copyOptions(select, extra)
      }
    })
}
