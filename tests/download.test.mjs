import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { mkdtemp, open, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gatewayReader, mirror } from '../src/download.mjs'
import { mirrorOrigin, gateway } from '../src/origin.mjs'
import { restore, localReader } from '../src/fragments.mjs'
import { Failure, flock, measure, asset, stat } from '../src/store.mjs'

const { bytes, sha256 } = flock.weights
const signal = new AbortController().signal
const mirrorURL = 'https://mirror.example'
const dir = asset('../BAWK-Lab/release-flock/gallery-mainnet/readback')
const saved = !!stat(dir)?.isDirectory()
function response(code, headers, buf) {
  const r = Readable.from([buf])
  r.statusCode = code
  r.headers = headers
  return r
}
async function output(t, size = 0) {
  const temp = await mkdtemp(join(tmpdir(), 'bawk-test-'))
  const file = await open(join(temp, 'file.part'), 'wx+')
  if (size) await file.truncate(size)
  t.after(async () => {
    await file.close()
    await rm(temp, { recursive: true, force: true })
  })
  return file
}
test('download origins are anonymous HTTPS origins and reads are limited to fixed release IDs', async () => {
  for (const url of [
    'http://a.test',
    'https://a.test?a=b',
    'https://a.test/path',
    'https://a@b.test',
    'https://a.test#frag',
    'ftp://a.test',
    'data:,x',
    'https://a.test/../',
  ])
    assert.throws(() => mirrorOrigin(url), { code: 2 })
  assert.equal(mirrorOrigin('https://a.test:444/'), 'https://a.test:444')
  const id = flock.source.inscription,
    urls = []
  const reader = gatewayReader(signal, async (url, offset) => {
    urls.push(url)
    assert.equal(offset, 0)
    return response(200, {}, Buffer.alloc(30))
  })
  await reader(id, 30)
  await reader(id, 30, true)
  await assert.rejects(reader('bogus', 30), { code: 5 })
  await assert.rejects(reader(id, 400000), { code: 5 })
  assert.deepEqual(urls, [gateway + '/content/' + id, gateway + '/r/undelegated-content/' + id])
})
test('mirror 206 resumes at the exact offset and caps the response', async (t) => {
  const file = await output(t, bytes - 4)
  const headers = { 'content-range': 'bytes ' + (bytes - 4) + '-' + (bytes - 1) + '/' + bytes }
  const send = async (url, offset) => {
    assert.equal(url, mirrorURL + '/v1/weights/' + sha256)
    assert.equal(offset, bytes - 4)
    return response(206, headers, Buffer.from('tail'))
  }
  await mirror(file, mirrorURL, () => {}, signal, send)
  const data = Buffer.alloc(4)
  await file.read(data, 0, 4, bytes - 4)
  assert.equal(data.toString(), 'tail')
  assert.equal((await file.stat()).size, bytes)
  await mirror(
    file,
    mirrorURL,
    () => {},
    signal,
    () => assert.fail('complete prefix must be verified locally'),
  )
  await file.truncate(bytes - 4)
  await assert.rejects(
    mirror(
      file,
      mirrorURL,
      () => {},
      signal,
      () => response(206, headers, Buffer.alloc(5)),
    ),
    { code: 5 },
  )
  assert.equal((await file.stat()).size, bytes - 4)
})
test('mirror refuses incorrect ranges, response sizes and redirects before appending', async (t) => {
  const file = await output(t, 42)
  for (const [code, h] of [
    [206, {}],
    [206, { 'content-range': 'bytes 0-4/5' }],
    [200, { 'content-length': '9' }],
    [301, {}],
  ]) {
    await assert.rejects(
      mirror(
        file,
        mirrorURL,
        () => {},
        signal,
        () => response(code, h, Buffer.from([7])),
      ),
      { code: code === 301 ? 4 : 5 },
    )
    assert.equal((await file.stat()).size, 42)
  }
})
test('a 200 response restarts at byte zero and a broken response keeps its new prefix', async (t) => {
  const file = await output(t, 42)
  await assert.rejects(
    mirror(
      file,
      mirrorURL,
      () => {},
      signal,
      () => response(200, {}, Buffer.from('fresh')),
    ),
    { code: 4 },
  )
  const b = Buffer.alloc(5)
  await file.read(b, 0, 5, 0)
  assert.equal(b.toString(), 'fresh')
  assert.equal((await file.stat()).size, 5)
})
test('a forged manifest cannot provide a replacement catalog or cause more reads', async (t) => {
  let count = 0
  const file = await output(t)
  await assert.rejects(
    restore(
      file,
      async () => {
        count++
        return Buffer.from('{}')
      },
      () => {},
      signal,
    ),
    { code: 5 },
  )
  assert.equal(count, 1)
})
test(
  'onchain recovery verifies the release with one missing bird in all 32 groups',
  { skip: !saved },
  async (t) => {
    const read = localReader(dir),
      file = await output(t)
    const index = JSON.parse(await readFile(join(dir, flock.source.inscription)))
    const unavailable = new Set(index.ids.filter((_, i) => i % 32 === 31 || i === 999))
    assert.equal(unavailable.size, 32)
    let parity = 0
    const progress = []
    await restore(
      file,
      async (id, size) => {
        if (unavailable.has(id)) throw new Failure('missing', 4, 'unavailable')
        if (index.repairs.includes(id)) parity++
        return read(id, size)
      },
      (_, f) => progress.push(f),
      signal,
    )
    assert.equal(parity, 32)
    assert.equal(progress.at(-1), 1)
    assert.equal((await measure(file, flock.weights)).sha256, sha256)
    await file.truncate(bytes - 740000)
    let requests = 0
    await restore(
      file,
      async (id, size, bird) => {
        if (bird) requests++
        return read(id, size)
      },
      () => {},
      signal,
    )
    assert.equal(requests, 2)
    assert.equal((await measure(file, flock.weights)).sha256, sha256)
  },
)
test(
  'a corrupt fragment fails verification and two absent fragments in a group stop recovery',
  { skip: !saved },
  async (t) => {
    const read = localReader(dir),
      file = await output(t)
    const index = JSON.parse(await readFile(join(dir, flock.source.inscription)))
    await assert.rejects(
      restore(
        file,
        async (id, size) => {
          const buf = await read(id, size)
          if (id === index.ids[0]) buf[39] ^= 1
          return buf
        },
        () => {},
        signal,
      ),
      { code: 5 },
    )
    await file.truncate(0)
    await assert.rejects(
      restore(
        file,
        async (id, size) => {
          if (index.ids.slice(0, 2).includes(id)) throw new Failure('missing', 4, 'unavailable')
          return read(id, size)
        },
        () => {},
        signal,
      ),
      { code: 4 },
    )
  },
)
