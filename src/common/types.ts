export enum UpdateCheckResult {
  NEW_VERSION_AVAILABLE,
  UP_TO_DATE,
  NETWORK_ERROR,
  UNKNOWN,
  CHECKING
}

export interface UpdateCheckInfo {
  result: UpdateCheckResult;
  /** 最新版本号（不含 v 前缀），仅在有新版本时存在 */
  latestVersion?: string;
  /** 新版本下载地址（已加 gh-proxy 前缀），仅在有新版本且 release 包含 zip 附件时存在 */
  downloadUrl?: string;
}

export const courseEnrollmentOptions = {
  all: "全部显示",
  section: "只隐藏已选班",
  course: "隐藏已选课程所有班"
} as const;
export const courseSeatOptions = {
  all: "全部余量",
  available: "仅有余量",
  full: "仅无余量"
} as const;

export class SettingItem {
  beautifySwitch: boolean;
  beautifyColor: string;
  /** 深色模式："auto" 跟随系统 | "light" 浅色 | "dark" 深色 */
  beautifyDarkMode: string;
  avatarSwitch: boolean;
  avatarSource: string;
  avatarInfo: string;
  failSwitch: boolean;
  passwordPopupSwitch: boolean;
  courseCatalogSwitch: boolean;
  courseEnrollment: keyof typeof courseEnrollmentOptions = "all";
  courseSeats: keyof typeof courseSeatOptions = "all";
  nameHideSwitch: boolean;
  nameHideText: string;
  ocrSwitch: boolean;
  gpaCustomText: string;
  failedCourseCustomText: string;
  redirectLoginSwitch: boolean;
  skip2FASwitch: boolean;
  autoUpdateCheckSwitch: boolean;
  constructor() {
    this.beautifySwitch = true;
    this.beautifyColor = "#9e1b32";
    this.beautifyDarkMode = "auto";
    this.avatarSwitch = false;
    this.avatarSource = "qq";
    this.avatarInfo = "";
    this.failSwitch = true;
    this.passwordPopupSwitch = true;
    this.courseCatalogSwitch = true;
    this.nameHideSwitch = false;
    this.nameHideText = "";
    this.ocrSwitch = true;
    this.gpaCustomText = "";
    this.failedCourseCustomText = "";
    this.redirectLoginSwitch = false;
    this.skip2FASwitch = false;
    this.autoUpdateCheckSwitch = true;
  }
  static equals(a: SettingItem | null | undefined, b: SettingItem | null | undefined): boolean {
    if (a === b) return true;
    if (!a || !b) return false;
    const keys = Object.keys(new SettingItem()) as Array<keyof SettingItem>;
    return keys.every(key => a[key] === b[key]);
  }
}

/**
 * 从不可信来源（storage 旧数据回填 / 配置文件导入）提取合法设置：
 * 只接受已知键且类型正确的字段，其余一律落回默认值，
 * 防止错误类型的值或垃圾键被持久化。
 */
export function sanitizeSettings(raw: unknown): SettingItem {
  const result = new SettingItem();
  if (raw == null || typeof raw !== "object") return result;
  const defaults = new SettingItem();
  const source = raw as Record<string, unknown>;
  const target = result as unknown as Record<string, unknown>;
  for (const key of Object.keys(defaults)) {
    const value = source[key];
    if (typeof value === typeof (defaults as unknown as Record<string, unknown>)[key]) {
      target[key] = value;
    }
  }
  if (!Object.hasOwn(courseEnrollmentOptions, result.courseEnrollment)) result.courseEnrollment = "all";
  if (!Object.hasOwn(courseSeatOptions, result.courseSeats)) result.courseSeats = "all";
  return result;
}

export interface CourseData {
  attribute: string;
  credit: number;
  score: number;
}

export interface ScoreData {
  attribute: string;
  credit: number;
  value: number;
}
