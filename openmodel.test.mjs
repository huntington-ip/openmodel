import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openmodel-test-'))
process.env.OPENMODEL_HOME = path.join(root, 'settings')
process.env.CLAUDE_CONFIG_DIR = path.join(root, 'code')
process.env.CODEX_HOME = path.join(root, 'codex')
const { bridge, bodyOf, json, listen, settings, models, resolveModel, save, read, endpoint } =
  await import('./core.mjs')
const { activate, reroute, shutdown, deactivate, statuses } = await import('./switches.mjs')
const { start } = await import('./app.mjs')
const { chatRequest } = await import('./translate.mjs')
const seen = []
const remote = await listen(async (req, res) => {
  if (req.headers.authorization !== 'Bearer local-test') return json(res, 401, {})
  if (req.url === '/v1/models')
    return json(res, 200, {
      data: [{ id: 'embed-small' }, { id: 'example/org/model:8b' }, { id: 'other-chat' }],
    })
  const b = await bodyOf(req)
  seen.push(b)
  if (req.url !== '/v1/chat/completions') return json(res, 404, {})
  json(res, 200, { choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }] })
})
const c = { endpoint: remote.url + '/v1', key: 'local-test', model: 'example/org/model:8b' }
const send = (p, route, body) =>
  fetch(p.url + '/v1/' + route, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + p.secret },
    body: JSON.stringify(body),
  })
after(() => {
  shutdown()
  remote.close()
  fs.rmSync(root, { recursive: true, force: true })
})
test('normalizes common base URLs and never reuses credentials at a new endpoint', () => {
  assert.equal(endpoint(remote.url + '/v1/chat/completions'), c.endpoint)
  assert.equal(endpoint(remote.url), c.endpoint)
  assert.throws(() => endpoint('file:///tmp/x'))
  save(c)
  assert.equal(settings({ endpoint: 'https://example.org' }).key, '')
  assert.equal(settings({ endpoint: c.endpoint }).key, c.key)
  assert.equal(read().model, c.model)
})
test('discovers arbitrary IDs and auto-selects a chat model', async () => {
  assert.deepEqual(await models(c), ['embed-small', c.model, 'other-chat'])
  assert.equal((await resolveModel({ ...c, model: '' })).model, c.model)
})
test('session key required and selected model always wins', async () => {
  const p = await bridge(c)
  try {
    assert.equal((await fetch(p.url + '/v1/models')).status, 401)
    const r = await send(p, 'chat/completions', { model: 'ignored', messages: [] })
    assert.equal(r.status, 200)
    assert.equal(seen.at(-1).model, c.model)
  } finally {
    p.close()
  }
})
test('fallback handles Codex and Claude event streams and developer messages', async () => {
  const p = await bridge(c)
  try {
    const r = await send(p, 'responses', {
      stream: true,
      input: [
        { role: 'developer', content: 'rules' },
        { role: 'user', content: 'hi' },
      ],
    })
    assert.match(await r.text(), /response.completed/)
    assert.equal(seen.at(-1).messages[0].role, 'system')
    const a = await send(p, 'messages', {
      messages: [{ role: 'user', content: 'hi' }],
      stream: true,
    })
    assert.match(await a.text(), /message_stop/)
  } finally {
    p.close()
  }
})
test('tool result IDs survive protocol translation', () => {
  const d = chatRequest(
    {
      messages: [
        {
          role: 'assistant',
          content: [{ type: 'tool_use', id: 'a', name: 'lookup', input: { id: 123 } }],
        },
        { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'a', content: 'answer' }] },
      ],
    },
    true,
  )
  assert.equal(d.messages[0].tool_calls[0].id, d.messages[1].tool_call_id)
})
test('all switches route arbitrary IDs and restore prior settings', async () => {
  const claude = path.join(process.env.CLAUDE_CONFIG_DIR, 'settings.json')
  const codex = path.join(process.env.CODEX_HOME, 'config.toml')
  const normal = path.join(root, 'Claude', 'claude_desktop_config.json')
  const files = [
    [claude, '{"model":"old","env":{"FOO":"original"}}'],
    [codex, 'model = "old"\n[other]\nactive = true\n'],
    [normal, '{"deploymentMode":"1p","theme":"dark"}'],
  ]
  for (const [f, s] of files) {
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, s)
  }
  try {
    const a = await activate('chatgpt', c, root)
    const b = await activate('claude-code', c, root)
    const d = await activate('claude-desktop', c, root)
    assert.equal(JSON.parse(fs.readFileSync(normal)).deploymentMode, '3p')
    assert.ok(statuses()['claude-code'].on)
    for (const model of ['other-chat', 'another/vendor:v2', c.model]) {
      reroute({ ...c, model })
      for (const p of [a, b, d]) {
        assert.equal((await send(p, 'chat/completions', { messages: [] })).status, 200)
        assert.equal(seen.at(-1).model, model)
      }
      assert.equal(JSON.parse(fs.readFileSync(claude)).model, model)
      assert.ok(fs.readFileSync(codex, 'utf8').includes(JSON.stringify(model)))
    }
  } finally {
    shutdown()
  }
  assert.equal(fs.readFileSync(codex, 'utf8'), files[1][1])
  for (const [f, s] of [files[0], files[2]])
    assert.deepEqual(JSON.parse(fs.readFileSync(f)), JSON.parse(s))
  assert.equal(statuses().chatgpt.on, false)
})
test('restoration retains unrelated edits', async () => {
  const f = path.join(process.env.CLAUDE_CONFIG_DIR, 'settings.json')
  await activate('claude-code', c, root)
  const v = JSON.parse(fs.readFileSync(f))
  v.env.FOO = 'changed'
  fs.writeFileSync(f, JSON.stringify(v))
  deactivate('claude-code')
  assert.deepEqual(JSON.parse(fs.readFileSync(f)), { model: 'old', env: { FOO: 'changed' } })
})
test('browser cannot read the bearer key or post across origins', async () => {
  const ui = await start(false)
  try {
    const html = await (await fetch(ui.url)).text()
    assert.ok(!html.includes(c.key))
    const nonce = html.match(/script nonce="([^"]+)"/)[1]
    const request = (origin) =>
      fetch(ui.url + '/state', {
        method: 'POST',
        headers: { origin, 'x-openmodel': nonce },
        body: '{}',
      })
    assert.equal((await request('https://example.org')).status, 403)
    const reply = await request(ui.url)
    assert.equal(reply.status, 200)
    assert.ok(!(await reply.text()).includes(c.key))
  } finally {
    ui.close()
  }
})
test('ChatGPT can insert new root settings and remove comments during startup', async () => {
  const file = path.join(process.env.CODEX_HOME, 'config.toml')
  fs.writeFileSync(file, 'model = "usual"\n')
  await activate('chatgpt', c, root)
  const toml = fs
    .readFileSync(file, 'utf8')
    .replace('# OpenModel managed provider', 'notify = ["local"]\n')
    .replace('# End OpenModel', '[plugins.example]\nenabled = true')
  fs.writeFileSync(file, toml)
  deactivate('chatgpt')
  const after = fs.readFileSync(file, 'utf8')
  assert.match(after, /model = "usual"/)
  assert.match(after, /notify = /)
  assert.match(after, /plugins.example/)
  assert.doesNotMatch(after, /openmodel_desktop|Bearer/)
})

