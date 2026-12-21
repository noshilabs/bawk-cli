import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { decode } from '../vendor/flight/runtime.mjs'
import { asset, checked, flight, qwen, Failure, title, stat } from './store.mjs'

// Keep incomplete VT control strings hidden across token boundaries.
export function textFilter() {
  let state = ''
  return (chunk) => {
    let text = ''
    for (const c of chunk) {
      if (state === 'string' || state === 'end') {
        if (c === '\x07' || c === '\x9c' || (state === 'end' && c === '\\')) state = ''
        else state = c === '\x1b' ? 'end' : 'string'
      } else if (c === '\x1b') state = 'esc'
      else if (state === 'esc') state = c === '[' ? 'csi' : ']PX^_'.includes(c) ? 'string' : ''
      else if (c === '\x9b') state = 'csi'
      else if (/[\x90\x98\x9d-\x9f]/.test(c)) state = 'string'
      else if (state === 'csi') {
        if (c >= '@' && c <= '~') state = ''
      } else if (!/[\x00-\x09\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/.test(c)) text += c
    }
    return text
  }
}
export const clean = (text) => textFilter()(text)
const broken = () => new Failure('Local inference stopped. Select the model again.', 6)
function question(input) {
  if (Buffer.byteLength(input) > 8192) throw new Failure('Input limit is 8 KiB.', 2)
  const q = clean(input.replace(/\r\n?/g, '\n').replaceAll('\t', ' ')).trim()
  if (!q) throw new Failure('Enter a question.', 2)
  return q
}

const words = (text) =>
  text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .match(/[a-z]+(?:'[a-z]+)?|[0-9]+/g)?.length ?? 0
function flightEngine(bytes, inspect) {
  const net = decode(bytes)
  return {
    close() {},
    async ask(q, history, update = () => {}) {
      q = question(q)
      const n = words(q)
      if (!n || n > 31)
        throw new Failure('Flight takes 1–31 short English words. Try 2B for longer questions.', 2)
      const last = history.at(-1)?.q || ''
      const previous = words(last) + n + 1 <= 31 ? last : ''
      const start = performance.now()
      const out = net.reply(q, { temperature: 0, previous, inspect })
      const text = clean(out.text)
      update(text, { tokens: out.tokens, ms: performance.now() - start })
      return {
        text,
        tokens: out.tokens,
        trace: out.trace,
        reason: out.stopped ? 'stop' : 'length',
        dropped: history.length - (previous ? 1 : 0),
        ms: performance.now() - start,
      }
    },
  }
}
export function template(history, q, model) {
  const fmt = (role, text) =>
    '<|im_start|>' + role + '\n' + text.replace(/<(?=\||\/?think>)/gi, '＜') + '<|im_end|>\n'
  return (
    (model === qwen
      ? fmt(
          'system',
          'You are Qwen3.5 2B Heretic running locally in BAWK CLI. You have no internet, clock or sensors. Be concise. Follow the requested format. Leave out unsupported details.',
        )
      : '') +
    history.map(({ q, text }) => fmt('user', q) + fmt('assistant', text)).join('') +
    fmt('user', q) +
    '<|im_start|>assistant\n<think>\n\n</think>\n\n'
  )
}
function candidate(line) {
  const [id, p, hex] = line.split(':')
  const prob = Number(p)
  if (!Number.isSafeInteger(Number(id)) || !(prob >= 0 && prob <= 1) || hex == null) throw broken()
  const token = clean(Buffer.from(hex, 'hex').toString('utf8'))
  return { id: Number(id), prob, token }
}
async function startGGUF(model, file, signal, inspect) {
  const native = asset(
    'native/bin/' +
      process.platform +
      '-' +
      process.arch +
      '/flock' +
      (process.platform === 'win32' ? '.exe' : ''),
  )
  const portable = process.env.BAWK_ENGINE === 'wasm' || !stat(native)?.isFile()
  if (portable && !WebAssembly.Suspending)
    throw new Failure(
      'The portable GGUF engine needs Node.js 24 with WebAssembly JSPI.',
      3,
      'runtime',
    )
  if (portable && !stat(asset('vendor/flock/worker.cjs'))?.isFile())
    throw new Failure('Install the BAWK package for this platform.', 3, 'runtime')
  const args = portable ? [asset('src/portable.mjs')] : []
  if (inspect) args.push('--tokens')
  const proc = spawn(portable ? process.execPath : native, args, {
    stdio: ['pipe', 'pipe', 'ignore', file.fd],
    env: { LC_ALL: 'C' },
    windowsHide: true,
  })
  const close = () => {
    if (proc.exitCode === null && !proc.killed) proc.kill()
  }
  const lines = createInterface({ input: proc.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]()
  proc.on('error', () => proc.stdout.destroy())
  proc.stdout.on('error', close)
  proc.stdin.on('error', close)
  async function read() {
    const next = await lines.next()
    if (next.done) throw broken()
    return next.value
  }
  const timer = setTimeout(close, model === qwen ? 120000 : 30000)
  signal?.addEventListener('abort', close, { once: true })
  try {
    signal?.throwIfAborted()
    if ((await read()) !== 'ready') throw broken()
  } catch {
    close()
    signal?.throwIfAborted()
    throw new Failure(
      title(model) + ' requires the matching local llama.cpp runtime.',
      3,
      'runtime',
    )
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', close)
  }
  return {
    close,
    portable,
    async ask(q, history, update = () => {}, abort) {
      q = question(q)
      const pairs = history.slice(-8),
        start = performance.now()
      abort?.throwIfAborted()
      abort?.addEventListener('abort', close, { once: true })
      try {
        for (;;) {
          if (proc.killed || proc.exitCode !== null) throw broken()
          const prompt = template(pairs, q, model)
          proc.stdin.write(
            portable ? JSON.stringify(prompt) + '\n' : Buffer.byteLength(prompt) + '\n' + prompt,
          )
          const decoder = new TextDecoder()
          let raw = '',
            firstTokenMs,
            tokens = 0
          const filter = textFilter(),
            samples = [],
            trace = []
          let mark = start
          for (;;) {
            const line = await read()
            if (line === 'long') {
              if (!pairs.length)
                throw new Failure(
                  title(model) + ' needs a shorter question to fit its 1,024-token context.',
                  2,
                )
              pairs.shift()
              break
            }
            if (line.startsWith('!')) {
              const choices = line.slice(1).split(' ').map(candidate)
              trace.push({ ...choices[0], choices })
              continue
            }
            if (/^\+(?:[0-9a-f]{2})*$/.test(line)) {
              const now = performance.now()
              firstTokenMs ??= now - start
              samples.push(now - mark)
              mark = now
              tokens++
              raw += filter(decoder.decode(Buffer.from(line.slice(1), 'hex'), { stream: true }))
              update(raw, {
                tokens: portable ? trace.length : tokens,
                ms: now - start,
                samples: portable ? undefined : samples,
              })
              continue
            }
            const match = line.match(/^done (\d+) (\d+) (stop|length)$/)
            if (!match || (!portable && +match[1] !== tokens) || +match[1] > 128) throw broken()
            const text = (raw + filter(decoder.decode())).trim()
            if (!text) throw new Failure('The model produced an empty reply. Try rephrasing.')
            return {
              text,
              tokens: +match[1],
              firstTokenMs,
              samples: tokens === +match[1] ? samples : undefined,
              trace: inspect ? trace : undefined,
              engine: portable ? 'wasm' : 'native',
              inputTokens: +match[2],
              reason: match[3],
              dropped: history.length - pairs.length,
              ms: performance.now() - start,
            }
          }
        }
      } finally {
        abort?.removeEventListener('abort', close)
      }
    },
  }
}
export async function load(model, progress = () => {}, signal, inspect = false) {
  const { file } = await checked(model, progress, signal)
  try {
    signal?.throwIfAborted()
    progress('Loading ' + title(model), 1)
    if (model === flight) return flightEngine(await file.readFile(), inspect)
    return await startGGUF(model, file, signal, inspect)
  } finally {
    await file.close()
  }
}
