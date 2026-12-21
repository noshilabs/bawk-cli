// Linux integration check. Run inside an extracted portable package with Flock available.
// util-linux allocates the PTY. Nothing is recorded or written to a transcript.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { strict as assert } from 'node:assert'
import { resolve } from 'node:path'
assert.equal(process.platform, 'linux')
const cwd = resolve(process.env.BAWK_TEST_DIR || '.')
const env = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  BAWK_NODE: process.execPath,
  TERM: 'xterm-256color',
  COLORTERM: 'truecolor',
  LANG: 'C.UTF-8',
  BAWK_MOTION: '0',
}
for (const k of ['BAWK_HOME', 'BAWK_FLOCK_FILE']) if (process.env[k]) env[k] = process.env[k]
const runner = spawn(
  'script',
  ['-qefc', 'stty cols 104 rows 32 && exec "$BAWK_NODE" src/main.mjs', '/dev/null'],
  { env, cwd },
)
const ended = once(runner, 'close')
let screen = ''
runner.stdout.setEncoding('utf8')
runner.stdout.on('data', (s) => (screen = (screen + s).slice(-65536)))
runner.stderr.resume()
async function expect(label) {
  const start = performance.now()
  while (!screen.includes(label)) {
    assert(runner.exitCode === null, 'Exited before ' + label)
    assert(performance.now() - start < 45000, 'Timed out before ' + label)
    await wait(25)
  }
  console.log('ok', label)
  screen = screen.slice(screen.indexOf(label) + label.length)
}
async function type(s) {
  for (const c of s) {
    runner.stdin.write(c)
    await wait(10)
  }
}
const timer = setTimeout(() => runner.kill(), 100000)
try {
  await expect('Flight ready')
  await type('Who are you?\r')
  await expect('i am bawk')
  await type('/tokens\r')
  await expect('Token probabilities')
  await expect('39.0%')
  await type('\x1b')
  await wait(150)
  await type('/model flock\r')
  await expect('Flock ready')
  await type('Write three lines about a hen at dawn.\r')
  await expect('Token time')
  await type('/tokens\r')
  await expect('Token probabilities')
  await expect('Chosen token')
  await type('\x1b')
  await wait(150)
  await type('/info\r')
  await expect('First token')
  await expect('Context')
  await type('\x1b')
  await wait(150)
  await type('/exit\r')
  await expect('?1049l')
  assert.deepEqual(await ended, [0, null])
} finally {
  clearTimeout(timer)
  if (runner.exitCode === null) runner.kill()
}
