// The archive builder consumes only this allowlisted tree. No runtime npm install.
import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  existsSync,
  readFileSync,
  writeFileSync,
  chmodSync,
  copyFileSync,
} from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import pkg from '../package.json' with { type: 'json' }
import catalog from '../catalog.json' with { type: 'json' }

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const wasm = 'node_modules/esbuild-wasm/bin/esbuild'
const build = (args, opts) =>
  existsSync(wasm)
    ? execFileSync(process.execPath, [wasm, ...args], opts)
    : execFileSync('esbuild', args, opts)
assert.equal(build(['--version'], { encoding: 'utf8' }).trim(), pkg.devDependencies['esbuild-wasm'])
assert.equal(
  JSON.parse(readFileSync('node_modules/tui/package.json')).version,
  pkg.devDependencies.tui,
)
const core = 'dist/core/'
function copy(path) {
  mkdirSync(dirname(core + path), { recursive: true })
  copyFileSync(path, core + path)
}
const flight = catalog.models.find((m) => m.alias === 'flight')
const input = 'vendor/flight/BAWK-420690.bin'
assert.equal(createHash('sha256').update(readFileSync(input)).digest('hex'), flight.weights.sha256)
const decoder = 'vendor/flight/runtime.mjs'
assert.equal(
  createHash('sha256').update(readFileSync(decoder)).digest('hex'),
  '510aa1cb08030d71251527716ddf9b672f12bf62f68f6876596c8ec67b3caa31',
)
for (const file of [
  input,
  decoder,
  'catalog.json',
  'notices/tui.txt',
  'notices/llama.cpp.txt',
  'notices/flock.txt',
  'notices/qwen-2b.txt',
  'vendor/2b/index.bin',
  'LICENSE',
  'README.md',
  'SHARING.md',
  'API.md',
])
  copy(file)

for (const name of ['main', 'network']) {
  const out = core + 'src/' + name + '.mjs'
  const meta = 'dist/' + name + '.meta.json'
  build(
    [
      'src/' + name + '.mjs',
      '--bundle',
      '--platform=node',
      '--target=node24',
      '--format=esm',
      '--minify',
      '--legal-comments=none',
      '--external:../vendor/flight/runtime.mjs',
      '--outfile=' + out,
      '--metafile=' + meta,
    ],
    { stdio: 'inherit' },
  )
  const { inputs, outputs } = JSON.parse(readFileSync(meta))
  if (name === 'main') {
    const deps = outputs[out].imports.map((m) => m.path)
    assert(!deps.some((m) => /^node:(http|https|dns|net|dgram|tls|http2)$/.test(m)))
    assert(!Object.keys(inputs).some((m) => /\/(network|download)\.mjs|\/agent\/serve\.js/.test(m)))
    assert(Object.keys(inputs).some((m) => m.includes('vendor/tui.mjs')))
    chmodSync(out, 0o755)
  } else
    assert(!Object.keys(inputs).some((m) => /tui\/|models\.mjs|terminal\.mjs|main\.mjs/.test(m)))
}
const {
  name,
  version,
  type,
  bin,
  private: isPrivate,
  description,
  engines,
  license,
  repository,
} = pkg
writeFileSync(
  core + 'package.json',
  JSON.stringify(
    { name, version, type, bin, private: isPrivate, description, engines, license, repository },
    null,
    2,
  ) + '\n',
)
