// The Git checkout is the trust root. Only the pinned runtime files are copied.
// Use node tools/setup.mjs --manifest when intentionally updating the runtime.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { dirname, join, resolve, isAbsolute, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  symlinkSync,
  readdirSync,
} from 'node:fs'
import pkg from '../package.json' with { type: 'json' }

const source = fileURLToPath(new URL('..', import.meta.url))
const runtime = [
  'bawk',
  'catalog.json',
  'package.json',
  'LICENSE',
  'README.md',
  'API.md',
  'SHARING.md',
  'vendor/tui.mjs',
  'vendor/flight/BAWK-420690.bin',
  'vendor/flight/runtime.mjs',
  'vendor/flock/llama.wasm.gz',
  'vendor/flock/wllama.mjs',
  'vendor/flock/worker.cjs',
  'vendor/2b/index.bin',
  ...[
    'brand',
    'download',
    'fragments',
    'install',
    'main',
    'mark',
    'models',
    'network',
    'origin',
    'portable',
    'progress',
    'restore-2b',
    'store',
    'terminal',
    'util',
    'view',
  ].map((x) => 'src/' + x + '.mjs'),
  ...['flock', 'llama.cpp', 'qwen-2b', 'tui', 'wllama'].map((x) => 'notices/' + x + '.txt'),
].sort()
const stat = (p) => lstatSync(p, { throwIfNoEntry: false })
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const check = (ok, message) => {
  if (!ok) throw new Error(message)
}
const manifest = join(source, 'tools/runtime.sha256')
function inspect(root, dest) {
  return runtime
    .map((name) => {
      const p = join(root, name)
      check(stat(p)?.isFile(), 'Missing or linked runtime file ' + name)
      const data = readFileSync(p)
      if (dest) {
        const target = join(dest, name)
        mkdirSync(dirname(target), { recursive: true, mode: 0o700 })
        writeFileSync(target, data, { flag: 'wx', mode: name === 'bawk' ? 0o700 : 0o600 })
      }
      return hash(data) + '  ' + name + '\n'
    })
    .join('')
}
function contents(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => !f.isDirectory())
    .map((f) => relative(dir, join(f.parentPath, f.name)))
    .sort()
}
function owned(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const s = stat(dir)
  check(
    s?.isDirectory() && s.uid === process.getuid() && !(s.mode & 0o022),
    'Choose a private, owned BAWK_PREFIX without linked installation directories.',
  )
}
function install() {
  const prefix = process.env.BAWK_PREFIX || join(homedir(), '.local')
  check(isAbsolute(prefix), 'Use an absolute BAWK_PREFIX.')
  const root = resolve(prefix, 'lib/bawk'),
    bin = resolve(prefix, 'bin/bawk')
  const version = pkg.version
  check(/^\d+\.\d+\.\d+$/.test(version), 'Invalid version.')
  const release = join(root, version + '-source'),
    target = join(release, 'bawk')
  for (const d of [resolve(prefix), dirname(root), root, dirname(bin)]) owned(d)
  const existing = stat(bin)
  if (existing)
    check(
      existing.isSymbolicLink() && readlinkSync(bin) === target,
      'Another command already exists at ' + bin + '. Choose another BAWK_PREFIX.',
    )
  const stage = mkdtempSync(join(root, '.install-'))
  try {
    const expected = readFileSync(manifest, 'utf8')
    check(
      inspect(source, stage) === expected,
      'Runtime checksum mismatch. Use a fresh release checkout.',
    )
    const run = (...args) =>
      execFileSync(join(stage, 'bawk'), args, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }).trim()
    check(run('--version') === version, 'Unexpected CLI version.')
    run('verify', 'flight')
    if (!stat(release)) {
      try {
        renameSync(stage, release)
      } catch (e) {
        if (!['ENOTEMPTY', 'EEXIST'].includes(e.code)) throw e
      }
    }
    check(
      stat(release)?.isDirectory() &&
        JSON.stringify(contents(release)) === JSON.stringify(runtime) &&
        inspect(release) === expected,
      'Existing release has different files. Choose another BAWK_PREFIX.',
    )
    if (!stat(bin)) {
      try {
        symlinkSync(target, bin)
      } catch (e) {
        if (e.code !== 'EEXIST') throw e
      }
    }
    check(
      stat(bin)?.isSymbolicLink() && readlinkSync(bin) === target,
      'The command path changed during setup.',
    )
    console.log('Verified BAWK ' + version + ' and bundled Flight.')
    console.log('Installed ' + bin)
    console.log('Optional Litecoin model  ·  bawk pull 2b  ·  1.27 GB on disk')
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}
try {
  if (process.argv[2] === '--manifest') writeFileSync(manifest, inspect(source))
  else if (process.argv[2] === '--check')
    check(readFileSync(manifest, 'utf8') === inspect(source), 'Runtime manifest is stale.')
  else {
    check(process.argv.length === 2, 'Run ./install.sh')
    install()
  }
} catch (e) {
  console.error('BAWK · ' + e.message)
  process.exitCode = 1
}
