import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { asset, flight, flock } from '../src/store.mjs'
import { textFilter } from '../src/models.mjs'

const canary = 'private-test-' + process.pid
function testHome(t) {
  const home = mkdtempSync(join(tmpdir(), 'bawk-cli-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const run = (args, input = '', overrides = {}) => {
    const env = {
      HOME: home,
      BAWK_HOME: join(home, 'store'),
      TMPDIR: home,
      NO_COLOR: '1',
      BAWK_ENDPOINT: 'https://invalid.example',
      ...overrides,
    }
    const p = spawnSync(process.execPath, [asset('src/main.mjs'), ...args], {
      input,
      encoding: 'utf8',
      env,
      timeout: 12000,
    })
    assert.ifError(p.error)
    assert(!p.stderr.includes(canary))
    return p
  }
  return { home, run }
}
test('CLI reads stdin once, returns exactly one JSON result and leaves an empty profile', (t) => {
  const { run, home } = testHome(t)
  const p = run(['ask', '--json'], 'Who are you?')
  assert.equal(p.status, 0)
  assert.equal(p.stderr, '')
  assert.equal(p.stdout.trim().split('\n').length, 1)
  const result = JSON.parse(p.stdout)
  assert.equal(result.execution, 'local')
  assert.equal(result.model, flight.id)
  assert.equal(result.weights_sha256, flight.weights.sha256)
  assert.equal(result.completion_tokens, 13)
  assert.equal(result.dropped_turns, 0)
  assert.equal(result.finish_reason, 'stop')
  assert(!('trace' in result))
  assert.match(result.text, /i am bawk/)
  assert.equal(run(['ask'], canary).status, 0)
  assert.deepEqual(readdirSync(home), [])
})
test('CLI rejects positional prompts, unsupported endpoints and malformed or oversized input', (t) => {
  const { run } = testHome(t)
  for (const [args, body] of [
    [['ask', canary], ''],
    [['chat'], ''],
    [['models', 'flock'], ''],
    [['ask', '--endpoint', canary], ''],
    [['ask', '--model', 'unlisted'], 'Hi'],
    [['ask'], '   '],
    [['ask'], 'hi '.repeat(32)],
    [['ask'], Buffer.from([0xf0, 0xc0])],
    [['ask'], 'a'.repeat(8193)],
    [['pull', 'flight'], ''],
    [['import', 'flock', 'https://example.com/weights'], ''],
    [['remove', 'flight', '--yes'], ''],
    [['remove', 'flock'], ''],
    [['pull', 'flock', '--mirror', 'http://localhost'], ''],
  ]) {
    const p = run([...args, '--json'], body)
    assert.equal(p.status, 2, args.join(' '))
    assert.equal(p.stdout, '')
    assert.equal(JSON.parse(p.stderr).error.code, 'invalid_input')
  }
})
test('a missing external file and a corrupt file stop before accepting a prompt', (t) => {
  const { home, run } = testHome(t)
  const path = join(home, 'broken.gguf')
  const env = { BAWK_FLOCK_FILE: path }
  const missing = run(['ask', '--json', '-m', 'flock'], canary, env)
  assert.equal(missing.status, 3)
  assert.equal(missing.stdout, '')
  assert.equal(JSON.parse(missing.stderr).error.code, 'model_missing')
  const items = JSON.parse(run(['models', '--json'], '', env).stdout)
  assert.deepEqual(
    items.map((r) => r.status),
    ['missing', 'bundled', 'missing'],
  )
  writeFileSync(path, canary)
  const bad = run(['verify', flock.id, '--json'], '', env)
  assert.equal(bad.status, 5)
  assert.equal(bad.stdout, '')
  assert.equal(JSON.parse(bad.stderr).error.observed.bytes, canary.length)
  const verified = JSON.parse(run(['verify', 'flight', '--json']).stdout)
  assert.equal(verified.observed.sha256, flight.weights.sha256)
  assert.equal(JSON.parse(run(['info', 'flock', '--json'], '', env).stdout).status, 'invalid')
})
test('split escape, clipboard, DCS, bidi and cursor controls do not survive streaming', () => {
  const clean = textFilter()
  const chunks = [
    'One\x1b',
    ']52;c;hi',
    'dden\x1b',
    '\\\x1b[3',
    '2m二',
    '\x1bPnot output\x1b\\',
    '\x9dmore\x9c',
    'x\u202e\u2067\x00\r\n✓',
  ]
  assert.equal(chunks.map(clean).join(''), 'One二x\n✓')
})
