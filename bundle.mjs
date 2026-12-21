import { build, Platform, Arch } from 'electron-builder'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
const target = process.argv[2] || process.platform
const arch = process.argv[3] || process.arch
const platform = { darwin: Platform.MAC, linux: Platform.LINUX, win32: Platform.WINDOWS }[target]
if (!platform || !['arm64', 'x64'].includes(arch))
  throw Error('Expected darwin, win32 or linux and arm64 or x64')
const name = target === 'win32' ? 'openmodel.exe' : 'openmodel'
const dest = path.resolve('dist', 'cli-' + target + '-' + arch, name)
fs.mkdirSync(path.dirname(dest), { recursive: true })
execFileSync(
  process.env.BUN || 'bun',
  [
    'build',
    'openmodel.mjs',
    '--compile',
    '--target=bun-' + (target === 'win32' ? 'windows' : target) + '-' + arch,
    '--outfile',
    dest,
  ],
  { stdio: 'inherit' },
)
const output = path.resolve('dist', 'app-' + target + '-' + arch)
await build({
  targets: platform.createTarget([], Arch[arch]),
  publish: 'never',
  config: {
    appId: 'com.huntingtonip.openmodel',
    productName: 'OpenModel',
    directories: { output },
    asar: true,
    npmRebuild: false,
    files: [
      'electron.mjs',
      'office.mjs',
      'app.mjs',
      'core.mjs',
      'desktop.mjs',
      'switches.mjs',
      'translate.mjs',
      'ui.mjs',
      'icon.png',
      'package.json',
    ],
    extraResources: [{ from: dest, to: 'bin/' + name }],
    artifactName: 'OpenModel-${version}-${os}-${arch}.${ext}',
    mac: {
      icon: 'icon.icns',
      target: 'dmg',
      identity: '-',
      hardenedRuntime: false,
      category: 'public.app-category.developer-tools',
      extendInfo: {
        NSLocalNetworkUsageDescription:
          'OpenModel connects coding agents to the model endpoint you choose.',
      },
    },
    dmg: { sign: false },
    win: { target: 'nsis', icon: 'icon.png' },
    nsis: {
      oneClick: false,
      perMachine: false,
      allowToChangeInstallationDirectory: true,
      createDesktopShortcut: true,
    },
    linux: {
      target: 'AppImage',
      icon: 'icon.png',
      category: 'Development',
      executableName: 'openmodel-desktop',
    },
  },
})
