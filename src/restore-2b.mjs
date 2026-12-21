// Noshi GGUF v1. Port of the standalone decoder in the 2B recovery kit.
// Only the numeric frame/part map in the pinned index is read. Its embedded
// recovery script is provenance data and is never loaded or executed.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { inflateSync } from 'node:zlib'
import { asset, qwen, Failure } from './store.mjs'
import { writeAt } from './install.mjs'
const { source, weights } = qwen
const sha = (b) => createHash('sha256').update(b).digest('hex')
const stripe = 128,
  width = 396928,
  n = source.dataPieces,
  groups = Math.ceil(n / stripe)
function assert(value) {
  if (!value) throw new Failure('The 2B archive did not match its pinned release.', 5)
}

export function parseIndex(index) {
  assert(index.length === source.bytes && sha(index) === source.sha256)
  const start = index.readUInt32LE() + 4
  const m = JSON.parse(index.toString('utf8', 4, start))
  assert(
    m.format === 'noshi-gguf-1' &&
      m.model.sha256 === weights.sha256 &&
      m.model.size === weights.bytes,
  )
  assert(
    m.width === width &&
      m.group === stripe &&
      m.repairs === 2 &&
      m.packed === source.packedBytes &&
      m.sha256 === source.packedSha256,
  )
  assert(n === Math.ceil(m.packed / width) && groups * 2 === source.repairPieces)
  assert(start + 64 * (n + groups * 2) === index.length)
  let rawTotal = 0,
    packedTotal = 0
  for (const [raw, encoded, h] of m.frames) {
    assert(
      Number.isInteger(raw) &&
        raw > 0 &&
        raw <= 8388608 &&
        Number.isInteger(encoded) &&
        encoded > 0 &&
        encoded < 9000000 &&
        /^[0-9a-f]{64}$/.test(h),
    )
    rawTotal += raw
    packedTotal += encoded
  }
  assert(rawTotal === weights.bytes && packedTotal === m.packed)
  const parts = Array.from({ length: n + groups * 2 }, (_, i) => {
    const j = start + 64 * i
    return {
      id: index.toString('hex', j, j + 32) + 'i0',
      hash: index.toString('hex', j + 32, j + 64),
      size: i === n - 1 ? m.packed - i * width : width,
    }
  })
  assert(new Set(parts.map((x) => x.id)).size === parts.length)
  return { parts, frames: m.frames, packedHash: m.sha256 }
}

// Four interleaved 12-bit rANS states. A 16-bit refill follows a state
// below 32768. Channel choice for Q4_K uses IEEE binary32 at every step.
const f = Math.fround
const scale = (h) =>
  (h & 32767) < 1024 ? h & 32767 : (1024 + (h & 1023)) * 2 ** (((h >>> 10) & 31) - 1)