test('the built-in office certificate applies only to office HTTPS hosts', async () => {
  const { isOffice, officeCA } = await import('./office.mjs')
  const { X509Certificate } = await import('node:crypto')
  assert.equal(isOffice('https://ai.huntingtonip.internal/v1'), true)
  for (const url of [
    'http://ai.huntingtonip.internal/v1',
    'https://example.org/v1',
    'https://evilhuntingtonip.internal/v1',
    'https://huntingtonip.internal.example.org/v1',
  ])
    assert.equal(isOffice(url), false, url)
  assert.equal(
    new X509Certificate(officeCA).fingerprint256.replaceAll(':', ''),
    '36ED67BBACC01D0C6D929D3741C4411DD1D54FE9A48AAA54408E9C0CC11C24D4',
  )
})

test('an override left on by a closed OpenModel is restored', async () => {
  const { dir } = await import('./core.mjs')
  const { recoverStale } = await import('./switches.mjs')
  const file = path.join(dir, 'stale-settings.json')
  const saved = path.join(dir, 'switch-claude-code.json')
  const put = (owner) => {
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(file, 'changed')
    fs.writeFileSync(
      saved,
      JSON.stringify({ file, original: 'before', changed: 'changed', existed: true, owner }),
    )
  }
  put(99999999)
  recoverStale()
  assert.equal(fs.readFileSync(file, 'utf8'), 'before')
  assert.equal(fs.existsSync(saved), false)
  const { spawn } = await import('node:child_process')
  const other = spawn(process.execPath, ['-e', 'setTimeout(()=>{},60000)'])
  put(other.pid)
  recoverStale()
  assert.equal(fs.readFileSync(file, 'utf8'), 'changed')
  other.kill()
  fs.rmSync(saved)
})
