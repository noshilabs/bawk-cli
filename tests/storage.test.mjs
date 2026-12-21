import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { constants } from 'node:fs'
import {
  copyFile,
  writeFile,
  mkdir,
  readFile,
  mkdtemp,
  rm,
  link,
  symlink,
  open,
  stat,
  readdir,
} from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { install, importFile, remove } from '../src/install.mjs'
import { managed, verify, flock, location, Failure, asset, status } from '../src/store.mjs'

const original = location(flock).path
const available = status(flock) === 'Installed' || status(flock) === 'Linked'
async function local(t) {
  const home = await mkdtemp(join(tmpdir(), 'bawk-store-'))
  const dir = join(home, 'models')
  const before = process.env.BAWK_HOME,
    external = process.env.BAWK_FLOCK_FILE
  process.env.BAWK_HOME = dir
  delete process.env.BAWK_FLOCK_FILE
  t.after(async () => {
    if (before === undefined) delete process.env.BAWK_HOME
    else process.env.BAWK_HOME = before
    if (external !== undefined) process.env.BAWK_FLOCK_FILE = external
    await rm(home, { recursive: true, force: true })
  })
  return { home, dir, slot: managed() }
}
test('import rejects URLs, links and devices without editing them', async (t) => {
  const { home } = await local(t)
  const file = join(home, 'input')
  await writeFile(file, 'test')
  const alias = join(home, 'alias')
  await symlink(file, alias)
  for (const item of ['//network/share', 'https://example.org', '\\\\host\\share'])
    await assert.rejects(importFile(item), { code: 2 })
  for (const item of [alias, file, '/dev/null']) await assert.rejects(importFile(item), { code: 5 })
  assert.equal(await readFile(file, 'utf8'), 'test')
})
test('managed storage rejects symlink directories, symlink targets and multiply linked parts', async (t) => {
  const { home, dir, slot } = await local(t)
  await symlink(home, dir)
  await assert.rejects(
    install(() => {}),
    { code: 4 },
  )
  await rm(dir)
  await mkdir(dir)
  const file = join(home, 'original')
  await writeFile(file, 'keep me')
  await symlink(file, slot)
  await assert.rejects(
    install(() => {}),
    { code: 5 },
  )
  await assert.rejects(remove(), { code: 5 })
  await rm(slot)
  await link(file, slot + '.part')
  await assert.rejects(
    install(() => {}),
    { code: 5 },
  )
  assert.equal(await readFile(file, 'utf8'), 'keep me')
})
test('concurrent installers serialize and interruption retains only a resumable prefix', async (t) => {
  const { dir, slot } = await local(t)
  const controller = new AbortController()
  const interrupted = new Failure('Cancelled.', 130)
  await assert.rejects(
    install(
      async (file) => {
        await file.writeFile('verified prefix')
        await assert.rejects(
          install(() => {}),
          { code: 4, kind: 'busy' },
        )
        await assert.rejects(remove(), { code: 4, kind: 'busy' })
        controller.abort(interrupted)
        controller.signal.throwIfAborted()
      },
      { signal: controller.signal },
    ),
    { code: 130 },
  )
  assert.deepEqual(await readdir(dir), [slot.split('/').at(-1) + '.part'])
  assert.equal(await readFile(slot + '.part', 'utf8'), 'verified prefix')
  assert.equal(await remove(), 'managed files removed')
  assert.equal(await remove(), 'nothing to remove')
})
test('full disk aborts activation and removes an incomplete import', async (t) => {
  const { dir } = await local(t)
  await assert.rejects(
    install(
      async (file) => {
        await file.writeFile('partial')
        throw Object.assign(new Error('simulated full disk'), { code: 'ENOSPC' })
      },
      { resume: false },
    ),
    { code: 'ENOSPC' },
  )
  assert.deepEqual(await readdir(dir), [])
})
test(
  'one-byte corruption cannot replace the installed release, and repeat pull is offline',
  { skip: !available },
  async (t) => {
    const { home, dir, slot } = await local(t)
    const source = join(home, 'original.gguf')
    await copyFile(original, source, constants.COPYFILE_FICLONE)
    assert.equal(await importFile(source), 'installed')
    assert.equal((await stat(slot)).mode & 0o777, 0o600)
    assert.equal((await stat(dir)).mode & 0o777, 0o700)
    assert.equal((await verify(flock)).observed.sha256, flock.weights.sha256)
    const edit = await open(source, 'r+')
    const byte = Buffer.alloc(1)
    try {
      await edit.read(byte, 0, 1, 142137)
      byte[0] ^= 1
      await edit.write(byte, 0, 1, 142137)
    } finally {
      await edit.close()
    }
    await assert.rejects(
      importFile(source),
      (e) => e.code === 5 && e.details.observed.sha256 !== flock.weights.sha256,
    )
    assert.equal(
      await install(() => assert.fail('must not request an installed artifact')),
      'already installed',
    )
    await assert.rejects(importFile(asset('catalog.json')), { code: 5 })
    await remove()
    assert.equal((await stat(source)).size, flock.weights.bytes)
    assert.deepEqual(await readdir(dir), [])
  },
)

test('a killed writer leaves a recoverable lock and its complete prefix', async (t) => {
  const { slot } = await local(t)
  const script = `import {install} from '${new URL('../src/install.mjs', import.meta.url).href}'
    await install(async file=>{
      await file.writeFile('available')
      console.log('holding lock')
      await new Promise(()=>setInterval(()=>{},1000))
    })`
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  const ended = once(child, 'exit')
  try {
    await Promise.race([once(child.stdout, 'data'), ended.then(() => assert.fail('writer exited early'))])
    await assert.rejects(remove(), { kind: 'busy' })
  } finally {
    child.kill('SIGKILL')
    await ended
  }
  assert.equal(await readFile(slot + '.part', 'utf8'), 'available')
  await assert.rejects(
    install(async (file) => {
      assert.equal((await file.stat()).size, 9)
      throw new Failure('cancelled', 130)
    }),
    { code: 130 },
  )
  assert.equal(await remove(), 'managed files removed')
})
