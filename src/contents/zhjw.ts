import type { PlasmoCSConfig } from "plasmo"
import { initHomePage } from "~features/homepage"
import { initCourseFilter } from "~features/course-filter"
import { courseMode } from "~features/course-filter/courses"
import { getSetting } from "~script/config"
import { initScoreAnalysis } from "~features/score-analysis"
import { initCourseTable } from "~features/course-table"
import { initCourseEvaluation } from "~features/course-evaluation"
import { initScoresPerSemester } from "~features/scores-per-semester"
import { initEnhanceQuitCourse } from "~features/enhance-quit-course"

export const config: PlasmoCSConfig = {
  matches: [
    "*://zhjw.scu.edu.cn/*",
  ],
  all_frames: true
}

// 让每个特性独立初始化，单个特性异常不影响其他特性注入
const safeInit = (name: string, init: () => void | Promise<void>) => {
  try {
    const result = init();
    if (result instanceof Promise) {
      result.catch((e) => console.warn(`SCU+ 特性 [${name}] 初始化失败:`, e));
    }
  } catch (e) {
    console.warn(`SCU+ 特性 [${name}] 初始化失败:`, e);
  }
}

const main = async () => {
  const url = window.location.href;
  // 两个入口加载的是相同的教务子页，无需在子页启动课表导出和侧栏轮询。
  if (courseMode(location.pathname)) {
    safeInit("courseFilter", async () => initCourseFilter(await getSetting()));
    return;
  }

  // 1. 全局加载的特性 (如导航栏、美化等)
  safeInit("homepage", initHomePage);

  // 2. 特定页面的特性
  if (url.includes("/student/courseSelect/")) {
    // 选课相关
    safeInit("courseTable", initCourseTable);
    // 筛选面板是否注入由页面是否存在课程表（kcId 复选框）决定，退课页除外
    if (!url.includes("/quitCourse/")) {
        safeInit("courseFilter", initCourseFilter);
    }
    if (url.includes("/quitCourse/")) {
        safeInit("enhanceQuitCourse", initEnhanceQuitCourse);
    }
  }

  if (url.includes("/student/integratedQuery/scoreQuery/schemeScores/")) {
    // 成绩分析
    safeInit("scoreAnalysis", initScoreAnalysis);
  }

  if (url.includes("/student/integratedQuery/scoreQuery/allPassingScores/")) {
    // 全部及格成绩
    safeInit("scoresPerSemester", initScoresPerSemester);
  }

  if (url.includes("/student/teachingEvaluation/newEvaluation/")) {
    // 评教
    safeInit("courseEvaluation", initCourseEvaluation);
  }
}

// 确保在页面加载后执行
if (document.readyState === "complete") {
  main();
} else {
  window.addEventListener("load", main);
}
