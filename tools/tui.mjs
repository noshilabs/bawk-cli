// Bundle the exact Vercel Labs TUI exports the runtime needs. No npm call at install time.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { fileURLToPath } from 'node:url'
import pkg from '../package.json' with { type: 'json' }
process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const compiler = 'node_modules/esbuild-wasm/bin/esbuild'
const version = pkg.devDependencies.tui
assert.equal(JSON.parse(readFileSync('node_modules/tui/package.json')).version, version)
assert.equal(
  execFileSync(process.execPath, [compiler, '--version'], { encoding: 'utf8' }).trim(),
  pkg.devDependencies['esbuild-wasm'],
)
const input =
  "export { runApp, createMultilineEditing, setCell, write, fill, widthOf, wrap, truncate, wrapTextRows, textRowOf, drawMeter, drawSparkline } from 'tui'"
const contents = execFileSync(
  process.execPath,
  [
    compiler,
    '--bundle',
    '--format=esm',
    '--platform=node',
    '--target=node24',
    '--legal-comments=inline',
  ],
  { input, encoding: 'utf8' },
)
assert.ok(contents.includes('tui/dist/app/app'))
assert.doesNotMatch(contents, /node:(?:https?|net|dns|tls|dgram)|\/agent\/serve\.js/)
const output =
  '// Vercel Labs tui@' +
  version +
  ' · Apache-2.0 · see notices/tui.txt\n// Selected exports bundled by tools/tui.mjs. Do not edit by hand.\n' +
  contents
if (process.argv.includes('--check'))
  assert.ok(
    readFileSync('vendor/tui.mjs', 'utf8') === output,
    'Run node tools/tui.mjs to regenerate the runtime subset',
  )
else writeFileSync('vendor/tui.mjs', output)
