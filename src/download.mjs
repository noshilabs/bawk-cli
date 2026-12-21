// Imported only by the isolated pull process. No chat or terminal input.
import { createHash } from 'node:crypto'
import { Agent, get } from 'node:https'
import { setTimeout as delay } from 'node:timers/promises'
import { Failure, flock, qwen, title } from './store.mjs'
import { writeAt } from './install.mjs'
import { restore } from './fragments.mjs'
import { restore2b } from './restore-2b.mjs'
import { gateway, mirrorOrigin } from './origin.mjs'

const unavailable = () =>
  new Failure('Download interrupted or unavailable. Repeat the pull to resume.', 4, 'unavailable')
const invalid = () =>
  new Failure('The server returned unexpected data. Check the release source.', 5)
const agent = new Agent({ keepAlive: true, maxSockets: 4, maxFreeSockets: 4 })
const temporary = new Set([
  'EAI_AGAIN',
  'ENOTFOUND',
  'ECONNRESET',
  'ECONNABORTED',
  'ECONNREFUSED',
  'EPIPE',
  'ETIMEDOUT',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'ERR_STREAM_PREMATURE_CLOSE',
])
const transient = new Set([408, 425, 429, 500, 502, 503, 504])
const attempts = 5
const retry = (reason, after = 0, shared = false) =>
  Object.assign(unavailable(), { reason, after, shared })

// Honor both forms of Retry-After. Long cooldowns are reported to the user,
// never silently shortened. The four readers share throttling and outages.
export function retryAfter(value, now = Date.now()) {
  if (typeof value !== 'string') return 0
  if (/^\d+$/.test(value)) return Number(value) * 1000
  if (!/^[A-Za-z]{3,9},/.test(value)) return 0
  return Math.max(0, Date.parse(value) - now) || 0
}
function validate(res) {
  const code = res.statusCode
  if (code !== 200 && code !== 206) {
    res.destroy()
    if (code >= 300 && code < 400)
      throw new Failure('Redirects are disabled. Choose a direct HTTPS origin.', 4, 'redirect')
    if (code === 404 || code === 410) throw unavailable()
    if (transient.has(code)) {
      const after = retryAfter(res.headers['retry-after'])
      throw retry('HTTP ' + code, after, code === 429 || code === 503 || after > 0)
    }
    throw new Failure('Download refused (HTTP ' + code + '). Check the release source.', 4, 'http')
  }
  if (res.headers['content-encoding'] && res.headers['content-encoding'] !== 'identity') {
    res.destroy()
    throw invalid()
  }
  return res
}

function retries(signal, progress, { now = Date.now, random = Math.random, sleep = delay } = {}) {
  let cooldown = 0,
    halt
  return async (read) => {
    let until = 0
    for (let i = 1; i <= attempts; i++) {
      signal.throwIfAborted()
      while (!halt && Math.max(until, cooldown) > now()) {
        try {
          await sleep(Math.max(until, cooldown) - now(), undefined, { signal })
        } catch (e) {
          throw signal.reason ?? e
        }
      }
      signal.throwIfAborted()
      if (halt) throw halt
      try {
        return await read()
      } catch (error) {
        signal.throwIfAborted()
        const e =
          error.name === 'TimeoutError' || error.code === 'ETIMEDOUT'
            ? retry('Timeout')
            : temporary.has(error.code)
              ? retry('Connection lost')
              : error
        if (!(e instanceof Failure) || !e.reason) throw e
        if (e.after > 60000 || (i === attempts && e.shared)) {
          halt = new Failure(
            'The source is busy. Wait ' +
              (e.after && Number.isFinite(e.after)
                ? Math.ceil(e.after / 1000) + ' seconds'
                : 'a while') +
              ' and repeat the pull to resume.',
            4,
            'throttled',
          )
          throw halt
        }
        if (i === attempts || (e.kind === 'damaged' && i > 1)) throw e
        const ms = Math.max(e.after, Math.round(600 * 2 ** (i - 1) * (0.75 + random() * 0.5)))
        until = now() + ms
        if (e.shared) cooldown = Math.max(cooldown, until)
        progress('Retrying', undefined, {
          retry: { attempt: i, max: attempts - 1, reason: e.reason, ms },
        })
      }
    }
  }
}