function quantized(src, out, kind) {
  const q4 = kind === 12
  assert(q4 || kind === 14)
  assert(out.length % (q4 ? 144 : 210) === 0)
  const alphabet = q4
    ? [256, 256, 256, 256, 64, 64, ...Array(10).fill(16)]
    : [256, 256, 256, ...Array(8).fill(64)]
  let pos = 0,
    lane = 0
  const tables = alphabet.map((count) => {
    const lut = new Uint32Array(4096)
    let offset = 0
    for (let c = 0; c < count; c++) {
      const freq = src.readUInt16LE(pos)
      pos += 2
      assert(offset + freq <= 4096)
      for (let k = 0; k < freq; k++) lut[offset++] = ((freq - 1) << 20) | (k << 8) | c
    }
    assert(offset === 4096 || !offset)
    return offset ? lut : null
  })
  const x = new Uint32Array(4)
  for (let k = 0; k < 4; k++) {
    x[k] = src.readUInt32LE(pos)
    pos += 4
    assert(x[k] >= 32768 && x[k] < 2147483648)
  }
  function symbol(channel) {
    const i = lane++ & 3,
      s = x[i],
      t = tables[channel][s & 4095]
    let v = (s >>> 12) * ((t >>> 20) + 1) + ((t >>> 8) & 4095)
    if (v < 32768) {
      v = v * 65536 + src.readUInt16LE(pos)
      pos += 2
    }
    x[i] = v
    return t & 255
  }
  if (q4)
    for (let a = 0; a < out.length; a += 144) {
      for (let k = 0; k < 4; k++) out[a + k] = symbol(k)
      const ratio = f(scale(out.readUInt16LE(a + 2)) / scale(out.readUInt16LE(a)))
      for (let g = 0; g < 8; g++) {
        const s = symbol(4),
          m = symbol(5)
        if (g < 4) {
          out[a + 4 + g] = s
          out[a + 8 + g] = m
        } else {
          out[a + g] |= (s >>> 4) << 6
          out[a + 4 + g] |= (m >>> 4) << 6
          out[a + 8 + g] = (s & 15) | (m << 4)
        }
        const z = Math.floor(f(f(f(ratio * m) / s) + 0.5)) || 0
        const c = 3 + Math.max(3, Math.min(12, z)),
          b = a + 16 + 32 * (g >> 1)
        for (let j = 0; j < 32; j++) out[b + j] |= symbol(c) << ((g & 1) * 4)
      }
    }
  else
    for (let a = 0; a < out.length; a += 210) {
      out[a + 208] = symbol(0)
      out[a + 209] = symbol(1)
      for (let g = 0; g < 16; g++) {
        const s = (out[a + 192 + g] = symbol(2))
        const c = 3 + Math.min(7, Math.trunc(Math.min(s, 256 - s) / 12))
        const lo = a + 64 * (g >> 3) + 16 * (g & 3),
          hi = a + 128 + 32 * (g >> 3) + 16 * (g & 1)
        for (let j = 0; j < 16; j++) {
          const q = symbol(c)
          out[lo + j] |= (q & 15) << (g & 4)
          out[hi + j] |= (q >> 4) << (g & 6)
        }
      }
    }
  assert(x.every((v) => v === 32768) && pos === src.length)
}
function decode(bytes, [raw, encoded, h]) {
  assert(bytes.length === encoded)
  const b = Buffer.alloc(raw)
  let written = 0
  for (let i = 0; i < encoded; ) {
    const method = bytes[i],
      len = bytes.readUInt32LE(i + 1),
      size = bytes.readUInt32LE(i + 5)
    i += 9
    assert(size > 0 && len > 0 && len <= size && i + len <= encoded && written + size <= raw)
    const src = bytes.subarray(i, i + len),
      dst = b.subarray(written, written + size)
    if (method === 0) {
      assert(len === size)
      dst.set(src)
    } else if (method === 1) {
      const d = inflateSync(src, { maxOutputLength: size })
      assert(d.length === size)
      dst.set(d)
    } else quantized(src, dst, method)
    i += len
    written += size
  }
  assert(written === raw && sha(b) === h)
  return b
}

// Erasures only. Do not guess unverified bytes. P = XOR, Q = weighted XOR
// with powers of two in GF(256), polynomial 0x11d. Pad short inputs with zeros.
function mul(a, b) {
  let v = 0
  while (b) {
    if (b & 1) v ^= a
    a = (a << 1) ^ (a & 128 ? 285 : 0)
    b >>= 1
  }
  return v
}
const products = Array.from({ length: 256 }, (_, i) =>
  Buffer.from(Array.from({ length: 256 }, (_, j) => mul(i, j))),
)
const factors = [1]
while (factors.length < stripe) factors.push(mul(factors.at(-1), 2))
function divideBy(k) {
  assert(k)
  return products[products[k].indexOf(1)]
}

const unavailable = () =>
  new Failure(
    'Not enough verified fragments in this group. Check the source and repeat your command.',
    4,
    'unavailable',
  )
// With at most two erasures, recover using the two public parity records.
// Every repaired part must pass the same independent hash as a direct read.
export async function repair(blocks, group, parts, get) {
  const lost = blocks.flatMap((x, i) => (x ? [] : [i]))
  if (!lost.length) return 0
  if (lost.length > 2) throw unavailable()
  const p = await get(n + group * 2)
  const q = lost.length === 2 || !p ? await get(n + group * 2 + 1) : null
  if (Number(!!p) + Number(!!q) < lost.length) throw unavailable()
  for (let i = 0; i < blocks.length; i++) {
    const v = blocks[i],
      k = products[factors[i]]
    if (v)
      for (let j = 0; j < v.length; j++) {
        if (p) p[j] ^= v[j]
        if (q) q[j] ^= k[v[j]]
      }
  }
  const [i, k] = lost
  if (k === undefined) {
    if (!p) {
      const d = divideBy(factors[i])
      for (let j = 0; j < width; j++) q[j] = d[q[j]]
    }
    blocks[i] = p || q
  } else {
    const d = divideBy(factors[i] ^ factors[k]),
      t = products[factors[k]]
    for (let j = 0; j < width; j++) {
      q[j] = d[q[j] ^ t[p[j]]]
      p[j] ^= q[j]
    }
    blocks[i] = q
    blocks[k] = p
  }
  for (const j of lost) {
    const r = parts[group * stripe + j]
    blocks[j] = blocks[j].subarray(0, r.size)
    assert(sha(blocks[j]) === r.hash)
  }
  return lost.length
}

