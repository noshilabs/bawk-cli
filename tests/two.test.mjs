import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFile, open, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseIndex, restore2b } from '../src/restore-2b.mjs'
import { localReader } from '../src/fragments.mjs'
import { asset, measure, qwen, Failure } from '../src/store.mjs'
const index = await readFile(asset(qwen.source.index))
const { parts, frames } = parseIndex(index)
const fragmentDir = process.env.BAWK_TEST_2B_PARTS
const signal = new AbortController().signal
async function temp(t) {
  const dir = await mkdtemp(join(tmpdir(), 'bawk-2b-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}
test('2B reads only the pinned index and validates its model and frame layout', () => {
  assert.equal(parts.length, 3048)
  assert.equal(frames.length, 152)
  assert.equal(parts[0].id, '3b84fd69c482771962cebb7d6b52cb05f3c4279997db1ed566d49ea88df22c62i0')
  assert.equal(parts[0].size, 396928)
  const wrong = Buffer.from(index)
  wrong[20] ^= 16
  assert.throws(() => parseIndex(wrong), { code: 5 })
  assert.throws(() => parseIndex(index.subarray(0, -1)), { code: 5 })
})
test('three corrupt or missing pieces fail closed after the first batch', async (t) => {
  const dir = await temp(t),
    f = await open(join(dir, 'broken.part'), 'wx+')
  let count = 0
  try {
    await assert.rejects(
      restore2b(
        f,
        async (id, size) => {
          if (++count % 2) throw new Failure('Missing', 4, 'unavailable')
          return Buffer.alloc(size)
        },
        undefined,
        signal,
      ),
      { kind: 'unavailable' },
    )
    assert.equal(count, 4)
    assert.equal((await f.stat()).size, 0)
  } finally {
    await f.close()
  }
})
test('2B commands are independent from Flock and fail closed on invalid overrides', async (t) => {
  const dir = await temp(t)
  const env = { HOME: dir, BAWK_HOME: join(dir, 'models'), BAWK_2B_FILE: join(dir, 'weights.gguf') }
  const run = (...args) =>
    spawnSync(
      process.execPath,
      ['--import', asset('tests/guard.mjs'), asset('src/main.mjs'), ...args, '--json'],
      { env, input: 'not echoed', encoding: 'utf8' },
    )
  assert.equal(run('pull', '2b').status, 3)
  const info = JSON.parse(run('info', '2b').stdout)
  assert.equal(info.id, qwen.id)
  assert.equal(info.verified, false)
  assert.equal(info.source.dataPieces, 3000)
  await writeFile(env.BAWK_2B_FILE, 'GGUF')
  for (const args of [
    ['ask'],
    ['verify', '2b'],
    ['pull', '2b'],
    ['import', '2b', env.BAWK_2B_FILE],
  ]) {
    const result = run(...args)
    assert.equal(result.status, 5)
    assert.equal(result.stdout, '')
    assert.equal(JSON.parse(result.stderr).error.expected.bytes, qwen.weights.bytes)
  }
  assert.equal(JSON.parse(run('remove', '2b', '--yes').stdout).model, qwen.id)
  assert.equal(await readFile(env.BAWK_2B_FILE, 'utf8'), 'GGUF')
})
test(
  'real 2B archive repairs 48 erasures, resumes after a damaged checkpoint and verifies every byte',
  { skip: !fragmentDir, timeout: 300000 },
  async (t) => {
    const dir = await temp(t)
    const f = await open(join(dir, 'recovery.part'), 'wx+', 0o600)
    const original = localReader(fragmentDir)
    const lost = new Set(),
      corrupt = new Set()
    for (let start = 0; start < 3000; start += 128) {
      const last = Math.min(3000, start + 128) - 1
      lost.add(parts[last].id)
      corrupt.add(parts[last - 3].id)
    }
    let requests = 0,
      parity = 0,
      repaired = 0
    const read = async (id, ...args) => {
      requests++
      if (lost.has(id)) throw new Failure('unavailable', 4, 'unavailable')
      const b = await original(id, ...args)
      if (corrupt.has(id)) b[3] ^= 1
      if (parts.slice(3000).some((p) => p.id === id)) parity++
      return b
    }
    try {
      await assert.rejects(
        restore2b(
          f,
          read,
          (label, r, row) => {
            repaired = row.repaired ?? repaired
            if (row.completed >= 340) throw new Failure('pause', 130)
          },
          signal,
        ),
        { code: 130 },
      )
      assert.equal(repaired, 4)
      const offset = (await f.stat()).size
      assert(offset > 120e6)
      const bad = Buffer.alloc(1)
      await f.read(bad, 0, 1, offset - 17)
      bad[0] ^= 127
      await f.write(bad, 0, 1, offset - 17)
      let rechecked = 0,
        more = 0
      const previous = requests
      await restore2b(
        f,
        read,
        (label, r, row) => {
          more = row.repaired ?? more
          rechecked = row.saved ?? rechecked
        },
        signal,
      )
      assert(rechecked > 5)
      assert(requests - previous < 2900)
      assert.equal(repaired + more, 48)
      assert.equal(parity, 48)
      assert.equal((await measure(f, qwen.weights)).sha256, qwen.weights.sha256)
      await restore2b(
        f,
        async () => assert.fail('complete file should make zero requests'),
        undefined,
        signal,
      )
    } finally {
      await f.close()
    }
  },
)
test(
  'real 2B inference under the network guard, preferred by default',
  { skip: !process.env.BAWK_TEST_2B_FILE, timeout: 300000 },
  async (t) => {
    const dir = await temp(t)
    const file = process.env.BAWK_TEST_2B_FILE
    for (const engine of ['auto', 'wasm']) {
      const env = {
        HOME: dir,
        BAWK_HOME: join(dir, 'models'),
        BAWK_2B_FILE: file,
        BAWK_ENGINE: engine,
      }
      const r = spawnSync(
        process.execPath,
        ['--import', asset('tests/guard.mjs'), asset('src/main.mjs'), 'ask', '--json'],
        {
          env,
          encoding: 'utf8',
          input: 'In one sentence, what is offline inference?',
          timeout: 140000,
        },
      )
      assert.equal(r.status, 0, r.stderr)
      const result = JSON.parse(r.stdout)
      assert.equal(result.model, qwen.id)
      assert.equal(result.execution, 'local')
      assert.match(result.text, /internet|network|offline/i)
      assert(result.completion_tokens > 4)
      assert.equal(result.weights_sha256, qwen.weights.sha256)
      assert.equal(r.stderr, '')
    }
  },
)