export function request(url, offset, signal) {
  return new Promise((resolve, reject) => {
    const headers = { 'Accept-Encoding': 'identity' }
    if (offset) headers.Range = 'bytes=' + offset + '-'
    const req = get(url, { agent, signal, headers }, resolve)
    const connect = setTimeout(() => req.destroy(retry('Timeout')), 30000).unref()
    req.once('response', () => clearTimeout(connect))
    req.once('close', () => clearTimeout(connect))
    req.setTimeout(30000, () => req.destroy(retry('Timeout')))
    req.on('error', (e) => {
      if (signal?.aborted) return reject(signal.reason)
      if (e instanceof Failure || temporary.has(e.code)) return reject(e)
      reject(
        new Failure(
          'Could not establish a secure HTTPS connection. Check the source and system clock.',
          4,
          'connection',
        ),
      )
    })
  })
}
async function* body(res, expected, signal) {
  try {
    const length = res.headers['content-length']
    if (length !== undefined && length !== String(expected)) throw invalid()
    let size = 0
    for await (const chunk of res) {
      signal.throwIfAborted()
      if ((size += chunk.length) > expected) throw invalid()
      yield chunk
    }
    if (size !== expected) throw retry('Incomplete response')
  } catch (e) {
    if (signal.aborted) throw signal.reason
    if (e instanceof Failure || temporary.has(e.code)) throw e
    throw unavailable()
  } finally {
    res.destroy()
  }
}
export async function mirror(file, origin, progress, signal, fetcher = request, model = flock) {
  const { bytes, sha256 } = model.weights
  let pos = (await file.stat()).size
  if (pos === bytes) return // the installer still checks the entire file
  const res = validate(await fetcher(mirrorOrigin(origin) + '/v1/weights/' + sha256, pos, signal))
  if (res.statusCode === 200 && !res.headers['content-range']) {
    if (
      res.headers['content-length'] !== undefined &&
      res.headers['content-length'] !== String(bytes)
    ) {
      res.destroy()
      throw invalid()
    }
    pos = 0
    await file.truncate()
  } else if (
    res.statusCode !== 206 ||
    res.headers['content-range'] !== 'bytes ' + pos + '-' + (bytes - 1) + '/' + bytes
  ) {
    res.destroy()
    throw invalid()
  }
  for await (const chunk of body(res, bytes - pos, signal)) {
    await writeAt(file, chunk, pos)
    pos += chunk.length
    progress('Downloading ' + title(model), pos / bytes, { bytes: pos })
  }
}

export function gatewayReader(signal, fetcher = request, progress = () => {}, clock) {
  const run = retries(signal, progress, clock)
  return async (id, size, bird = false, sha256) => {
    if (!/^[0-9a-f]{64}i\d+$/.test(id) || !Number.isSafeInteger(size) || size < 1 || size > 396928)
      throw invalid()
    const url = gateway + (bird ? '/r/undelegated-content/' : '/content/') + id
    return run(async () => {
      const deadline = AbortSignal.any([signal, AbortSignal.timeout(45000)])
      const res = validate(await fetcher(url, 0, deadline))
      if (res.statusCode !== 200 || res.headers['content-range']) {
        res.destroy()
        throw invalid()
      }
      const parts = []
      for await (const chunk of body(res, size, deadline)) parts.push(chunk)
      const data = Buffer.concat(parts, size)
      if (sha256 && createHash('sha256').update(data).digest('hex') !== sha256) {
        throw Object.assign(new Failure('Fragment did not match the release.', 5, 'damaged'), {
          reason: 'Checksum mismatch',
          after: 0,
        })
      }
      return data
    })
  }
}

export async function transfer(
  origin,
  file,
  progress,
  signal,
  model = flock,
  fetcher = request,
  clock,
) {
  try {
    if (origin)
      await retries(
        signal,
        progress,
        clock,
      )(() => mirror(file, origin, progress, signal, fetcher, model))
    else
      await (model === qwen ? restore2b : restore)(
        file,
        gatewayReader(signal, fetcher, progress, clock),
        progress,
        signal,
      )
  } finally {
    agent.destroy()
  }
}
