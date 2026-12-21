import { toggle, statuses, shutdown, reroute, recoverStale } from './switches.mjs'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {
  dir,
  home,
  win,
  settings,
  save,
  read,
  clients,
  binary,
  listen,
  bodyOf,
  json,
  token,
  check,
  models,
  resolveModel,
} from './core.mjs'
import { ui } from './ui.mjs'

function run(program, args, cwd) {
  return new Promise((resolve, reject) => {
    const p = spawn(program, args, { cwd, stdio: 'ignore', detached: true })
    p.once('error', reject)
    p.once('spawn', () => {
      p.unref()
      resolve()
    })
  })
}
const mac = process.platform === 'darwin'
const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'"
async function terminal(name, cli, cwd) {
  if (!binary(name)) throw Error('Install the agent before launching it.')
  const compiled =
    typeof Bun !== 'undefined' &&
    (/\$bunfs/i.test(import.meta.url) || !process.argv[1]?.endsWith('.mjs'))
  const parts = cli
    ? [...cli, 'launch', name]
    : [process.execPath, ...(compiled ? [] : [fs.realpathSync(process.argv[1])]), 'launch', name]
  if (mac) {
    const script = path.join(dir, 'Launch-' + token() + '.command')
    fs.writeFileSync(
      script,
      '#!/bin/sh\nrm -f "$0"\ncd ' +
        quote(cwd) +
        ' || exit 1\nexec ' +
        parts.map(quote).join(' ') +
        '\n',
      { mode: 0o700 },
    )
    return run('/usr/bin/open', ['-a', 'Terminal', script])
  }
  if (win) {
    const cmd = '& ' + parts.map((s) => "'" + s.replaceAll("'", "''") + "'").join(' ')
    const encoded = Buffer.from(cmd, 'utf16le').toString('base64')
    return run(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        "Start-Process powershell.exe -ArgumentList '-NoProfile -NoExit -EncodedCommand " +
          encoded +
          "'",
      ],
      cwd,
    )
  }
  for (const [term, opt] of [
    ['x-terminal-emulator', '-e'],
    ['gnome-terminal', '--'],
    ['konsole', '-e'],
    ['xterm', '-e'],
  ]) {
    try {
      await run(term, [opt, ...parts], cwd)
      return
    } catch {}
  }
  throw Error('No terminal found. Run openmodel launch ' + name + ' in your shell.')
}
export async function start(open = true, desktop = {}) {
  let folder = desktop.folder || process.cwd()
  if (mac && process.cwd() === '/') process.chdir(home)
  recoverStale()
  const nonce = token()
  let locked = false
  const server = await listen(async (req, res) => {
    if (desktop.secret && req.headers['x-openmodel-app'] !== desktop.secret)
      return json(res, 403, { error: 'App session required' })
    if (req.headers.host !== new URL(server.url).host)
      return json(res, 403, { error: 'Invalid host' })
    if (req.url === '/' && req.method === 'GET') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'content-security-policy':
          "default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-" +
          nonce +
          "'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      })
      return res.end(ui.replaceAll('NONCE', nonce))
    }
    if (
      req.method !== 'POST' ||
      req.headers.origin !== server.url ||
      req.headers['x-openmodel'] !== nonce
    )
      return json(res, 403, { error: 'Forbidden' })
    const b = await bodyOf(req, 16384)
    const c = settings(b)
    if (req.url === '/folder' && desktop.pickFolder) {
      folder = (await desktop.pickFolder(folder)) || folder
      return json(res, 200, { folder })
    }
    if (req.url === '/state')
      return json(res, 200, {
        endpoint: c.endpoint,
        model: c.model,
        chatOnly: c.chatOnly,
        hasKey: !!c.key,
        switches: statuses(),
        profiles: Object.keys(read().profiles || {}),
        clients: clients.filter((x) => binary(x)),
        folder,
        canPickFolder: !!desktop.pickFolder,
      })
    if (req.url === '/models') return json(res, 200, { ids: await models(c) })
    if (req.url === '/test') return json(res, 200, { model: await check(c) })
    if (locked) throw Error('Another change is still being applied.')
    locked = true
    try {
      if (req.url === '/switch') {
        if (typeof b.on !== 'boolean') throw Error('Choose on or off.')
        if (b.on) await resolveModel(c)
        const result = await toggle(b.name, b.on === true, c, b.restart === true)
        if (!result.confirm && b.on) {
          save(c)
          reroute(c)
        }
        return json(res, 200, result.confirm ? result : { switches: statuses() })
      }
      if (req.url === '/save' || req.url === '/launch') {
        await resolveModel(c)
        if (req.url === '/launch' && !clients.includes(b.client)) throw Error('Invalid agent')
        save(c)
        reroute(c)
        if (req.url === '/launch') await terminal(b.client, desktop.cli, folder)
        return json(res, 200, { model: c.model })
      }
      if (req.url === '/quit') {
        shutdown()
        json(res, 200, {})
        setTimeout(desktop.quit || server.close, 100)
        return
      }
      json(res, 404, { error: 'Unknown command' })
    } finally {
      locked = false
    }
  })
  if (desktop.secret) return { ...server, busy: () => locked }
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'])
    process.once(sig, () => {
      shutdown()
      server.close()
    })
  console.log('OpenModel  ' + server.url + '  ·  Ctrl+C to quit')
  if (open)
    await run(
      mac ? '/usr/bin/open' : win ? 'rundll32.exe' : 'xdg-open',
      win ? ['url.dll,FileProtocolHandler', server.url] : [server.url],
    ).catch(() => console.log('Open the link above in your browser.'))
  return server
}
