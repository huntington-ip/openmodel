import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import tls from 'node:tls'
import { spawn, spawnSync } from 'node:child_process'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { adapt } from './translate.mjs'
import { isOffice, officeFetch } from './office.mjs'

// Trust the computer's own certificate store (macOS Keychain, Windows store) as well as Node's bundled list,
// so HTTPS endpoints signed by a private CA the machine already trusts (an office CA) work like they do in a browser.
try {
  if (tls.getCACertificates && tls.setDefaultCACertificates)
    tls.setDefaultCACertificates([
      ...new Set([...tls.getCACertificates('default'), ...tls.getCACertificates('system')]),
    ])
} catch {}
const certErrors = new Set([
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'CERT_HAS_EXPIRED',
  'ERR_TLS_CERT_ALTNAME_INVALID',
])

export const home = os.homedir(),
  win = process.platform === 'win32'
export const dir =
  process.env.OPENMODEL_HOME ||
  path.join(
    win ? process.env.APPDATA : process.env.XDG_CONFIG_HOME || path.join(home, '.config'),
    'openmodel',
  )
const file = path.join(dir, 'config.json')
export const token = () => randomBytes(24).toString('hex')
export function read() {
  return fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : { endpoint: 'http://127.0.0.1:11434/v1', key: '', model: '' }
}
export function save(config) {
  const prev = read()
  const profiles = { ...prev.profiles }
  if (prev.endpoint && prev.model)
    profiles[prev.endpoint] = { model: prev.model, key: prev.key, chatOnly: prev.chatOnly }
  profiles[config.endpoint] = { model: config.model, key: config.key, chatOnly: config.chatOnly }
  config = { ...config, profiles }
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const tmp = file + '.' + token()
  fs.writeFileSync(tmp, JSON.stringify(config, null, 2), { mode: 0o600, flag: 'wx' })
  fs.renameSync(tmp, file)
}
export function endpoint(input) {
  const url = new URL(input.trim())
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.password ||
    url.username ||
    url.search ||
    url.hash
  )
    throw Error('Use an HTTP or HTTPS base URL without credentials or query parameters.')
  url.pathname = url.pathname
    .replace(/\/(chat\/completions|models|responses|messages|api\/tags)\/?$/, '')
    .replace(/\/+$/, '')
  if (url.pathname === '/') url.pathname = '/v1'
  return url.href.replace(/\/+$/, '')
}
export function settings(data = {}, stored = read()) {
  const url = endpoint(data.endpoint || stored.endpoint)
  if (url !== endpoint(stored.endpoint) && Object.hasOwn(stored.profiles || {}, url))
    stored = { endpoint: url, ...stored.profiles[url] }
  const same = url === endpoint(stored.endpoint)
  const model = (data.model ?? (same ? stored.model : '') ?? '').trim()
  if (/[\x00-\x1f]/.test(model) || model.length > 512 || model.startsWith('-'))
    throw Error('Invalid model identifier.')
  return {
    endpoint: url,
    model,
    key: data.key ?? (same ? stored.key : '') ?? '',
    chatOnly: data.chatOnly ?? Boolean(same && stored.chatOnly),
  }
}
export async function upstream(c, route, body, signal) {
  const headers = { 'content-type': 'application/json' }
  if (c.key) headers.authorization = 'Bearer ' + c.key
  if (route.startsWith('messages')) headers['anthropic-version'] = '2023-06-01'
  try {
    const url = c.endpoint + '/' + route
    return await (isOffice(url) ? officeFetch : fetch)(url, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: signal || AbortSignal.timeout(body ? 300000 : 12000),
    })
  } catch (e) {
    const code = e.cause?.code || e.code || e.message
    if (certErrors.has(code))
      throw Error(
        'Cannot reach ' + c.endpoint + ': its HTTPS certificate is not trusted on this computer (' + code +
          '). Install and trust the certificate authority that signed it, then try again.',
      )
    throw Error('Cannot reach ' + c.endpoint + ' (' + code + ')')
  }
}
export async function models(c) {
  const r = await upstream(c, 'models')
  if (!r.ok)
    throw Error(
      'Model discovery returned HTTP ' +
        r.status +
        '. Check the address and key, or enter a model ID manually.',
    )
  const ids = (await r.json()).data?.map((x) => x.id).filter((x) => typeof x === 'string' && x)
  if (!ids?.length) throw Error('No model IDs returned. Enter a model ID manually.')
  return ids
}
export async function resolveModel(c) {
  if (!c.model) {
    const ids = await models(c)
    c.model = ids.find((x) => !/(embed|rerank|whisper|tts)/i.test(x)) || ids[0]
  }
  return c
}
export async function check(c) {
  await resolveModel(c)
  const r = await upstream(c, 'chat/completions', {
    model: c.model,
    messages: [{ role: 'user', content: 'Reply with only OK.' }],
    stream: false,
    max_tokens: 128,
  })
  if (!r.ok) throw Error('Inference returned HTTP ' + r.status + '. Check model, key and endpoint.')
  if (!(await r.json()).choices?.[0]?.message?.content)
    throw Error('No text returned by the selected model.')
  return c.model
}
export async function bodyOf(req, limit = 32 * 1024 * 1024) {
  const parts = []
  let size = 0
  for await (const chunk of req) {
    if ((size += chunk.length) > limit) throw Error('Request too large')
    parts.push(chunk)
  }
  return JSON.parse(Buffer.concat(parts).toString())
}
export function json(res, status, value) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(value))
}
export async function listen(handler) {
  const server = createServer(async (req, res) => {
    try {
      await handler(req, res)
    } catch (e) {
      if (!res.headersSent) json(res, 502, { error: { message: e.message } })
      else res.destroy()
    }
  })
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    close() {
      server.close()
      server.closeAllConnections()
    },
  }
}
export async function bridge(c, kind = '') {
  const secret = token()
  const server = await listen(async (req, res) => {
    if (req.headers.authorization !== 'Bearer ' + secret && req.headers['x-api-key'] !== secret)
      return json(res, 401, { error: 'Unauthorized' })
    const selected = { ...c }
    const route = req.url.split('?')[0].replace(/^\/v1\//, '')
    if (route === 'models' && req.method === 'GET' && kind === 'claude-desktop') {
      const id = 'claude-sonnet-5'
      return json(res, 200, {
        data: [
          {
            id,
            display_name: selected.model,
            type: 'model',
            created_at: '2026-06-30T00:00:00Z',
            anthropic_family_tier: 'sonnet',
            is_family_default: true,
          },
        ],
        has_more: false,
        first_id: id,
        last_id: id,
      })
    }
    if (route === 'models' && req.method === 'GET')
      return json(res, 200, {
        object: 'list',
        data: [{ id: selected.model, object: 'model', owned_by: 'openmodel' }],
      })
    if (
      req.method !== 'POST' ||
      !['messages', 'responses', 'chat/completions', 'messages/count_tokens'].includes(route)
    )
      return json(res, 404, { error: 'Unsupported route' })
    const b = await bodyOf(req)
    b.model = selected.model
    if (route === 'responses' && Array.isArray(b.input)) {
      for (const item of b.input) if (item.role === 'developer') item.role = 'system'
    }
    const ac = new AbortController()
    res.on('close', () => ac.abort())
    const signal = AbortSignal.any([ac.signal, AbortSignal.timeout(900000)])
    const native = route === 'chat/completions' || !selected.chatOnly
    let r = native ? await upstream(selected, route, b, signal) : null
    if (process.env.OPENMODEL_DEBUG)
      console.error('OpenModel', route, selected.model, r?.status || 'adapter')
    if (route !== 'chat/completions' && (!r || [404, 405, 501].includes(r.status))) {
      await r?.body?.cancel()
      return adapt(selected, route, b, res, signal, upstream)
    }
    res.writeHead(r.status, {
      'content-type': r.headers.get('content-type') || 'application/json',
      'cache-control': 'no-store',
    })
    if (r.body) await pipeline(Readable.fromWeb(r.body), res)
    else res.end()
  })
  return { ...server, secret }
}
export const clients = ['codex', 'claude', 'opencode']
export function binary(name) {
  if (!clients.includes(name)) throw Error('Choose codex, claude or opencode.')
  const dirs = [
    ...(process.env.PATH || '').split(path.delimiter),
    path.join(home, '.local/bin'),
    path.join(home, '.opencode/bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
  ]
  if (win) dirs.push(path.join(process.env.APPDATA, 'npm'))
  for (const folder of dirs.filter((x) => path.isAbsolute(x))) {
    for (const ext of win ? ['.exe', '.cmd'] : ['']) {
      const f = path.join(folder, name + ext)
      try {
        fs.accessSync(f, fs.constants.X_OK)
        if (fs.statSync(f).isFile()) return f
      } catch {}
    }
  }
}
function executable(file) {
  if (!win || !file.endsWith('.cmd')) return [file]
  const root = path.dirname(file)
  const name = path.basename(file, '.cmd')
  const pkg = {
    codex: '@openai/codex',
    claude: '@anthropic-ai/claude-code',
    opencode: 'opencode-ai',
  }[name]
  const module = path.join(root, 'node_modules', pkg)
  const manifest = path.join(module, 'package.json')
  if (!fs.existsSync(manifest))
    throw Error('Install the native agent executable or its npm package.')
  const bin = JSON.parse(fs.readFileSync(manifest, 'utf8')).bin
  const script = path.resolve(module, typeof bin === 'string' ? bin : bin[name])
  return script.endsWith('.exe') ? [script] : ['node.exe', script]
}
function invokeVersion(file) {
  if (!file) return ''
  const [cmd, ...args] = executable(file)
  return spawnSync(cmd, [...args, '--version'], { encoding: 'utf8', timeout: 5000 }).stdout || ''
}
export function clientOptions(name, c, proxy, args) {
  const env = { ...process.env }
  delete env.OPENMODEL_API_KEY
  const base = proxy.url + '/v1'
  const key = proxy.secret
  let flags = []
  if (name === 'codex') {
    env.OPENMODEL_SESSION_KEY = key
    const provider = {
      name: 'OpenModel',
      base_url: base,
      wire_api: 'responses',
      env_key: 'OPENMODEL_SESSION_KEY',
    }
    flags = ['-c', 'model_provider="openmodel"', '-c', 'model=' + JSON.stringify(c.model)]
    for (const [k, v] of Object.entries(provider))
      flags.push('-c', 'model_providers.openmodel.' + k + '=' + JSON.stringify(v))
  } else if (name === 'claude') {
    for (const k of Object.keys(env)) if (/^CLAUDE_CODE_USE_|^ANTHROPIC_/.test(k)) delete env[k]
    Object.assign(env, {
      ANTHROPIC_BASE_URL: proxy.url,
      ANTHROPIC_AUTH_TOKEN: key,
      ANTHROPIC_API_KEY: '',
      CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST: '1',
      CLAUDE_CODE_SUBAGENT_MODEL: c.model,
      ANTHROPIC_MODEL: c.model,
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS: '1',
    })
    for (const tier of ['HAIKU', 'SONNET', 'OPUS'])
      env['ANTHROPIC_DEFAULT_' + tier + '_MODEL'] = c.model
    flags = ['--model', c.model]
  } else {
    const alias =
      /^[a-z0-9_.:-]+$/i.test(c.model) && !Object.hasOwn(Object.prototype, c.model)
        ? c.model
        : 'selected'
    const model = 'openmodel/' + alias
    env.OPENCODE_CONFIG_CONTENT = JSON.stringify({
      model,
      small_model: model,
      provider: {
        openmodel: {
          npm: '@ai-sdk/openai-compatible',
          name: 'OpenModel',
          options: { baseURL: base, apiKey: key },
          models: { [alias]: { name: alias } },
        },
      },
    })
    const ver = invokeVersion(binary(name))
    if (/^(?:opencode )?v?2[.]/.test(ver.trim()) && !args.includes('--standalone'))
      flags = ['--standalone']
    if (args[0] === 'run') args = ['run', '--model', model, ...args.slice(1)]
    else if (!flags.length && !args.length) flags = ['--model', model]
  }
  return { env, args: [...flags, ...args] }
}
export async function launch(name, c, args = [], stock = false) {
  const exe = binary(name)
  if (!exe) throw Error(name + ' is not installed. Install it, then reopen OpenModel.')
  if (!stock) await resolveModel(c)
  const proxy = stock ? { close() {} } : await bridge(c)
  let folder
  try {
    let { env, args: argv } = stock
      ? { env: { ...process.env }, args }
      : clientOptions(name, c, proxy, args)
    delete env.OPENMODEL_API_KEY
    if (!stock && name === 'codex') {
      const { catalog } = await import('./desktop.mjs')
      folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openmodel-'))
      argv.unshift('-c', 'model_catalog_json=' + JSON.stringify(catalog(c, folder)))
    }
    console.error(
      'OpenModel  ' + name + ' → ' + (stock ? 'Agent default' : c.model + '  ·  ' + c.endpoint),
    )
    const [program, ...prefix] = executable(exe)
    const child = spawn(program, [...prefix, ...argv], { env, stdio: 'inherit' })
    const interrupt = () => {
      if (!child.killed) child.kill('SIGINT')
    }
    process.on('SIGINT', interrupt)
    try {
      return await new Promise((ok, fail) => {
        child.once('error', fail)
        child.once('exit', (code) => ok(code ?? 1))
      })
    } finally {
      process.off('SIGINT', interrupt)
    }
  } finally {
    proxy.close()
    if (folder) fs.rmSync(folder, { recursive: true, force: true })
  }
}
