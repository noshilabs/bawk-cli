import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join, dirname } from 'node:path'
import {
  mkdtemp,
  rm,
  mkdir,
  lstat,
  readFile,
  writeFile,
  readlink,
  readdir,
  symlink,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { asset } from '../src/store.mjs'
import pkg from '../package.json' with { type: 'json' }

async function profile(t) {
  const home = await mkdtemp(join(tmpdir(), 'bawk installer '))
  t.after(() => rm(home, { recursive: true, force: true }))
  const prefix = join(home, 'My tools'),
    bin = join(prefix, 'bin/bawk')
  const env = {
    HOME: home,
    PATH: dirname(process.execPath) + ':/usr/bin:/bin',
    BAWK_PREFIX: prefix,
    NODE_OPTIONS: '--require=never-run-untrusted-launch-hooks',
  }
  const run = (exe, ...args) =>
    spawnSync(exe, args, { env, cwd: home, encoding: 'utf8', timeout: 10000 })
  return { home, prefix, bin, env, run, install: () => run(asset('install.sh')) }
}
test(
  'offline Git installer copies only pinned runtime files under a prefix with spaces',
  { skip: process.platform === 'win32' },
  async (t) => {
    const { install, bin, run } = await profile(t)
    const result = install()
    assert.equal(result.status, 0, result.stderr)
    assert((await lstat(bin)).isSymbolicLink())
    const dir = dirname(await readlink(bin))
    const all = await readdir(dir, { recursive: true })
    assert(!all.some((x) => /\.gguf$|node_modules|\.git|^tests|^tools|^native|^models/.test(x)))
    assert(all.includes('vendor/2b/index.bin'))
    assert.equal(run(bin, '--version').stdout.trim(), pkg.version)
    assert.equal(run(bin, 'verify', 'flight').status, 0)
    assert.equal(install().status, 0)
    await writeFile(join(dir, 'unexpected.txt'), 'keep')
    assert.notEqual(install().status, 0)
    assert.equal(await readFile(join(dir, 'unexpected.txt'), 'utf8'), 'keep')
  },
)
test(
  'a pre-existing command or a linked bin directory is left alone',
  { skip: process.platform === 'win32' },
  async (t) => {
    const { home, install, prefix, bin, env } = await profile(t)
    await mkdir(dirname(bin), { recursive: true })
    await writeFile(bin, 'existing command')
    assert.notEqual(install().status, 0)
    assert.equal(await readFile(bin, 'utf8'), 'existing command')
    env.BAWK_PREFIX = join(home, 'second')
    await mkdir(env.BAWK_PREFIX)
    await symlink(dirname(bin), join(env.BAWK_PREFIX, 'bin'))
    assert.notEqual(install().status, 0)
    assert.equal(await readFile(join(prefix, 'bin/bawk'), 'utf8'), 'existing command')
  },
)
