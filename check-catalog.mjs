// Offline check for the three entries in the shipped catalog.
// Run from this workspace with Node 24 and Python 3.10+. No network or writes.
import { parseIndex } from './src/restore-2b.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { createReadStream, readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { unpack } from '../research/dogecoin-llm/bawk/packing.mjs'
import { decode } from '../research/dogecoin-llm/bawk/flight/engine/runtime.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const catalog = JSON.parse(readFileSync(join(root, 'bawk-cli/catalog.json')))
assert.equal(catalog.schema, 2)
assert.equal(catalog.execution, 'local-only')
assert.equal(catalog.default, 'flight')
assert.equal(catalog.models.length, 3)
const entries = new Map(catalog.models.map((m) => [m.alias, m]))
const two = entries.get('2b')
assert.equal(two.chain, 'litecoin-mainnet')
assert.equal(two.delivery, 'explicit-pull-or-import')
assert.equal(catalog.preferredIfInstalled, '2b')
const map = parseIndex(readFileSync(join(root, 'bawk-cli', two.source.index)))
assert.equal(map.parts.length, 3048)
assert.equal(map.frames.length, 152)
assert.equal(map.packedHash, 'aa91a2c4ea3bfa76820440f3ce8f574858a7b2f339ded25f176b35cb2ea9fba1')
console.log('Qwen3.5 2B · pinned index · 3,000 fragments + 48 repairs · 152 frames')
const flock = entries.get('flock')
const flight = entries.get('flight')
assert.equal(flight.delivery, 'bundled')
assert.equal(flock.delivery, 'explicit-pull-or-import')
assert.equal(flock.chain, 'litecoin-mainnet')
assert.equal(flight.chain, 'dogecoin-mainnet')
assert.notEqual(flock.id, flight.id)

function checkBytes(bytes, pin) {
  assert.equal(bytes.length, pin.bytes)
  assert.equal(createHash('sha256').update(bytes).digest('hex'), pin.sha256)
}

const lab = join(root, 'BAWK-Lab')
const release = join(lab, 'release-flock/gallery-mainnet')
const readback = join(release, 'readback')
const summary = JSON.parse(readFileSync(join(release, 'staging/summary.json')))
assert.equal(summary.phase, 'complete')
assert.equal(summary.indexID, flock.source.inscription)
const manifestPath = join(readback, summary.indexID)
const manifest = readFileSync(manifestPath)
checkBytes(manifest, flock.source)
const index = JSON.parse(manifest)
assert.equal(index.ids.length, flock.source.dataPieces)
assert.equal(index.repairs.length, flock.source.repairPieces)
assert.equal(statSync(join(readback, index.pin)).size, flock.source.pinBytes)
assert.equal(index.size, flock.weights.bytes)
assert.equal(index.sha256, flock.weights.sha256)
for (const runtime of index.runtime.slice(0, 2)) {
  const data = readFileSync(
    join(
      root,
      'bawk-cli/vendor/flock',
      runtime.filename + (runtime.filename.endsWith('.wasm') ? '.gz' : ''),
    ),
  )
  checkBytes(runtime.filename.endsWith('.wasm') ? gunzipSync(data) : data, {
    bytes: runtime.size,
    sha256: runtime.sha256,
  })
}
console.log('Flock · packaged JS and WebAssembly match the runtime pins in the Litecoin manifest')
const sourceIds = [summary.indexID, index.pin, ...index.ids]
const sourceBytes = sourceIds.reduce((n, id) => n + statSync(join(readback, id)).size, 0)
console.log(
  'Flock · healthy direct read without repairs or browser runtime',
  sourceIds.length,
  'bodies,',
  sourceBytes,
  'bytes',
)
const report = execFileSync(
  'python3',
  ['-I', join(lab, 'tools/flock-recover.py'), manifestPath, readback],
  { encoding: 'utf8' },
)
assert(report.split('\n').includes('model.gguf ' + flock.weights.sha256))
const gguf = join(lab, 'weights/bawk.gguf')
assert.equal(statSync(gguf).size, flock.weights.bytes)
const digest = createHash('sha256')
for await (const chunk of createReadStream(gguf)) digest.update(chunk)
assert.equal(digest.digest('hex'), flock.weights.sha256)
console.log('Flock · reconstructed and local GGUF match', flock.weights.sha256)

const archive = join(root, 'research/dogecoin-llm/bawk/publish/BAWK-Flight-Dogecoin')
const record = JSON.parse(readFileSync(join(archive, 'manifest.json')))
assert.equal(record.inscriptionId, flight.source.inscription)
const html = readFileSync(join(archive, 'index.html'))
checkBytes(html, flight.source)
execFileSync(process.execPath, [join(archive, 'verify.mjs')], { stdio: 'inherit' })
const payload = html
  .toString('utf8')
  .match(/<script id="weights" type="application\/octet-stream" data-pack="13">([^<]+)<\/script>/)
assert(payload)
const bytes = unpack(payload[1], flight.weights.bytes)
checkBytes(bytes, flight.weights)
assert.deepEqual(
  Buffer.from(bytes),
  readFileSync(join(root, 'bawk-cli/vendor/flight/BAWK-420690.bin')),
)
assert.deepEqual(
  readFileSync(join(root, 'bawk-cli/vendor/flight/runtime.mjs')),
  readFileSync(join(root, 'research/dogecoin-llm/bawk/flight/engine/runtime.mjs')),
)
assert(html.includes(decode.toString()))
const model = decode(bytes)
assert.equal(model.info.p, flight.profile.promptSlots)
assert.equal(model.info.r, flight.profile.maxReplyTokens)
const reply = model.reply('How many parameters do you have?', { temperature: 0 })
assert.equal(reply.text, '420,690 parameters. one brain cell.')
assert.equal(reply.tokens, 9)
assert(reply.stopped)
console.log('Flight · recovered model and runtime match', flight.weights.sha256)
