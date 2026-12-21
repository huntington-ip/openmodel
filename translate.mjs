import { randomUUID } from 'node:crypto'
const text = (x) =>
  typeof x === 'string'
    ? x
    : Array.isArray(x)
      ? x.map((i) => i.text || '').join('\n')
      : JSON.stringify(x ?? '')
export function chatRequest(b, anthropic) {
  const messages = []
  if (b.instructions || b.system)
    messages.push({ role: 'system', content: text(b.instructions || b.system) })
  const items = anthropic
    ? b.messages
    : typeof b.input === 'string'
      ? [{ role: 'user', content: b.input }]
      : b.input
  for (const i of items) {
    if (i.type === 'function_call')
      messages.push({
        role: 'assistant',
        content: null,
        tool_calls: [
          { id: i.call_id, type: 'function', function: { name: i.name, arguments: i.arguments } },
        ],
      })
    else if (i.type === 'function_call_output')
      messages.push({ role: 'tool', tool_call_id: i.call_id, content: text(i.output) })
    else if (i.role) {
      const blocks = Array.isArray(i.content) ? i.content : []
      if (blocks.some((x) => ['image', 'input_image', 'input_file', 'document'].includes(x.type)))
        throw Error('Chat-only conversion supports text and tools only.')
      for (const x of blocks.filter((x) => x.type === 'tool_result'))
        messages.push({ role: 'tool', tool_call_id: x.tool_use_id, content: text(x.content) })
      const calls = blocks
        .filter((x) => x.type === 'tool_use')
        .map((x) => ({
          type: 'function',
          id: x.id,
          function: { name: x.name, arguments: JSON.stringify(x.input) },
        }))
      const content = text(i.content).trim()
      if (content || calls.length)
        messages.push({
          role: i.role === 'developer' ? 'system' : i.role,
          content: content || null,
          ...(calls.length ? { tool_calls: calls } : {}),
        })
    }
  }
  const tools = (b.tools || [])
    .filter((x) => x.name && (!x.type || ['function', 'custom'].includes(x.type)))
    .map((x) => ({
      type: 'function',
      function: {
        name: x.name,
        description: x.description,
        parameters: x.parameters ||
          x.input_schema || {
            type: 'object',
            properties: { input: { type: 'string' } },
            required: ['input'],
          },
      },
    }))
  return {
    model: b.model,
    messages,
    stream: false,
    ...(tools.length ? { tools } : {}),
    max_tokens: b.max_output_tokens || b.max_tokens,
    temperature: b.temperature,
  }
}
export async function adapt(c, route, b, res, signal, upstream) {
  const send = (x, status = 200) => {
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(x))
  }
  if (route === 'messages/count_tokens')
    return send({ input_tokens: Math.ceil(JSON.stringify(b).length / 3) })
  const anthropic = route === 'messages'
  const r = await upstream(c, 'chat/completions', chatRequest(b, anthropic), signal)
  if (!r.ok)
    return send({ error: { message: 'Chat Completions returned HTTP ' + r.status } }, r.status)
  const { choices, usage = {} } = await r.json()
  const { message, finish_reason } = choices[0]
  const id = randomUUID().replaceAll('-', '')
  const calls = message.tool_calls || []
  const input_tokens = usage.prompt_tokens || 0,
    output_tokens = usage.completion_tokens || 0
  const usageOut = { input_tokens, output_tokens }
  const event = (type, data) =>
    res.write('event: ' + type + '\ndata: ' + JSON.stringify({ type, ...data }) + '\n\n')
  if (b.stream)
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
  if (anthropic) {
    const content = message.content ? [{ type: 'text', text: message.content }] : []
    for (const call of calls)
      content.push({
        type: 'tool_use',
        id: call.id,
        name: call.function.name,
        input: JSON.parse(call.function.arguments || '{}'),
      })
    const stop_reason = calls.length
      ? 'tool_use'
      : finish_reason === 'length'
        ? 'max_tokens'
        : 'end_turn'
    const result = {
      type: 'message',
      id: 'msg_' + id,
      role: 'assistant',
      model: c.model,
      content,
      stop_reason,
      stop_sequence: null,
      usage: usageOut,
    }
    if (!b.stream) return send(result)
    event('message_start', {
      message: {
        ...result,
        content: [],
        stop_reason: null,
        usage: { input_tokens, output_tokens: 0 },
      },
    })
    content.forEach((v, index) => {
      const tool = v.type === 'tool_use'
      event('content_block_start', {
        index,
        content_block: tool ? { ...v, input: {} } : { type: 'text', text: '' },
      })
      event('content_block_delta', {
        index,
        delta: tool
          ? { type: 'input_json_delta', partial_json: JSON.stringify(v.input) }
          : { type: 'text_delta', text: v.text },
      })
      event('content_block_stop', { index })
    })
    event('message_delta', { delta: { stop_reason, stop_sequence: null }, usage: usageOut })
    event('message_stop', {})
  } else {
    const output = []
    if (message.content)
      output.push({
        type: 'message',
        role: 'assistant',
        id: 'msg_' + id,
        status: 'completed',
        content: [{ type: 'output_text', text: message.content, annotations: [] }],
      })
    for (const call of calls) {
      const custom = b.tools?.some((t) => t.name === call.function.name && t.type === 'custom')
      output.push({
        type: custom ? 'custom_tool_call' : 'function_call',
        id: 'fc_' + randomUUID(),
        call_id: call.id,
        status: 'completed',
        name: call.function.name,
        ...(custom
          ? { input: JSON.parse(call.function.arguments).input }
          : { arguments: call.function.arguments }),
      })
    }
    const response = {
      object: 'response',
      id: 'resp_' + id,
      model: c.model,
      created_at: Math.floor(Date.now() / 1000),
      status: 'completed',
      output,
      usage: { ...usageOut, total_tokens: input_tokens + output_tokens },
    }
    if (!b.stream) return send(response)
    let seq = 0
    const emit = (t, d) => event('response.' + t, { sequence_number: seq++, ...d })
    emit('created', { response: { ...response, output: [], status: 'in_progress' } })
    output.forEach((item, output_index) => {
      const at = { output_index, item_id: item.id, content_index: 0 }
      emit('output_item.added', {
        output_index,
        item: {
          ...item,
          status: 'in_progress',
          ...(item.type === 'message' ? { content: [] } : {}),
        },
      })
      if (item.type === 'message') {
        emit('content_part.added', { ...at, part: { ...item.content[0], text: '' } })
        emit('output_text.delta', { ...at, delta: message.content })
        emit('output_text.done', { ...at, text: message.content })
        emit('content_part.done', { ...at, part: item.content[0] })
      }
      emit('output_item.done', { output_index, item })
    })
    emit('completed', { response })
  }
  res.end()
}
