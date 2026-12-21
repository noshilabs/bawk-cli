// Run the exact Mac release wrapper around a harmless temporary probe. No user files,
// external network or model requests are used. Exercise the helper's inherited policy too.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmod, copyFile, mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
assert.equal(process.platform, 'darwin')
const target = resolve(process.env.BAWK_TEST_DIR ?? 'dist/BAWK')
const root = await mkdtemp(join(tmpdir(), 'bawk-sandbox-'))
const probe = `
import {spawnSync} from 'node:child_process'
import {writeFileSync} from 'node:fs'
import {createServer} from 'node:net'
const test=createServer()
const network=await new Promise(resolve=>{
  test.once('error',err=>resolve(err.code))
  test.listen(0,'127.0.0.1',()=>test.close(()=>resolve('allowed')))
})
let write='allowed'
try {writeFileSync('test-data','test')}catch(err){write=err.code}
console.log(JSON.stringify({network,write}))
if(!process.argv.includes('child')){
  const helper=spawnSync(process.execPath,[process.argv[1],'child'],{stdio:'inherit',env:{}})
  process.exitCode=helper.status??1
}
`
try {
  await mkdir(join(root, 'src'))
  await mkdir(join(root, 'runtime'))
  await copyFile(join(target, 'bawk'), join(root, 'bawk'))
  await chmod(join(root, 'bawk'), 0o700)
  await symlink(join(target, 'runtime/node'), join(root, 'runtime/node'))
  await writeFile(join(root, 'src/main.mjs'), probe)
  for (const cmd of ['chat', 'ask', 'models', 'verify', 'import', 'remove']) {
    const result = spawnSync(join(root, 'bawk'), [cmd], {
      cwd: root,
      env: { HOME: root, PATH: '/usr/bin:/bin' },
      encoding: 'utf8',
      timeout: 8000,
    })
    assert.equal(result.status, 0, result.stderr)
    const checks = result.stdout
      .trim()
      .split('\n')
      .map((s) => JSON.parse(s))
    assert.equal(checks.length, 2)
    for (const check of checks) {
      assert.match(check.network, /^(EACCES|EPERM)$/)
      if (['import', 'remove'].includes(cmd)) assert.equal(check.write, 'allowed')
      else assert.match(check.write, /^(EACCES|EPERM)$/)
    }
    console.log('ok', cmd, checks[0], 'and child')
  }
} finally {
  await rm(root, { recursive: true, force: true })
}
