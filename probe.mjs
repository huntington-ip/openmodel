import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
const L = process.env.LOCALAPPDATA
const ps = (s) => spawnSync('powershell.exe', ['-NoProfile', '-Command', s], { encoding: 'utf8' })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const procs = () => console.log(ps("Get-CimInstance Win32_Process -Filter \"Name='claude.exe'\" | Select-Object ProcessId,ParentProcessId,ExecutablePath,@{n='c';e={$_.CommandLine.Substring(0,[Math]::Min(150,$_.CommandLine.Length))}} | ? c -notmatch '--type=' | Format-Table -Wrap -AutoSize | Out-String -Width 260").stdout)
const show = (label) => {
  console.log('==', label)
  const roots = [path.join(L, 'Claude'), path.join(L, 'Claude-3p'), path.join(process.env.APPDATA, 'Claude'), path.join(process.env.APPDATA, 'Claude-3p')]
  const pk = path.join(L, 'Packages')
  for (const p of fs.existsSync(pk) ? fs.readdirSync(pk).filter((x) => /claude/i.test(x)) : [])
    for (const [a, b] of [['Local', 'Claude'], ['Local', 'Claude-3p'], ['Roaming', 'Claude'], ['Roaming', 'Claude-3p']]) roots.push(path.join(pk, p, 'LocalCache', a, b))
  for (const r of roots) {
    if (!fs.existsSync(r)) { console.log('absent ', r); continue }
    let m = {}, d = {}
    try { m = JSON.parse(fs.readFileSync(path.join(r, 'configLibrary/_meta.json'), 'utf8')) } catch {}
    try { d = JSON.parse(fs.readFileSync(path.join(r, 'claude_desktop_config.json'), 'utf8')) } catch {}
    console.log('present', r, 'entries', fs.readdirSync(r).length, 'applied', m.appliedId, 'mode', d.deploymentMode)
  }
}
const logs = () => {
  for (const r of [L, process.env.APPDATA]) for (const f of fs.globSync(path.join(r, '**/main.log').replaceAll('\\', '/'))) {
    const t = fs.readFileSync(f, 'utf8'); console.log('LOG', f, t.length)
    console.log(t.split('\n').filter((x) => /3p|gateway|deployment|tray|configLibrary|managedConfig/i.test(x)).slice(-25).map((x) => x.slice(0, 260)).join('\n'))
  }
}
const { toggle, statuses, appExecutable, shutdown } = await import('./switches.mjs')
const { listen, json } = await import('./core.mjs')
const hits = []
const fake = await listen(async (req, res) => { hits.push(req.method + ' ' + req.url); req.resume(); json(res, 200, { data: [{ id: 'test-model' }] }) })
const c = { endpoint: fake.url + '/v1', key: '', model: 'test-model' }
const cliDir = path.join(process.env.TEMP, 'cli'); fs.mkdirSync(cliDir, { recursive: true }); fs.copyFileSync(process.execPath, path.join(cliDir, 'claude.exe'))
const cli = spawn(path.join(cliDir, 'claude.exe'), ['-e', 'setTimeout(()=>{},9e5)'], { stdio: 'ignore' }); let cliDead = false; cli.on('exit', () => (cliDead = true))
console.log('exe', appExecutable('claude-desktop'))
const exe = appExecutable('claude-desktop')
spawn(exe.startsWith('shell:') ? 'explorer.exe' : exe, exe.startsWith('shell:') ? [exe] : [], { detached: true, stdio: 'ignore' }).unref()
await wait(15000); show('Claude running normally')
for (const on of [true, false]) {
  const t = Date.now()
  try {
    let r = await toggle('claude-desktop', on, c, false); if (r.confirm) r = await toggle('claude-desktop', on, c, true)
    console.log('SWITCH', on, 'OK', JSON.stringify(r.switches?.['claude-desktop']), Date.now() - t, 'ms')
  } catch (e) { console.log('SWITCH', on, 'FAILED:', e.message, Date.now() - t, 'ms') }
  await wait(20000); procs(); show('after switch ' + on); console.log('gateway hits', hits.splice(0))
}
console.log('Claude Code stand-in survived:', !cliDead); logs(); cli.kill(); process.exit(0)
