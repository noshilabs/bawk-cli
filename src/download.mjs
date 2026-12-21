// The two transports are only imported by the separate pull process.
import { Agent, get } from 'node:https'
import { setTimeout as delay } from 'node:timers/promises'
import { Failure, flock } from './store.mjs'
import { writeAt } from './install.mjs'
import { restore } from './fragments.mjs'

import { gateway, mirrorOrigin } from './origin.mjs'
const unavailable = () =>
  new Failure('Download interrupted or unavailable. Repeat the pull to resume.', 4, 'unavailable')
const invalid = () => new Failure('The server returned unexpected data. Check the release source.', 5)
const agent = new Agent({ keepAlive: true, maxSockets: 4, maxFreeSockets: 4 })
export function request(url, offset, signal) {
  return new Promise((resolve, reject) => {
    const headers = { 'Accept-Encoding': 'identity' }
    if (offset) headers.Range = 'bytes=' + offset + '-'
    const req = get(url, { agent, signal, headers }, (res) => {
      if (res.statusCode !== 200 && res.statusCode !== 206) {
        res.destroy()
        reject(
          res.statusCode >= 300 && res.statusCode < 400
            ? new Failure('Redirects are disabled. Choose a direct HTTPS origin.', 4, 'redirect')
            : unavailable(),
        )
      } else if (res.headers['content-encoding'] && res.headers['content-encoding'] !== 'identity') {
        res.destroy()
        reject(invalid())
      } else resolve(res)
    })
    req.setTimeout(30000, () => req.destroy())
    req.on('error', () => reject(signal?.reason ?? unavailable()))
  })
}
async function* body(res, expected, signal) {
  try {
    const length = res.headers['content-length']
    if (length !== undefined && length !== String(expected)) throw invalid()
    let size = 0
    for await (const chunk of res) {
      signal?.throwIfAborted()
      if ((size += chunk.length) > expected) throw invalid()
      yield chunk
    }
    if (size !== expected) throw unavailable()
  } catch (e) {
    throw signal?.reason ?? (e instanceof Failure ? e : unavailable())
  } finally {
    res.destroy()
  }
}
export async function mirror(file, origin, progress, signal, fetcher = request) {
  const { bytes, sha256 } = flock.weights
  let pos = (await file.stat()).size
  if (pos === bytes) return // the installer still checks the entire file
  const res = await fetcher(mirrorOrigin(origin) + '/v1/weights/' + sha256, pos, signal)
  if (res.statusCode === 200 && !res.headers['content-range']) {
    if (res.headers['content-length'] !== undefined && res.headers['content-length'] !== String(bytes)) {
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
    progress('Downloading Flock', pos / bytes)
  }
}
export function gatewayReader(signal, fetcher = request) {
  return async (id, size, bird = false) => {
    if (!/^[0-9a-f]{64}i\d+$/.test(id) || size > 396777) throw invalid()
    const url = gateway + (bird ? '/r/undelegated-content/' : '/content/') + id
    for (let n = 0; ; n++) {
      try {
        const res = await fetcher(url, 0, AbortSignal.any([signal, AbortSignal.timeout(45000)]))
        if (res.statusCode !== 200 || res.headers['content-range']) {
          res.destroy()
          throw invalid()
        }
        const parts = []
        for await (const chunk of body(res, size, signal)) parts.push(chunk)
        return Buffer.concat(parts, size)
      } catch (e) {
        signal.throwIfAborted()
        if (e.name === 'TimeoutError') e = unavailable()
        if (n >= 2 || e.kind !== 'unavailable') throw e
        await delay(450 * (n + 1), undefined, { signal })
      }
    }
  }
}
export async function transfer(origin, file, progress, signal) {
  try {
    if (origin) await mirror(file, origin, progress, signal)
    else await restore(file, gatewayReader(signal), progress, signal)
  } finally {
    agent.destroy()
  }
}
