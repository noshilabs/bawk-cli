import { constants, lstatSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import catalog from '../catalog.json' with { type: 'json' }

export const asset = (name) => fileURLToPath(new URL('../' + name, import.meta.url))
const errors = {
  2: 'invalid_input',
  3: 'model_missing',
  4: 'storage',
  5: 'integrity',
  6: 'inference',
  130: 'interrupted',
}
export class Failure extends Error {
  constructor(message, code = 6, kind = errors[code], details) {
    super(message)
    this.code = code
    this.kind = kind
    this.details = details
  }
}
export const releases = ['2b', 'flight', 'flock'].map((alias) =>
  catalog.models.find((m) => m.alias === alias),
)
export const [qwen, flight, flock] = releases
export const override = (m) => (m === qwen ? 'BAWK_2B_FILE' : 'BAWK_FLOCK_FILE')
// Prefer an installed 2B release. A damaged or explicitly configured file fails closed.
export function preferred() {
  const m = lookup(catalog.preferredIfInstalled)
  return location(m).storage === 'missing' ? flight : m
}
export function lookup(name = catalog.default) {
  const found = releases.find((m) => m.alias === name || m.id === name)
  if (!found) throw new Failure('Choose 2b, flight or flock.', 2)
  return found
}
export const title = (m) =>
  m.alias === '2b' ? 'Qwen 2B' : m.alias === 'flight' ? 'Flight' : 'Flock'
export const chain = (m) => (m.alias === 'flight' ? 'Dogecoin' : 'Litecoin')
export const description = (m) =>
  m.alias === '2b'
    ? 'Qwen3.5 2B Heretic · Q4_K_M'
    : m.alias === 'flight'
      ? '420,690 parameters'
      : 'Qwen3 0.6B Heretic · Q4_K_M'
export const size = (m) =>
  m.alias === '2b' ? '1.27 GB' : m.alias === 'flight' ? '299 KB' : '397 MB'

export function dataDir() {
  const { BAWK_HOME, LOCALAPPDATA, XDG_DATA_HOME } = process.env
  if (BAWK_HOME) {
    if (!isAbsolute(BAWK_HOME)) throw new Failure('Use an absolute directory for BAWK_HOME.', 2)
    return resolve(BAWK_HOME)
  }
  if (process.platform === 'darwin')
    return join(homedir(), 'Library', 'Application Support', 'BAWK')
  if (process.platform === 'win32')
    return join(LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'BAWK')
  return join(
    XDG_DATA_HOME && isAbsolute(XDG_DATA_HOME) ? XDG_DATA_HOME : join(homedir(), '.local', 'share'),
    'bawk',
  )
}
export const managed = (m = flock) => join(dataDir(), m.weights.sha256 + '.gguf')
export function stat(path) {
  try {
    return lstatSync(path, { throwIfNoEntry: false })
  } catch {
    throw new Failure('Cannot inspect local storage. Check permissions.', 4)
  }
}
export function safeDir() {
  const d = stat(dataDir())
  if (!d) return false
  if (!d.isDirectory() || (process.getuid && (d.uid !== process.getuid() || d.mode & 0o022))) {
    throw new Failure('Use an owned, private directory for BAWK_HOME. Symlinks are unsupported.', 4)
  }
  return true
}
export function location(model) {
  if (model === flight) return { path: asset('vendor/flight/BAWK-420690.bin'), storage: 'bundled' }
  const external = process.env[override(model)]
  if (external) return { path: resolve(external), storage: 'external' }
  if (safeDir() && stat(managed(model))) return { path: managed(model), storage: 'managed' }
  const file = asset('models/' + model.alias + '.gguf')
  if (stat(file)) return { path: file, storage: 'portable' }
  return { path: managed(model), storage: 'missing' }
}
// The picker only probes metadata. Load and verify always read the complete file.
export function status(model) {
  try {
    const { path, storage } = location(model)
    const s = stat(path)
    if (!s) return 'Missing'
    if (!s.isFile() || s.size !== model.weights.bytes || (storage === 'managed' && s.nlink !== 1))
      return 'Invalid'
    return storage === 'bundled' ? 'Bundled' : storage === 'external' ? 'Linked' : 'Installed'
  } catch {
    return 'Invalid'
  }
}
export const noFollow = (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0)
export function regular(s, privateFile = false) {
  if (
    !s.isFile() ||
    (privateFile && (s.nlink !== 1 || (process.getuid && s.uid !== process.getuid())))
  ) {
    throw new Failure('Expected a regular file. Links and special files are unsupported.', 5)
  }
}
export async function openRegular(path, privateFile = false, flags = constants.O_RDONLY) {
  const before = stat(path)
  if (!before) throw new Failure('Local file is missing.', 3)
  regular(before, privateFile)
  const file = await open(path, flags | noFollow).catch(() => {
    throw new Failure('Cannot open local file.', 4)
  })
  try {
    const after = await file.stat()
    regular(after, privateFile)
    if (after.ino !== before.ino || after.dev !== before.dev)
      throw new Failure('File changed while opening.', 5)
    return file
  } catch (err) {
    await file.close()
    throw err
  }
}
export function mismatch(expected, bytes, sha256) {
  return new Failure(
    'The model file does not match the release. Check the local copy.',
    5,
    'integrity',
    {
      expected: { bytes: expected.bytes, sha256: expected.sha256 },
      observed: { bytes, sha256: sha256 ?? null },
    },
  )
}
export async function measure(file, expected, progress = () => {}, signal) {
  const { size } = await file.stat()
  if (size !== expected.bytes) throw mismatch(expected, size)
  const hash = createHash('sha256')
  const buf = Buffer.allocUnsafe(Math.min(size, 2 * 1024 * 1024))
  let pos = 0
  while (pos < size) {
    signal?.throwIfAborted()
    const { bytesRead: n } = await file.read(buf, 0, Math.min(size - pos, buf.length), pos)
    if (!n) throw mismatch(expected, pos)
    hash.update(buf.subarray(0, n))
    pos += n
    progress('Verifying weights', pos / size)
  }
  const sha256 = hash.digest('hex')
  const end = (await file.stat()).size
  if (end !== size || sha256 !== expected.sha256) throw mismatch(expected, end, sha256)
  return { bytes: size, sha256 }
}
export async function checked(model, progress, signal) {
  const { path, storage } = location(model)
  if (!stat(path)) {
    if (model === flight) throw new Failure('Flight is missing. Restore the BAWK package.', 3)
    if (storage === 'external') throw new Failure(override(model) + ' points to a missing file.', 3)
    throw new Failure(
      title(model) +
        ' is missing. Run bawk pull ' +
        model.alias +
        ' or bawk import ' +
        model.alias +
        ' PATH.',
      3,
    )
  }
  const file = await openRegular(path, storage === 'managed')
  try {
    const observed = await measure(file, model.weights, progress, signal)
    return { file, observed, storage }
  } catch (e) {
    await file.close()
    throw e
  }
}
export async function verify(model, signal, progress) {
  const { file, observed, storage } = await checked(model, progress, signal)
  await file.close()
  return { observed, storage }
}
