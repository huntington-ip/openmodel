import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
const src = process.argv[2], child = process.argv[3]
const load = (f) => import(pathToFileURL(path.resolve(src, f)).href)
const { toggle, statuses, appExecutable } = await load('switches.mjs')
const { listen, json } = await load('core.mjs')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const hits = []
const fake = await listen(async (req, res) => { hits.push(req.method + ' ' + req.url); req.resume(); json(res, 200, { data: [{ id: 'test-model' }] }) })
const c = { endpoint: fake.url + '/v1', key: '', model: 'test-model' }
if (child) { const r = await toggle('claude-desktop', true, c, true); console.log('child on', !!r.switches); process.kill(process.pid, 'SIGKILL') }
const exe = appExecutable('claude-desktop')
const kill = () => spawnSync('powershell.exe', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process -Filter \"Name='claude.exe'\" | ? { $_.ExecutablePath -match 'WindowsApps|AnthropicClaude|Claude-3p' } | % { taskkill /PID $_.ProcessId /T /F } 2>&1 | Out-Null"])
const open = async () => { spawn(exe.startsWith('shell:') ? 'explorer.exe' : exe, exe.startsWith('shell:') ? [exe] : [], { detached: true, stdio: 'ignore' }).unref(); await wait(14000) }
const flip = async (label, on) => {
  const t = Date.now(); let out
  try { let r = await toggle('claude-desktop', on, c, false); if (r.confirm) r = await toggle('claude-desktop', on, c, true); out = 'OK' } catch (e) { out = 'FAILED: ' + e.message }
  if (out === 'OK' && on) { hits.length = 0; await wait(14000) }
  console.log('RESULT', src, '|', label, on ? 'ON' : 'OFF', '|', out, '| Claude called OpenModel:', hits.length, '|', Date.now() - t, 'ms')
}
await open(); kill(); await wait(2000)
await flip('Claude fully quit', true); kill(); await wait(1500); await flip('Claude fully quit', false)
const d = path.join(process.env.TEMP, 'cli'); fs.mkdirSync(d, { recursive: true }); fs.copyFileSync(process.execPath, path.join(d, 'claude.exe'))
const cli = spawn(path.join(d, 'claude.exe'), ['-e', 'setTimeout(()=>{},9e5)'], { stdio: 'ignore' })
await flip('Claude quit, Claude Code terminal open', true); await flip('Claude quit, Claude Code terminal open', false)
cli.kill(); kill(); await wait(1500)
console.log(spawnSync(process.execPath, ['probe.mjs', src, 'child'], { encoding: 'utf8' }).stdout.trim())
kill(); await wait(1500)
console.log('status after OpenModel was killed', JSON.stringify(statuses()['claude-desktop']))
await flip('OpenModel was killed while on', true); await flip('OpenModel was killed while on', false)
kill(); process.exit(0)