export async function restore2b(file, read, progress = () => {}, signal) {
  const { parts, frames, packedHash } = parseIndex(await readFile(asset(source.index)))
  const get = async (i) => {
    signal?.throwIfAborted()
    const r = parts[i]
    try {
      const b = await read(r.id, r.size, false, r.hash)
      if (b.length === r.size && sha(b) === r.hash) return b
      return null
    } catch (e) {
      if (e.kind === 'unavailable' || e.kind === 'damaged') return null
      throw e
    }
  }
  // The final file doubles as a checkpoint. Trust only whole, rehashed
  // decoded frames. At most one overlapping input fragment is re-read.
  let frame = 0,
    out = 0,
    packed = 0,
    repaired = 0
  const previous = (await file.stat()).size
  if (previous) {
    for (const [bytes, encoded, hash] of frames) {
      signal?.throwIfAborted()
      if (out + bytes > previous) break
      const buf = Buffer.allocUnsafe(bytes)
      if ((await file.read(buf, 0, bytes, out)).bytesRead !== bytes || sha(buf) !== hash) break
      frame++
      out += bytes
      packed += encoded
      progress('Checking saved frames', out / weights.bytes, { saved: frame })
    }
    await file.truncate(out)
  }
  if (out === weights.bytes) return // install() still verifies the entire GGUF
  const first = Math.floor(packed / width),
    hash = first === 0 ? createHash('sha256') : null
  // Assemble one encoded frame at a time, even when a part crosses a frame boundary.
  let encoded = Buffer.allocUnsafe(frames[frame][1]),
    used = 0
  const consume = async (chunks, base) => {
    let skip = base === first ? packed % width : 0
    for (const block of chunks) {
      hash?.update(block)
      let pos = skip
      skip = 0
      while (pos < block.length) {
        signal?.throwIfAborted()
        assert(frame < frames.length)
        const copied = block.copy(encoded, used, pos)
        used += copied
        pos += copied
        if (used < encoded.length) continue
        const row = frames[frame++]
        let buf
        try {
          buf = decode(encoded, row)
        } catch {
          throw new Failure('A decoded 2B frame failed verification.', 5)
        }
        if (!out) assert(buf.toString('ascii', 0, 4) === 'GGUF')
        await writeAt(file, buf, out)
        out += buf.length
        packed += row[1]
        used = 0
        if (frame < frames.length) encoded = Buffer.allocUnsafe(frames[frame][1])
      }
    }
  }
  let completed = first
  const report = (stage) =>
    progress(stage, completed / n, { completed, total: n, repaired, bytes: out })
  report(first ? 'Resuming Litecoin' : 'Reading Litecoin')
  for (let g = Math.floor(first / stripe); g < groups; g++) {
    const base = g * stripe,
      len = Math.min(stripe, n - base),
      offset = Math.max(0, first - base)
    const blocks = Array(len).fill(null)
    let consumed = offset,
      lost = 0
    for (let j = offset; j < len; j += 4) {
      signal?.throwIfAborted()
      const batch = await Promise.allSettled(
        Array.from({ length: Math.min(4, len - j) }, (_, k) => get(base + j + k)),
      )
      for (const [k, r] of batch.entries()) {
        if (r.status === 'rejected') throw r.reason
        if (r.value) {
          blocks[j + k] = r.value
          completed++
        } else if (++lost > 2) throw unavailable()
      }
      if (!lost) {
        await consume(blocks.slice(j, j + batch.length), base + j)
        consumed = j + batch.length
      }
      report('Reading Litecoin')
    }
    if (lost) {
      report('Repairing fragments')
      // Only a group that needs repair has to re-read its skipped members.
      for (let j = 0; j < offset; j++) blocks[j] = await get(base + j)
      repaired += await repair(blocks, g, parts, get)
      completed += lost
      await consume(blocks.slice(consumed), base + consumed)
      report('Repaired fragments')
    }
  }
  assert(frame === frames.length && out === weights.bytes && packed === source.packedBytes && !used)
  if (hash) assert(hash.digest('hex') === packedHash)
}
