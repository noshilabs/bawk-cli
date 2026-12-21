import { constants } from 'node:fs'
import { mkdir, mkdtemp, open, readdir, rename, rmdir, unlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import {
  Failure,
  dataDir,
  flock,
  title,
  managed,
  measure,
  noFollow,
  openRegular,
  regular,
  safeDir,
  stat,
  mismatch,
} from './store.mjs'

// Only the installer writes here. A chat holds a descriptor to the verified inode.
async function locked(action, model) {
  if (!safeDir()) await mkdir(dataDir(), { recursive: true, mode: 0o700 })
  if (!safeDir()) throw new Failure('Model storage unavailable.', 4)
  const path = managed(model) + '.lock'
  const busy = () =>
    new Failure(
      title(model) + ' storage is locked. Wait for the other installer to finish.',
      4,
      'busy',
    )
  // Renaming a directory cannot replace a live owner's non-empty directory.
  // A PID plus nonce also makes concurrent post-crash cleanup safe.
  const scratch = await mkdtemp(path + '-')
  const marker = process.pid + '-' + scratch.slice(-6)
  let held = false
  try {
    await writeFile(join(scratch, marker), '', { flag: 'wx', mode: 0o600 })
    const current = stat(path)
    if (current) {
      if (!current.isDirectory()) throw busy()
      const entries = await readdir(path).catch(() => {
        throw busy()
      })
      if (entries.length) {
        const match = /^([1-9]\d{0,9})-[a-zA-Z0-9]{6}$/.exec(entries[0])
        if (!match || entries.length !== 1) throw busy()
        try {
          process.kill(Number(match[1]), 0)
          throw busy()
        } catch (e) {
          if (e.code !== 'ESRCH') throw busy()
        }
        await unlink(join(path, match[0])).catch(() => {
          throw busy()
        })
      }
      await rmdir(path).catch(() => {})
    }
    await rename(scratch, path).catch((e) => {
      if (['ENOTEMPTY', 'EEXIST', 'EPERM', 'EACCES'].includes(e.code)) throw busy()
      throw e
    })
    held = true
    return await action()
  } finally {
    const dir = held ? path : scratch
    await unlink(join(dir, marker)).catch((e) => {
      if (e.code !== 'ENOENT') throw e
    })
    await rmdir(dir).catch((e) => {
      if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(e.code)) throw e
    })
  }
}
export async function writeAt(file, buf, offset) {
  for (let pos = 0; pos < buf.length; ) {
    const { bytesWritten } = await file.write(buf, pos, buf.length - pos, offset + pos)
    if (!bytesWritten) throw new Failure('Could not write model data.', 4)
    pos += bytesWritten
  }
}
async function existing(model, signal, progress) {
  if (!stat(managed(model))) return false
  const file = await openRegular(managed(model), true)
  try {
    await measure(file, model.weights, progress, signal)
    return true
  } catch (e) {
    if (e.kind === 'integrity') return false
    throw e
  } finally {
    await file.close()
  }
}
export async function install(
  fill,
  { model = flock, progress = () => {}, signal, resume = true } = {},
) {
  return locked(async () => {
    if (resume && (await existing(model, signal, progress))) return 'already installed'
    const pending = managed(model) + (resume ? '.part' : '.import')
    if (stat(managed(model))) regular(stat(managed(model)), true)
    const file = stat(pending)
      ? await openRegular(pending, true, constants.O_RDWR)
      : await open(
          pending,
          constants.O_RDWR | constants.O_CREAT | constants.O_EXCL | noFollow,
          0o600,
        )
    let discard = !resume
    try {
      if (!resume || (await file.stat()).size > model.weights.bytes) await file.truncate()
      signal?.throwIfAborted()
      await fill(file, progress, signal)
      await measure(file, model.weights, progress, signal)
      await file.sync()
      signal?.throwIfAborted()
      const found = stat(pending),
        opened = await file.stat()
      if (!found || found.ino !== opened.ino || found.dev !== opened.dev || opened.nlink !== 1)
        throw new Failure('Staging file changed during installation.', 5)
    } catch (e) {
      if (e.kind === 'integrity' && e.details?.observed) discard = true
      await file.close()
      if (discard) await unlink(pending)
      throw e
    }
    await file.close()
    await rename(pending, managed(model))
    return 'installed'
  }, model)
}

export async function importFile(path, opts = {}) {
  const model = opts.model ?? flock
  rejectRemote(path)
  const source = resolve(path)
  if (
    [
      managed(model),
      managed(model) + '.import',
      managed(model) + '.part',
      managed(model) + '.lock',
    ].includes(source)
  )
    throw new Failure('Select the original GGUF outside managed storage.', 2)
  const file = await openRegular(source)
  try {
    const { size, ino, dev } = await file.stat()
    if (safeDir())
      for (const ext of ['', '.import', '.part']) {
        const other = stat(managed(model) + ext)
        if (other && other.ino === ino && other.dev === dev)
          throw new Failure('Use an original copy outside managed storage.', 2)
      }
    if (size !== model.weights.bytes) throw mismatch(model.weights, size)
    return await install(
      async (out, progress, signal) => {
        const buf = Buffer.allocUnsafe(2 * 1024 * 1024)
        let offset = 0
        while (offset < size) {
          signal?.throwIfAborted()
          const { bytesRead: n } = await file.read(
            buf,
            0,
            Math.min(buf.length, size - offset),
            offset,
          )
          if (!n) throw mismatch(model.weights, offset)
          await writeAt(out, buf.subarray(0, n), offset)
          offset += n
          progress('Importing ' + title(model), offset / size)
        }
      },
      { ...opts, resume: false },
    )
  } finally {
    await file.close()
  }
}
export function rejectRemote(path) {
  if (!path || /^(?:[a-z][a-z0-9+.-]*:\/\/|[\\/]{2})/i.test(path))
    throw new Failure('Choose a local file or readback directory.', 2)
}
export async function remove(model = flock) {
  if (!safeDir()) return 'nothing to remove'
  return locked(async () => {
    const files = ['', '.part', '.import'].map((ext) => managed(model) + ext).filter((p) => stat(p))
    for (const path of files) regular(stat(path), true)
    for (const path of files) await unlink(path)
    return files.length ? 'managed files removed' : 'nothing to remove'
  }, model)
}
