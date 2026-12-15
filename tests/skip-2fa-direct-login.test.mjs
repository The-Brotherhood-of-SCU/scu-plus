import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import vm from "node:vm"
import { test } from "node:test"
import ts from "typescript"

const source = readFileSync(new URL("../src/features/skip-2fa/direct-login.ts", import.meta.url), "utf8")
const code = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true
} }).outputText

function loadModule() {
  const context = vm.createContext({ exports: {}, URL, AbortSignal })
  vm.runInContext(code, context)
  return context.exports
}

test("saveDirectSession posts bearer token with credentials included", async () => {
  const { saveDirectSession, SESSION_SAVE_URL } = loadModule()
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, init })
    return { ok: true, status: 200, json: async () => ({ success: true }) }
  }

  const result = await saveDirectSession("token-123", fetchImpl)
  assert.equal(result.success, true)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, SESSION_SAVE_URL)
  assert.equal(calls[0].init.method, "POST")
  assert.equal(calls[0].init.headers.Authorization, "Bearer token-123")
  assert.equal(calls[0].init.credentials, "include")
  assert.equal(calls[0].init.body, "{}")
})

test("saveDirectSession stops when session/save rejects token", async () => {
  const { saveDirectSession } = loadModule()
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ success: false, error: "invalid_token" }),
  })

  const result = await saveDirectSession("bad-token", fetchImpl)
  assert.equal(result.success, false)
})

test("SSO DNR rule attaches Authorization only to main-frame SSO navigation", () => {
  const { buildSkip2FaSsoRule, SKIP_2FA_SSO_RULE_ID } = loadModule()
  const rule = JSON.parse(JSON.stringify(buildSkip2FaSsoRule("token-123")))
  assert.equal(rule.id, SKIP_2FA_SSO_RULE_ID)
  assert.equal(rule.action.type, "modifyHeaders")
  assert.deepEqual(rule.action.requestHeaders, [{
    header: "authorization",
    operation: "set",
    value: "Bearer token-123",
  }])
  assert.deepEqual(rule.condition.resourceTypes, ["main_frame"])
  assert.match(rule.condition.urlFilter, /scdxplugin_jwt23/)
})
