import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'
import { Failure, flock, qwen, openRegular, stat } from './store.mjs'
import { install, writeAt } from './install.mjs'

const weight = flock.weights,
  source = flock.source
const width = Math.ceil(weight.bytes / source.dataPieces)
const groupSize = 32
const hash = (data) => createHash('sha256').update(data).digest('hex')
const partSize = (i) => Math.min(width, weight.bytes - i * width)
const check = (condition) => {
  if (!condition) throw new Failure('Flock fragment verification failed. Check the source.', 5)
}
const digest = (data, pin) => {
  check(hash(data) === pin)
  return data
}
function unpack(body, i, expected, parity = false) {
  check(body.length >= 72 && body.toString('latin1', 0, 4) === (parity ? 'PAR1' : 'HAT2'))
  check(body.toString('hex', 4, 36) === weight.sha256 && body.readUInt32BE(36) === i)
  check(body.toString('hex', 40, 72) === expected)
  const payload = body.subarray(72)
  if (parity) {
    check(payload.length === width)
    return digest(payload, expected)
  }
  let info
  try {
    info = inflateSync(payload, { maxOutputLength: width, info: true })
  } catch {
    throw new Failure('Invalid compressed model fragment.', 5)
  }
  check(info.engine.bytesWritten === payload.length && info.buffer.length === partSize(i))
  return digest(info.buffer, expected)
}
async function readSlot(file, i) {
  const buf = Buffer.allocUnsafe(partSize(i))
  const { bytesRead } = await file.read(buf, 0, buf.length, i * width)
  return bytesRead === buf.length ? buf : null
}

// The manifest is inert data. Only its pinned ID lists are used, never its code or URLs.
export async function restore(file, read, progress, signal) {
  const index = JSON.parse(digest(await read(source.inscription, source.bytes), source.sha256))
  check(index.sha256 === weight.sha256 && index.size === weight.bytes)
  check(index.ids.length === source.dataPieces && index.repairs.length === source.repairPieces)
  const pins = JSON.parse(digest(await read(index.pin, source.pinBytes), index.digest))
  check(pins.model === weight.sha256 && pins.pieces.length === source.dataPieces)
  const previous = (await file.stat()).size
  let completed = 0,
    repaired = 0
  const report = (stage) =>
    progress(stage, completed / source.dataPieces, {
      completed,
      total: source.dataPieces,
      repaired,
    })
  async function recover(i) {
    signal?.throwIfAborted()
    if (previous >= i * width + partSize(i)) {
      const prior = await readSlot(file, i)
      if (prior && hash(prior) === pins.pieces[i]) return true
    }
    let packed
    try {
      packed = await read(index.ids[i], pins.sizes[i], true)
    } catch (e) {
      if (e.kind === 'unavailable') return false
      throw e
    }
    check(packed.length === pins.sizes[i])
    await writeAt(file, unpack(packed, i, pins.pieces[i]), i * width)
    return true
  }
  for (let group = 0; group < source.repairPieces; group++) {
    const start = group * groupSize,
      end = Math.min(start + groupSize, source.dataPieces)
    const absent = []
    for (let i = start; i < end; i += 4) {
      // Close a batch before propagating an error so no write can outlive its file.
      const batch = Array.from({ length: Math.min(4, end - i) }, (_, j) => recover(i + j))
      const results = await Promise.allSettled(batch)
      for (const [j, r] of results.entries()) {
        if (r.status === 'rejected') throw r.reason
        if (!r.value) absent.push(i + j)
        else completed++
      }
      if (absent.length > 1)
        throw new Failure(
          'Two fragments in one group are unavailable. Retry to resume.',
          4,
          'unavailable',
        )
      report('Reading Litecoin')
    }
    if (!absent.length) continue
    report('Repairing fragment')
    const [missing] = absent
    const parity = unpack(
      await read(index.repairs[group], width + 72),
      group,
      pins.repair[group],
      true,
    )
    for (let i = start; i < end; i++) {
      if (i === missing) continue
      const block = await readSlot(file, i)
      check(block)
      for (let j = 0; j < block.length; j++) parity[j] ^= block[j]
    }
    const recovered = digest(parity.subarray(0, partSize(missing)), pins.pieces[missing])
    await writeAt(file, recovered, missing * width)
    completed++
    repaired++
    report('Repaired fragment')
  }
}

export function localReader(dir) {
  return async (id, bytes, bird, hash) => {
    check(/^[0-9a-f]{64}i\d+$/.test(id))
    let path = join(dir, id)
    if (hash && /^[a-f0-9]{64}$/.test(hash) && !stat(path)) path = join(dir, hash)
    if (!stat(path)) throw new Failure('A required release file is missing.', 4, 'unavailable')
    const input = await openRegular(path)
    try {
      if ((await input.stat()).size !== bytes) {
        if (hash) throw new Failure('Damaged 2B fragment.', 5, 'damaged')
        check(false)
      }
      const buf = Buffer.allocUnsafe(bytes)
      check((await input.read(buf, 0, bytes, 0)).bytesRead === bytes)
      return buf
    } finally {
      await input.close()
    }
  }
}
export async function importReadback(dir, opts) {
  const decode = opts.model === qwen ? (await import('./restore-2b.mjs')).restore2b : restore
  return install((out, progress, signal) => decode(out, localReader(dir), progress, signal), {
    ...opts,
    resume: false,
  })
}
