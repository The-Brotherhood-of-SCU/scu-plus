# Repository Guide

This file is the source of truth for project guidance. All rules, architecture notes, and coding conventions live here.

## Toolchain

- This is a **Plasmo** browser extension (v0.90.5). Plasmo handles manifest generation, content script registration, and the build pipeline; extension metadata belongs in `package.json` under `"manifest"`, never in a hand-written manifest.
- Use Node.js `>=22.13 <23` and pnpm 11.18.0 exactly (enforced by `scripts/build-firefox-amo.sh`; `CONTRIBUTING.md`'s Node v20+ note is stale). Install dependencies with `pnpm install --frozen-lockfile`; `pnpm-workspace.yaml` explicitly allows the native dependency build scripts Plasmo needs, and `@scu-plus/zhjw-captcha-ocr` is fetched from GitHub and built by its `prepare` script during install.
- Keep `tsconfig.json` extending `./node_modules/plasmo/templates/tsconfig.base.json`. The package-style path works in `tsc` but fails in Plasmo's older Parcel resolver under pnpm 11, producing misleading random local-import errors.
- `.plasmo/`, `.parcel-cache/`, and `build/` are generated and ignored; do not edit or submit them as source.

## Build & Development

```bash
pnpm dev                # Start dev server with hot reload
pnpm build              # Chromium production build → build/chrome-mv3-prod/
pnpm package            # Package for distribution
pnpm build:firefox:amo  # Reproducible Firefox MV3 ZIP
pnpm typecheck          # tsc --noEmit
node --test tests/*.test.mjs  # Node built-in test runner
```

Tests use Node's built-in runner: suites transpile target TS files with TypeScript and run them in a VM with mocked browser globals. There is no lint script. Run typecheck and tests, then a production build as the final verification.

## Architecture

### Entry Points (Plasmo conventions)

| File | Role |
|------|------|
| `src/background.ts` | Service worker. Proxies cross-origin fetches from content scripts (via `Actions.REQUEST`), manages avatar image redirect rules and temporary skip-2FA SSO `Authorization` header rules via `declarativeNetRequest`, and opens the settings page. |
| `src/popup.tsx` | Browser action popup (React). Quick links to login, settings, and version check. |
| `src/options.tsx` | Thin wrapper — delegates entirely to `src/setting.tsx`. |
| `src/contents/id-scu.ts` | Content script on `id.scu.edu.cn` (ISOLATED world). Registers the skip-2FA bridge, password-modify-page redirect (SPA-aware via history monkey-patching + MutationObserver), and ID portal OCR captcha. |
| `src/contents/skip-2fa.ts` | MAIN-world content script on `id.scu.edu.cn`. Observes page login responses/sessionStorage for the access token and hands it to the ISOLATED bridge for direct login (see `skip-2fa/`). |
| `src/contents/zhjw.ts` | **Main content script** on `zhjw.scu.edu.cn`. Dispatches to most feature modules based on URL path. |
| `src/contents/zhjw-beautify.ts` | Injects the magazine theme at `document_start` (before first paint) to avoid a flash of the original styles. Reads a localStorage mirror of `beautifySwitch`/`beautifyColor`/`beautifyDarkMode` synchronously, then reconciles with real settings and watches for changes. |
| `src/contents/zhjw-login.ts` | Content script on `zhjw.scu.edu.cn/*login*`. Redirects to unified auth (id.scu.edu.cn) when enabled. Runs at `document_start`. |

### Feature Modules (`src/features/`)

Each feature follows an `init*` or `inject*` function pattern. They are pure DOM/JS injection modules — no framework rendering:

- **`homepage/`** — UI beautification (border colors, CSS overrides), daily quote modal, fail-course toggling, custom GPA/fail text, password popup removal. Called unconditionally from `zhjw.ts`.
- **`beautify/`** — The magazine theme itself. `theme.ts` holds the full CSS (all colors as `--scu-*` variables, with a `:root[data-scu-theme="dark"]` override block for dark mode); `index.ts` injects/removes it and resolves the dark mode setting (`beautifyDarkMode`: `"auto"` follows the OS via `matchMedia` listener, `"light"`, `"dark"`), setting `data-scu-theme` on `<html>` and brightening the user accent in dark mode. It also pins a concrete `background-color` inline on `<html>` (`!important`) so pages whose body is shorter than the viewport never show a white canvas; `palette.ts` is the shared palette/mode-resolution module also used by `popup.tsx` and `setting.tsx` (both support dark mode too). Injected UI in other features should use `var(--scu-*, fallback)` so it adapts automatically. The three beautify settings (switch/color/dark mode) are persisted immediately on change in the settings page — they don't wait for the 保存 button.
- **`menu/`** — Injects custom sidebar menu entries (SCU+ 设置, version check) into the教务 system's `#menus` element.
- **`navbar/`** — Top navbar avatar/name hiding via CSS injection.
- **`score-analysis/`** — GPA calculation, credit-weighted scoring, score distribution charts (Chart.js).
- **`course-filter/`** — Custom course selection filters on the选课 page.
- **`course-table/`** — Course table export to image (`@zumer/snapdom`).
- **`course-evaluation/`** — One-click batch teaching evaluation.
- **`enhance-quit-course/`** — Shows course name in the退课 confirmation dialog.
- **`scores-per-semester/`** — Per-semester score aggregation view.
- **`redirect-login/`** — Redirects the old教务 login page to unified auth.
- **`ocr/`** — Fully-local captcha OCR. **Unified auth (id-captcha)**: `model.ts` + `local-ocr.ts` load `assets/model_centroid.json` (traditional CV / centroid template matching, no CNN) and preprocess the captcha `<img>` through a canvas (top-left 80×26 crop, or upscale if smaller); low-confidence results return an empty string so the caller refreshes the captcha. **zhjw login (zhjw-captcha-ocr)**: `zhjw-ocr-adapter.ts` wraps the external OCR package `@scu-plus/zhjw-captcha-ocr` (CNN engine + `.scuocr` weights in a separate repo, pulled via pinned GitHub dependency, still fully on-device inference); `zhjw-captcha-ocr.ts` handles the DOM integration (locate captcha img/input, auto-fill, retry on mismatch).
- **`schedule/`** — Fetches the academic calendar (校历) from `jwc.scu.edu.cn/cdxl.htm` via background proxy and injects it into the top navbar.
- **`skip-2fa/`** — Direct token-based unified-auth login modeled after Bugaoshan. `direct-login.ts` defines the `session/save` request and the DNR rule that temporarily attaches `Authorization: Bearer` to the top-level JWT SSO navigation. `id-scu-skip2fa-bridge.ts` (ISOLATED world) receives the token from the MAIN world, calls `session/save` in the `id.scu.edu.cn` first-party context, asks background to install the temporary header rule, then redirects to the SSO URL. `id-scu-skip2fa.ts` (MAIN world) observes login responses and `sessionStorage.token` for `access_token`, forwards it via `window.postMessage` with source/origin checks, and stalls post-login 2FA-related API requests while direct login is in flight. `id-scu-skip-change-passwd.ts` sets the `__scu_skip2fa` switch flag from settings and handles forced password-change redirects.

### Shared Code

- **`src/script/config.ts`** — Settings CRUD backed by `@plasmohq/storage`. Returns `SettingItem` with defaults. In-memory cache avoids repeated storage reads. Also re-exports `SettingItem` for convenience (features can `import { getSetting, SettingItem } from "~script/config"`).
- **`src/script/utils.ts`** — Shared DOM helpers (`$`, `$all`, `xpath_query`), daily quote fetcher, version checker, course-table image download, and misc utilities (`sleep`, `randomInt`).
- **`src/common/index.ts`** — Re-exports from `utils.ts` + adds a `waitForElement()` helper. Most features import from `~common` rather than `~script/utils` directly.
- **`src/common/types.ts`** — `SettingItem` class (all user-configurable toggles/values with defaults), `CourseData` and `ScoreData` interfaces.
- **`src/constants/actions.ts`** — Message action enum for `chrome.runtime.sendMessage`.
- **`src/constants/menuIds.ts`** — Menu element IDs injected into the教务 sidebar.

### Communication Flow

Content scripts cannot make cross-origin requests directly (except to origins the user has granted optional host permissions for). Most cross-origin fetches go through the background proxy:

```
content script → chrome.runtime.sendMessage({action: Actions.REQUEST, url, accept})
              → background.ts proxies via fetch()
              → responds with {success, data} or {success: false, error}
```

The proxy has an explicit `PROXY_ALLOWED_HOSTS` allowlist (`scu.edu.cn`, `api.github.com`, `q1.qlogo.cn`); a new cross-origin target needs updates to both that list and `package.json`'s `manifest.host_permissions`.

Same-origin fetches (e.g., a feature fetching its own data from `zhjw.scu.edu.cn`) also use `fetch()` directly — no proxy needed.

**Exception — OCR**: The captcha OCR runs fully on-device (unified-auth template matching + the external zhjw OCR package, both local inference), so it needs neither the proxy nor extra host permissions.

**Skip-2FA bridge**: MAIN-world `id-scu-skip2fa.ts` and ISOLATED-world `id-scu-skip2fa-bridge.ts` communicate via `window.postMessage` with source/origin checks. The bridge calls `session/save` in the page origin and sends `Actions.SKIP_2FA_LOGIN` to `background.ts`, which validates the sender host (`id.scu.edu.cn`) and installs a temporary DNR session rule adding `Authorization: Bearer <token>` to the `scdxplugin_jwt23` main-frame navigation; the rule is removed after navigation/tab update or a 30s fallback timeout.

## Key Patterns

- **Path alias**: `~` → `src/` (e.g., `import { getSetting } from "~script/config"`).
- **Plasmo entry points**: `src/background.ts`, `src/popup.tsx`, `src/options.tsx`, and `src/contents/*`. `src/contents/zhjw.ts` is the main URL dispatcher and runs in all frames, so every added feature must retain explicit page/frame guards.
- **Content script config**: Each content script exports `export const config: PlasmoCSConfig = { matches: [...], run_at: ... }`. Plasmo uses this to generate the manifest. `zhjw.ts` uses `all_frames: true` because the教务 system serves many sub-pages inside iframes — features guard themselves with URL path checks to avoid running in unintended frames. Only use `all_frames: true` if the target site genuinely uses iframes for its main content.
- **Vanilla DOM in content scripts**: Most `src/features/*` modules inject vanilla DOM/CSS. Keep that pattern unless integrating with an existing React-rendered feature; a few features (e.g., `course-evaluation`) use `ReactDOM.createRoot()` to render React components into manually-created DOM containers within the host page. React is native only in the popup/settings pages and these established feature roots.
- **Settings are reactive-ish**: The `zhjw.ts` dispatcher reads settings once at page load. Features that need settings call `getSetting()` independently — the same cached instance is returned. `getSetting()` is cached by `src/script/config.ts` and refreshed by a Storage watcher.
- **Feature toggles**: Most features are gated behind `setting.*Switch` boolean flags. A new setting normally requires all three connections: a default/property in `src/common/types.ts`, a control in `src/setting.tsx`, and a dispatcher/injection guard. `sanitizeSettings()` only keeps keys on `SettingItem` whose value type matches the default.
- **Theme-sensitive injected UI**: Use `var(--scu-*, fallback)`. `src/contents/zhjw-beautify.ts` runs at `document_start` and mirrors theme settings in localStorage (`scu-plus:beautify`) to avoid first-paint flashes; keep that mirror logic in sync when changing beautify settings.
- **Settings import/export**: The settings page supports exporting settings as a JSON file and importing via drag-and-drop of a JSON file onto the settings form. This is handled in `setting.tsx` with `FileReader` and `JSON.parse`.
- **Version check**: The popup checks for updates via the GitHub Releases API (`api.github.com/repos/.../releases/latest`, configured in `package.json` → `checkForUpdateLink`) through the background proxy. The release's zip asset download URL is prefixed with `downloadProxyPrefix` (gh-proxy.org) for faster downloads in China. Version comparison is in `script/utils.ts` → `checkVersion()`, which returns an `UpdateCheckInfo` (result enum + latest version + download URL).

## AMO Packaging

- `AMO_BUILD.md` is the reviewer-facing source of truth. Keep it aligned with Node `>=22.13 <23`, pnpm 11.18.0, CI, and `scripts/build-firefox-amo.sh`.
- The Firefox build script deliberately cleans prior output and reinstalls from `pnpm-lock.yaml`; its submitted binary is `build/firefox-mv3-prod.zip`.
- `pnpm package:amo-source` refuses any tracked or untracked worktree changes and archives committed `HEAD`. Run it only after the intended changes are committed; its output is `build/scu-plus-source-v<version>-<commit>.zip`.
