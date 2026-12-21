import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { mkdtemp, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { asset, status, location, flock } from '../src/store.mjs'

test('offline guard catches attempts and no chat or inspection invokes it', async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), 'bawk-privacy-'))
  t.after(() => rm(tmp, { recursive: true, force: true }))
  const env = {
    HOME: tmp,
    TMPDIR: tmp,
    BAWK_HOME: join(tmp, 'data'),
    NO_COLOR: '1',
    BAWK_ENDPOINT: 'https://invalid.example',
  }
  if (['Installed', 'Linked'].includes(status(flock))) env.BAWK_FLOCK_FILE = location(flock).path
  const launch = (args) =>
    spawnSync(process.execPath, ['--import', asset('tests/guard.mjs'), ...args], {
      env,
      cwd: tmp,
      encoding: 'utf8',
      input: 'Who are you?',
      timeout: 60000,
    })
  const probe = launch(['-e', "require('node:dns').lookup('localhost',()=>{})"])
  assert.equal(probe.status, 90)
  const ops = [['models'], ['info', 'flight'], ['ask', '--json'], ['verify', 'flight']]
  if (env.BAWK_FLOCK_FILE) ops.push(['ask', '-m', 'flock', '--json'], ['pull', 'flock'])
  for (const args of ops) {
    const p = launch([asset('src/main.mjs'), ...args])
    assert.equal(p.status, 0, p.stderr)
    assert.equal(p.stderr, '')
  }
  assert.deepEqual(await readdir(tmp), [])
})
test('interrupting an open input stream returns 130 without emitting the partial prompt', async () => {
  const child = spawn(process.execPath, [asset('src/main.mjs'), 'ask', '--json'], {
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  const done = once(child, 'close')
  let stdout = '',
    stderr = ''
  child.stdout.on('data', (s) => (stdout += s))
  child.stderr.on('data', (s) => (stderr += s))
  child.stdin.write('BAWK-TEST-SECRET')
  await wait(550)
  child.kill('SIGINT')
  const [code] = await done
  assert.equal(code, 130)
  assert.equal(stdout, '')
  assert.equal(JSON.parse(stderr).error.code, 'interrupted')
  assert(!stderr.includes('SECRET'))
})
