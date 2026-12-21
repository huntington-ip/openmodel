import fs from 'node:fs'
import path from 'node:path'
import { dir } from './core.mjs'
const id = 'afe5a7e0-fdae-4fb5-9561-1fb7c544c324'
const backup = path.join(dir, 'claude-restore.json')
export function write(f, data) {
  fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 })
  const tmp = f + '.openmodel-' + process.pid
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { flag: 'wx', mode: 0o600 })
  fs.renameSync(tmp, f)
}
const load = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {})
export function catalog(c, folder) {
  const out = path.join(folder, 'openmodel-catalog.json')
  const context = /^mistral-5-(nano|flash)(:|$)/.test(c.model) ? 1048576 : undefined
  write(out, {
    models: [
      {
        slug: c.model,
        display_name: c.model,
        description: 'OpenModel',
        visibility: 'list',
        priority: 1,
        supported_in_api: true,
        shell_type: 'unified_exec',
        supported_reasoning_levels: [],
        base_instructions:
          'You are a coding agent. Follow the user’s instructions and project conventions. Use the supplied tools to inspect relevant files, implement changes, and verify the results.',
        supports_reasoning_summaries: false,
        default_reasoning_summary: 'auto',
        support_verbosity: false,
        truncation_policy: { mode: 'tokens', limit: 10000 },
        supports_parallel_tool_calls: true,
        context_window: context,
        max_context_window: context,
        effective_context_window_percent: 95,
        experimental_supported_tools: [],
        input_modalities: ['text'],
        supports_search_tool: false,
      },
    ],
  })
  return out
}
export function claudeProfile(base, c, proxy, record = backup) {
  const root = path.join(base, 'Claude-3p'),
    lib = path.join(root, 'configLibrary')
  const meta = path.join(lib, '_meta.json'),
    file = path.join(lib, id + '.json')
  const configs = ['Claude', 'Claude-3p'].map((n) =>
    path.join(base, n, 'claude_desktop_config.json'),
  )
  if (fs.existsSync(record))
    throw Error('Close the existing desktop session or run openmodel restore.')
  const data = load(meta)
  const state = {
    owner: process.pid,
    meta,
    file,
    previous: data.appliedId,
    modes: configs.map((f) => [f, load(f).deploymentMode ?? null]),
  }
  if (fs.existsSync(file)) throw Error('OpenModel profile already exists.')
  write(record, state)
  write(file, {
    deploymentDisplayName: 'OpenModel',
    inferenceProvider: 'gateway',
    inferenceGatewayBaseUrl: proxy.url,
    inferenceGatewayApiKey: proxy.secret,
    inferenceGatewayAuthScheme: 'bearer',
    inferenceModels: [
      {
        name: 'claude-sonnet-5',
        labelOverride: c.model,
        anthropicFamilyTier: 'sonnet',
        isFamilyDefault: true,
      },
    ],
    disableDeploymentModeChooser: true,
  })
  write(meta, {
    ...data,
    appliedId: id,
    entries: [...(data.entries || []), { id, name: 'OpenModel' }],
  })
  for (const [f] of state.modes) write(f, { ...load(f), deploymentMode: '3p' })
}
export function restore(record = backup) {
  if (!fs.existsSync(record)) return
  const { meta, file, previous, modes } = load(record)
  const data = load(meta)
  if (data.appliedId === id) {
    data.appliedId = previous
    for (const [f, mode] of modes) {
      const cfg = load(f)
      if (cfg.deploymentMode === '3p') {
        if (mode === null) delete cfg.deploymentMode
        else cfg.deploymentMode = mode
        write(f, cfg)
      }
    }
  }
  data.entries = (data.entries || []).filter((x) => x.id !== id)
  write(meta, data)
  fs.rmSync(file, { force: true })
  fs.unlinkSync(record)
}
