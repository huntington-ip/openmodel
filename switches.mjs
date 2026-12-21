import fs from 'node:fs'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { bridge, dir, home, win, resolveModel } from './core.mjs'
import { write, catalog, claudeProfile, restore } from './desktop.mjs'

const record = (name) => path.join(dir, 'switch-' + name + '.json')
const root = win ? process.env.LOCALAPPDATA : path.join(home, 'Library/Application Support')
const config = path.join(process.env.CODEX_HOME || path.join(home, '.codex'), 'config.toml')
const claude = path.join(
  process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'),
  'settings.json',
)
const marker = '# OpenModel managed provider'
const keys = /^\s*(model|profile|model_provider|model_catalog_json)\s*=/
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '')
const object = (f) => JSON.parse(read(f) || '{}')
const active = new Map()
const names = ['chatgpt', 'claude-desktop', 'claude-code']
function atomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const tmp = file + '.tmp-' + process.pid
  fs.writeFileSync(tmp, data, { mode: 0o600, flag: 'wx' })
  fs.renameSync(tmp, file)
}
function patchToml(input, c, proxy) {
  if (input.includes(marker) || input.includes('[model_providers.openmodel_desktop]'))
    throw Error('OpenModel provider already exists. Restore it first.')
  const lines = input.split('\n')
  const idx = lines.findIndex((x) => /^\s*\[/.test(x))
  const end = idx < 0 ? lines.length : idx
  const root = lines.slice(0, end)
  if (root.some((x) => keys.test(x) && !/=\s*("[^"]*"|'[^']*')\s*(#.*)?$/.test(x)))
    throw Error('Cannot safely override a multiline Codex setting.')
  const q = JSON.stringify
  const entries = [
    'model = ' + q(c.model),
    'model_provider = "openmodel_desktop"',
    'model_catalog_json = ' + q(catalog(c, dir)),
  ]
  return [
    ...entries,
    ...root.filter((x) => !keys.test(x)),
    ...lines.slice(end),
    '',
    marker,
    '[model_providers.openmodel_desktop]',
    'name = "OpenModel"',
    'base_url = ' + q(proxy.url + '/v1'),
    'wire_api = "responses"',
    'http_headers = { Authorization = ' + q('Bearer ' + proxy.secret) + ' }',
    '# End OpenModel',
    '',
  ].join('\n')
}
function patchCode(input, c, proxy) {
  const data = JSON.parse(input || '{}')
  data.model = c.model
  data.env = {
    ...data.env,
    ANTHROPIC_BASE_URL: proxy.url,
    ANTHROPIC_API_KEY: '',
    ANTHROPIC_AUTH_TOKEN: proxy.secret,
    ANTHROPIC_MODEL: c.model,
    CLAUDE_CODE_SUBAGENT_MODEL: c.model,
  }
  for (const v of ['HAIKU', 'SONNET', 'OPUS'])
    data.env['ANTHROPIC_DEFAULT_' + v + '_MODEL'] = c.model
  for (const v of [
    'BEDROCK',
    'VERTEX',
    'FOUNDRY',
    'GATEWAY',
    'MANTLE',
    'ANTHROPIC_AWS',
    'ANTHROPIC_GOOGLE_CLOUD',
  ])
    data.env['CLAUDE_CODE_USE_' + v] = ''
  return JSON.stringify(data, null, 2) + '\n'
}
function backup(name, file, next) {
  const original = read(file)
  const changed = next(original)
  write(record(name), { file, original, changed, existed: fs.existsSync(file), owner: process.pid })
  atomic(file, changed)
}
function undo(name) {
  const f = record(name)
  if (!fs.existsSync(f)) return
  if (name === 'claude-desktop') return restore(f)
  const { file, original, changed, existed } = object(f)
  const now = read(file)
  if (now === changed) {
    if (existed) atomic(file, original)
    else fs.unlinkSync(file)
  } else if (now !== original) {
    if (name === 'claude-code') {
      const data = object(file),
        before = JSON.parse(original || '{}'),
        after = JSON.parse(changed)
      if (data.model === after.model) data.model = before.model
      for (const [k, v] of Object.entries(after.env)) {
        if (data.env?.[k] === v && v !== before.env?.[k]) data.env[k] = before.env?.[k]
      }
      write(file, data)
    } else {
      const origRoot = original
        .split(/^\s*\[/m)[0]
        .split('\n')
        .filter((x) => keys.test(x))
      let owned = false
      const code = now
        .split('\n')
        .filter((line) => {
          if (line.trim() === marker || line.trim() === '# End OpenModel') return false
          if (/^\s*\[/.test(line))
            owned = /^\s*\[model_providers\.openmodel_desktop(?:\.[\w_-]+)?\]\s*(?:#.*)?$/.test(
              line,
            )
          return !owned
        })
        .join('\n')
      let inside = false
      const lines = code.split('\n').filter((x) => {
        if (/^\s*\[/.test(x)) inside = true
        return inside || !keys.test(x)
      })
      atomic(file, [...origRoot, ...lines].join('\n'))
    }
  }
  fs.unlinkSync(f)
}
const storeIds = new Map()
export function appExecutable(name) {
  const app = name === 'chatgpt' ? 'ChatGPT' : 'Claude'
  const custom = process.env['OPENMODEL_' + app.toUpperCase() + '_PATH']
  const paths = win
    ? [
        path.join(root, app, app + '.exe'),
        path.join(root, 'Programs', app, app + '.exe'),
        path.join(root, 'Programs', app + ' Desktop', app + '.exe'),
        path.join(root, app + ' Nest', app + '.exe'),
        path.join(root, 'Anthropic' + app, app + '.exe'),
      ]
    : [
        '/Applications/' + app + '.app/Contents/MacOS/' + app,
        path.join(home, 'Applications', app + '.app/Contents/MacOS', app),
      ]
  const found = [custom, ...paths].find((p) => p && fs.existsSync(p))
  if (found || !win) return found
  if (!storeIds.has(app)) {
    const script =
      "Get-StartApps | Where-Object { $_.Name -eq '" +
      app +
      "' } | Select-Object -First 1 -ExpandProperty AppID"
    const result = spawnSync('powershell.exe', ['-NoProfile', '-Command', script], {
      encoding: 'utf8',
      timeout: 20000,
    })
    const appId = result.stdout?.trim()
    // A slow or failed lookup is not the same as a missing app, so look again next time.
    if (result.error || result.status !== 0) return null
    storeIds.set(
      app,
      appId && /^[a-zA-Z0-9._-]+![a-zA-Z0-9._-]+$/.test(appId)
        ? 'shell:AppsFolder\\' + appId
        : null,
    )
  }
  return storeIds.get(app)
}
export function statuses() {
  return Object.fromEntries(
    names.map((name) => [
      name,
      {
        on: active.has(name),
        model: active.get(name)?.model,
        installed: name === 'claude-code' || !!appExecutable(name),
        pending: fs.existsSync(record(name)) && !active.has(name),
      },
    ]),
  )
}
export function deactivate(name) {
  if (!names.includes(name)) throw Error('Unknown switch')
  undo(name)
  active.get(name)?.proxy.close()
  active.delete(name)
}
// A restarted computer can hand the old process id to another program, so check what it belongs to.
function owned(name) {
  const pid = object(record(name)).owner
  if (!pid || pid === process.pid) return false
  const r = win
    ? spawnSync('tasklist', ['/FI', 'PID eq ' + pid, '/FO', 'CSV', '/NH'], { encoding: 'utf8' })
    : spawnSync('ps', ['-p', String(pid), '-o', 'args='], { encoding: 'utf8' })
  return /openmodel|electron|node|bun/i.test(r.stdout || '')
}
export function recover() {
  for (const name of names) {
    if (owned(name))
      throw Error('Another OpenModel window is managing ' + name + '. Switch it off there first.')
    deactivate(name)
  }
}
// Put back settings left behind when OpenModel was closed without switching off.
export function recoverStale() {
  for (const name of names) {
    try {
      if (!active.has(name) && fs.existsSync(record(name)) && !owned(name)) undo(name)
    } catch (e) {
      console.error('Could not restore ' + name + ': ' + e.message)
    }
  }
}
export function shutdown() {
  for (const n of [...active.keys()]) deactivate(n)
}
export async function activate(name, c, base = root) {
  if (!names.includes(name)) throw Error('Unknown switch')
  await resolveModel(c)
  if (active.has(name)) deactivate(name)
  if (fs.existsSync(record(name)))
    throw Error('An earlier session has settings saved. Close it and use openmodel restore.')
  const route = { ...c }
  const proxy = await bridge(route, name)
  try {
    if (name === 'claude-desktop') {
      claudeProfile(base, c, proxy, record(name))
      write(record(name), { ...object(record(name)), owner: process.pid })
    } else if (name === 'chatgpt') backup(name, config, (s) => patchToml(s, c, proxy))
    else backup(name, claude, (s) => patchCode(s, c, proxy))
    active.set(name, { proxy, model: c.model, route })
    return proxy
  } catch (e) {
    proxy.close()
    undo(name)
    throw e
  }
}
// Main processes of a Windows desktop app. The Claude Code CLI is also called claude.exe, so Claude Desktop is
// recognised by its Electron resources or its Store package folder; helper processes carry --type=.
function winMain(app, action) {
  const script =
    'Get-CimInstance Win32_Process -Filter "Name=\'' +
    app +
    '.exe\'" | Where-Object { $_.CommandLine -notmatch \' --type=\'' +
    (app === 'Claude'
      ? " -and $_.ExecutablePath -and ($_.ExecutablePath -match '\\\\WindowsApps\\\\' -or (Test-Path -LiteralPath (Join-Path (Split-Path $_.ExecutablePath) 'resources\\app.asar')))"
      : '') +
    ' } | ForEach-Object { ' +
    (action || '$_.ProcessId') +
    ' }' +
    (action ? '; exit 0' : '')
  const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', script], {
    encoding: 'utf8',
    timeout: 20000,
  })
  if (r.error || r.status !== 0) throw Error('Could not check whether ' + app + ' is running.')
  return r.stdout.trim()
}
function running(app) {
  if (win) return winMain(app) !== ''
  return spawnSync('/usr/bin/pgrep', ['-x', app]).status === 0
}
async function exited(app, ms) {
  const end = Date.now() + ms
  while (running(app)) {
    if (Date.now() > end) return false
    await new Promise((ok) => setTimeout(ok, 250))
  }
  return true
}
// Closing the window only hides these apps in the Windows system tray, so after a normal close the
// remaining app is ended. The user has already confirmed the restart.
async function quit(app) {
  if (!win) {
    spawnSync('/usr/bin/osascript', ['-e', 'tell application "' + app + '" to quit'], {
      timeout: 15000,
    })
    return exited(app, 15000)
  }
  winMain(app, '[void](Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue).CloseMainWindow()')
  if (await exited(app, 3000)) return true
  winMain(app, 'taskkill.exe /PID $_.ProcessId /T /F 2>&1 | Out-Null')
  return exited(app, 10000)
}
export async function toggle(name, on, c, restart = false) {
  const desktop = name === 'chatgpt' || name === 'claude-desktop'
  const app = name === 'chatgpt' ? 'ChatGPT' : 'Claude'
  const exe = desktop && appExecutable(name)
  if (!names.includes(name)) throw Error('Unknown switch')
  if (!active.has(name) && fs.existsSync(record(name))) {
    recoverStale()
    if (fs.existsSync(record(name)))
      throw Error('Another OpenModel window is using this override. Switch it off there first.')
  }
  if (desktop && !exe && on) throw Error(app + ' is not installed.')
  const wasRunning = desktop && running(app)
  if (wasRunning && restart !== true) return { confirm: app }
  if (wasRunning && !(await quit(app)))
    throw Error('Quit ' + app + ' first. Your settings have not changed.')
  if (on) await activate(name, c)
  else deactivate(name)
  if (exe && (on || wasRunning)) {
    const store = exe.startsWith('shell:')
    const p = win
      ? spawn(store ? 'explorer.exe' : exe, store ? [exe] : [], { detached: true, stdio: 'ignore' })
      : spawn('/usr/bin/open', [exe.split('.app/')[0] + '.app'], {
          detached: true,
          stdio: 'ignore',
        })
    p.unref()
  }
  return { switches: statuses() }
}

export function reroute(c) {
  for (const [name, item] of active) {
    if (c.model !== item.model) {
      const state = object(record(name))
      if (name === 'claude-desktop') {
        const data = object(state.file)
        data.inferenceModels[0].labelOverride = c.model
        write(state.file, data)
      } else {
        const current = read(state.file)
        const updated =
          name === 'chatgpt'
            ? current.replace(/^model = .+$/m, () => 'model = ' + JSON.stringify(c.model))
            : patchCode(current, c, item.proxy)
        if (name === 'chatgpt') catalog(c, dir)
        if (current === state.changed) state.changed = updated
        else if (name === 'claude-code') state.changed = patchCode(state.changed, c, item.proxy)
        write(record(name), state)
        atomic(state.file, updated)
      }
    }
    Object.assign(item.route, c)
    item.model = c.model
  }
}
export async function desktop(name, c) {
  const result = await toggle(name, true, c)
  if (result.confirm)
    throw Error(
      'Quit ' + result.confirm + ' first, or use the OpenModel window to confirm a restart.',
    )
  console.log(
    'OpenModel connected. Quit the desktop app or press Ctrl+C to restore your configuration.',
  )
  const app = name === 'chatgpt' ? 'ChatGPT' : 'Claude'
  const stop = () => {
    clearInterval(timer)
    shutdown()
  }
  let missed = 0
  const timer = setInterval(() => {
    let open = true
    try {
      open = running(app)
    } catch {}
    if (open) missed = 0
    else if (++missed >= 5) stop()
  }, 2000)
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
}
