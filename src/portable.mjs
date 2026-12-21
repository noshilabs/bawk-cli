// The portable package runs this in its own process. wllama sees a worker,
// a read-only file slice API, and just one in-memory resource. No browser or CDN.
import { Worker } from 'node:worker_threads'
import { readFileSync, readSync, fstatSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'

const vendor = (name) => new URL('../vendor/flock/' + name, import.meta.url)
const offline = () => {
  throw new Error('Offline runtime')
}
const digest = 'b012436a101ede8c877f2d26644c3181429d4fb8da4fd90c356110d86bfd74a6'
globalThis.self = globalThis
globalThis.location = { href: 'file:///' }
globalThis.fetch = async (url) => {
  if (url !== 'bawk:runtime') return offline()
  const data = gunzipSync(readFileSync(vendor('llama.wasm.gz')), { maxOutputLength: 10838652 })
  if (createHash('sha256').update(data).digest('hex') !== digest) throw new Error('Runtime mismatch')
  return new Response(data, { headers: { 'content-type': 'application/wasm' } })
}
// Discard wllama's generated blob URL. Only our fixed, packaged worker may run.
globalThis.Worker = class extends Worker {
  constructor(blob) {
    super(vendor('worker.cjs'), { env: {} })
    URL.revokeObjectURL(blob)
    this.on('error', () => process.exit(6))
    this.on('message', (data) => this.onmessage({ data }))
  }
}
const file = {
  size: fstatSync(3).size,
  slice(start, end) {
    const n = Math.min(end, this.size) - start
    if (n < 0 || start < 0) throw new RangeError()
    return {
      arrayBuffer() {
        const data = new Uint8Array(n)
        if (readSync(3, data, 0, n, start) !== n) throw new Error('Short read')
        return data.buffer
      },
    }
  },
}
const { Wllama } = await import('../vendor/flock/wllama.mjs')
const engine = new Wllama(
  { default: 'bawk:runtime' },
  {
    cacheManager: {},
    suppressNativeLog: true,
    logger: { log() {}, debug() {}, warn() {}, error() {} },
  },
)
const inspect = process.argv.includes('--tokens')
function record(t) {
  const candidates = [t, ...t.top_logprobs.filter((c) => c.id !== t.id)].slice(0, 4)
  console.log('!' + candidates.map(choice).join(' '))
}
function choice(t) {
  const data = Buffer.from(t.bytes ?? t.token).toString('hex')
  return t.id + ':' + Math.exp(t.logprob) + ':' + data
}
async function reply(prompt) {
  const ids = await engine.tokenize(prompt, { addSpecial: true, parseSpecial: true })
  if (ids.length > 896) {
    console.log('long')
    return
  }
  let count,
    reason = 'stop',
    text = '',
    endTokens = 0
  const end = new Set([engine.getEOS(), engine.getEOT()])
  await engine.createCompletion({
    prompt,
    max_tokens: 128,
    temperature: 0,
    seed: 42,
    cache_prompt: false,
    logprobs: inspect ? 4 : 1,
    n_probs: inspect ? 4 : 1,
    stop: ['<|im_end|>', '<|im_start|>', '<think>', '</think>'],
    stream: true,
    stream_options: { include_usage: true },
    onData(chunk) {
      const choice = chunk.choices?.[0]
      const delta = choice?.text ?? choice?.delta?.content
      for (const token of choice?.logprobs?.content ?? []) {
        if (end.has(token.id)) endTokens++
        else if (inspect) record(token)
      }
      if (delta) {
        text += delta
        console.log('+' + Buffer.from(delta).toString('hex'))
      }
      if (choice?.finish_reason === 'length') reason = 'length'
      count = chunk.usage?.completion_tokens ?? count
    },
  })
  count =
    count === undefined
      ? (await engine.tokenize(text, { parseSpecial: false })).length
      : count - endTokens
  console.log('done ' + count + ' ' + ids.length + ' ' + reason)
}
try {
  await engine.loadModel([file], {
    n_ctx: 1024,
    n_threads: 1,
    n_parallel: 1,
    n_gpu_layers: 0,
    rpc_workers: 0,
  })
  console.log('ready')
  for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity }))
    await reply(JSON.parse(line))
} finally {
  await engine.exit()
}
