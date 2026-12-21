#!/usr/bin/env node
import { desktop, recover } from './switches.mjs'
import { launch, settings, save, resolveModel, models, check } from './core.mjs'
import fs from 'node:fs'
import { start } from './app.mjs'
const help = `OpenModel • Launch coding agents with your own endpoint

  openmodel                           Open the launcher
  openmodel setup URL [--key-stdin]   Save an endpoint and discover a model
  openmodel models                    List available models
  openmodel use MODEL                 Set your default model
  openmodel test                      Send a short test prompt
  openmodel launch codex|claude|opencode [options] [-- client arguments]

  openmodel launch chatgpt|claude-desktop   Experimental desktop profiles
  openmodel restore                   Restore interrupted app overrides

Options
  --endpoint URL     Use a different OpenAI-compatible API base
  --model ID         Select a model for this launch
  --chat-only        Translate Responses and Messages to Chat Completions
  --key-stdin        Read a key from stdin, or use OPENMODEL_API_KEY
  --default          Launch with the client’s own settings
  --no-open          Print a local launcher URL without opening a browser`
async function main(args) {
  const sep = args.indexOf('--')
  const pass = sep < 0 ? [] : args.splice(sep).slice(1)
  const values = {
    endpoint: process.env.OPENMODEL_ENDPOINT,
    model: process.env.OPENMODEL_MODEL,
    key: process.env.OPENMODEL_API_KEY,
  }
  const rest = []
  let open = true,
    stock = false
  while (args.length) {
    const a = args.shift()
    if (['--endpoint', '--model'].includes(a)) {
      const v = args.shift()
      if (!v) throw Error('Missing value for ' + a)
      values[a.slice(2)] = v
    } else if (a === '--key-stdin') values.key = fs.readFileSync(0, 'utf8').trim()
    else if (a === '--chat-only') values.chatOnly = true
    else if (a === '--default') stock = true
    else if (a === '--no-open') open = false
    else if (['--help', '-h', 'help'].includes(a)) return console.log(help)
    else rest.push(a)
  }
  const [cmd, target, ...extra] = rest
  if (!cmd || cmd === 'ui') return start(open)
  if (cmd === 'setup' && target) values.endpoint = target
  if (cmd === 'use') values.model = target
  if (cmd === 'restore') return recover()
  const c = settings(values)
  if (cmd === 'launch' && ['claude-desktop', 'chatgpt'].includes(target)) return desktop(target, c)
  if (cmd === 'launch')
    return (process.exitCode = await launch(target, c, [...extra, ...pass], stock))
  if (cmd === 'models') return console.log((await models(c)).join('\n'))
  if (cmd === 'test') return console.log('Connected to ' + (await check(c)))
  if (cmd === 'setup' || cmd === 'use') {
    if (cmd === 'use' && !target) throw Error('Specify a model ID.')
    await resolveModel(c)
    save(c)
    return console.log('Saved ' + c.model + ' at ' + c.endpoint)
  }
  throw Error(help)
}
main(process.argv.slice(2)).catch((e) => {
  console.error('OpenModel: ' + e.message)
  process.exitCode = 1
})
