import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { Readable } from 'node:stream'
import { gatewayReader, retryAfter } from '../src/download.mjs'
import { flock, qwen, Failure } from '../src/store.mjs'
import { progressPrinter } from '../src/progress.mjs'

const id = flock.source.inscription
const signal = new AbortController().signal
const reply = (statusCode = 200, data = 'ok', headers = {}) =>
  Object.assign(Readable.from([Buffer.from(data)]), { statusCode, headers })
const sha = (s) => createHash('sha256').update(s).digest('hex')
function scenario(steps, abort = signal) {
  let t = 0,
    calls = 0
  const retries = [],
    waits = []
  const run = gatewayReader(
    abort,
    async () => {
      const f = steps[calls++]
      if (f instanceof Error) throw f
      return f()
    },
    (stage, r, extra) => retries.push(extra.retry),
    {
      now: () => t,
      random: () => 0.5,
      sleep: async (ms) => {
        waits.push(ms)
        t += ms
      },
    },
  )
  return { read: () => run(id, 2, false, sha('ok')), retries, waits, calls: () => calls }
}
test('retries DNS, drops, truncated bodies and a gateway failure with bounded exponential delays', async () => {
  const e = (code) => Object.assign(new Error(), { code })
  const s = scenario([
    e('EAI_AGAIN'),
    e('ECONNRESET'),
    () => reply(200, 'o'),
    () => reply(502),
    () => reply(),
  ])
  assert.equal((await s.read()).toString(), 'ok')
  assert.deepEqual(s.waits, [600, 1200, 2400, 4800])
  assert.deepEqual(
    s.retries.map((r) => r.attempt),
    [1, 2, 3, 4],
  )
  const bad = scenario(Array(5).fill(() => reply(504)))
  await assert.rejects(bad.read(), { kind: 'unavailable' })
  assert.equal(bad.calls(), 5)
  const slow = scenario([
    e('ETIMEDOUT'),
    new DOMException('Timed out', 'TimeoutError'),
    () => reply(),
  ])
  assert.equal((await slow.read()).toString(), 'ok')
  assert.deepEqual(slow.waits, [600, 1200])
  assert(slow.retries.every((event) => event.reason === 'Timeout'))
})
test('rate limits respect date and seconds, and excessive waits stop without hammering the host', async () => {
  const base = Date.UTC(2026, 5, 1)
  assert.equal(retryAfter(new Date(base + 6000).toUTCString(), base), 6000)
  for (const val of [null, 'junk', '-2', '0', '1.5']) assert.equal(retryAfter(val, base), 0)
  const s = scenario([
    () => reply(429, '', { 'retry-after': '5' }),
    () => reply(503, '', { 'retry-after': '2' }),
    () => reply(),
  ])
  await s.read()
  assert.deepEqual(s.waits, [5000, 2000])
  const busy = scenario([() => reply(429, '', { 'retry-after': '120' })])
  await assert.rejects(busy.read(), { kind: 'throttled' })
  await assert.rejects(busy.read(), { kind: 'throttled' })
  assert.equal(busy.calls(), 1)
})
test('concurrent readers share a single rate-limit cooldown', async () => {
  let now = 0,
    release,
    notify,
    calls = 0
  const ready = new Promise((r) => (notify = r)),
    gate = new Promise((r) => (release = r))
  const read = gatewayReader(
    signal,
    async () => (++calls === 1 ? reply(429, '', { 'retry-after': '2' }) : reply()),
    () => notify(),
    { now: () => now, random: () => 0, sleep: () => gate },
  )
  const a = read(id, 2)
  await ready
  const b = read(id, 2)
  await Promise.resolve()
  assert.equal(calls, 1)
  now = 2000
  release()
  await Promise.all([a, b])
  assert.equal(calls, 3)
})
test('one checksum retry, no acceptance of bad bytes, no redirects or retry on permanent failures', async () => {
  const good = scenario([() => reply(200, 'xx'), () => reply()])
  assert.equal((await good.read()).toString(), 'ok')
  const bad = scenario([() => reply(200, 'xx'), () => reply(200, 'xx')])
  await assert.rejects(bad.read(), { kind: 'damaged' })
  assert.equal(bad.calls(), 2)
  for (const [code, kind] of [
    [302, 'redirect'],
    [401, 'http'],
    [403, 'http'],
    [404, 'unavailable'],
    [410, 'unavailable'],
  ]) {
    const s = scenario([() => reply(code)])
    await assert.rejects(s.read(), { kind })
    assert.equal(s.calls(), 1)
  }
  const size = scenario([() => reply(200, 'too large')])
  await assert.rejects(size.read(), { code: 5 })
  assert.equal(size.calls(), 1)
})
test('interrupt wakes retry backoff immediately without an additional fetch', async () => {
  const a = new AbortController()
  let calls = 0
  const read = gatewayReader(
    a.signal,
    async () => {
      calls++
      return reply(429, '', { 'retry-after': '35' })
    },
    () => queueMicrotask(() => a.abort(new Failure('Cancelled.', 130))),
  )
  await assert.rejects(read(id, 2), { code: 130 })
  assert.equal(calls, 1)
})
test('loader shows honest fragment / repair counts, countdown, width limits and a quiet machine mode', () => {
  let t = 0
  for (const [tty, width, env, json] of [
    [true, 61, { BAWK_MOTION: '0' }, false],
    [true, 41, {}, false],
    [true, 24, {}, false],
    [true, 68, { NO_COLOR: '1' }, false],
    [false, 80, {}, false],
    [true, 80, {}, true],
  ]) {
    const writes = []
    const stream = { isTTY: tty, columns: width, rows: 20, write: (x) => writes.push(x) }
    const p = progressPrinter(json, qwen, { stream, env, now: () => t, resume: true })
    p('Reading Litecoin', 0.5, { completed: 1500, total: 3000, repaired: 2 })
    p('Retrying', undefined, { retry: { reason: 'HTTP 429', attempt: 1, max: 4, ms: 2000 } })
    t += 2500
    p('Reading Litecoin', 0.75, { completed: 2250, total: 3000, repaired: 2 })
    p.stop()
    const plain = writes.join('').replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '')
    if (!tty || json) {
      assert.equal(plain, '')
      continue
    }
    if (env.NO_COLOR) assert(!writes.join('').includes('\x1b'))
    assert.match(plain, /50%/)
    if (width >= 41) {
      assert.match(plain, /Retry 1\/4 · HTTP 429 · 2s/)
      if (!env.NO_COLOR) assert.match(plain, /1,500 \/ 3,000 fragments · 2 repaired/)
    }
    assert(plain.split(/[\r\n]/).every((line) => line.length < width))
  }
})
