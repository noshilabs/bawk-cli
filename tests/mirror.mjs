// Optional integration test. Only localhost, a short-lived test certificate and
// the verified local model are used. TLS verification stays enabled.
import { strict as assert } from 'node:assert'
import { execFileSync, spawn } from 'node:child_process'
import { createReadStream, readFileSync, statSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:https'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { asset, flock, location } from '../src/store.mjs'

const dir = await mkdtemp(join(tmpdir(), 'bawk-tls-'))
const key = join(dir, 'key.pem'),
  cert = join(dir, 'cert.pem')
const { bytes, sha256 } = flock.weights
const source = location(flock).path
const path = join(dir, sha256 + '.gguf')
const requests = []
let server
try {
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'ec',
      '-pkeyopt',
      'ec_paramgen_curve:P-256',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=127.0.0.1',
      '-addext',
      'subjectAltName=IP:127.0.0.1',
      '-keyout',
      key,
      '-out',
      cert,
    ],
    { stdio: 'ignore' },
  )
  server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => {
    requests.push({ url: req.url, headers: req.headers, method: req.method })
    if (req.url !== '/v1/weights/' + sha256) {
      res.writeHead(404)
      res.end()
      return
    }
    if (requests.length === 1) {
      res.writeHead(200, { 'content-length': bytes })
      createReadStream(source, { end: 2097151 }).pipe(res, { end: false })
    } else if (requests.length === 2) {
      res.writeHead(503, { 'retry-after': 1 })
      res.end()
    } else if (requests.length === 3) {
      const start = +req.headers.range.match(/^bytes=(\d+)-$/)[1]
      res.writeHead(206, {
        'content-length': bytes - start,
        'content-range': 'bytes ' + start + '-' + (bytes - 1) + '/' + bytes,
      })
      const partial = createReadStream(source, { start, end: start + 1048575 })
      partial.pipe(res, { end: false })
      partial.on('end', () => setTimeout(() => res.destroy(), 80))
    } else if (requests.length === 4) {
      const start = Number(req.headers.range?.match(/^bytes=(\d+)-$/)?.[1])
      if (!Number.isSafeInteger(start)) {
        res.writeHead(400)
        res.end()
        return
      }
      res.writeHead(206, {
        'content-length': bytes - start,
        'content-range': 'bytes ' + start + '-' + (bytes - 1) + '/' + bytes,
      })
      createReadStream(source, { start }).pipe(res)
    } else {
      res.writeHead(302, { location: '/elsewhere' })
      res.end()
    }
  })
  await new Promise((resolve, reject) =>
    server.once('error', reject).listen(0, '127.0.0.1', resolve),
  )
  const url = 'https://127.0.0.1:' + server.address().port
  async function test(interrupt = false) {
    const child = spawn(process.execPath, [asset('src/network.mjs'), 'json', 'flock', url], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { BAWK_HOME: dir, NODE_EXTRA_CA_CERTS: cert },
      timeout: 50000,
    })
    const exit = once(child, 'close')
    let stdout = '',
      stderr = ''
    child.stdout.on('data', (buf) => (stdout += buf))
    child.stderr.on('data', (buf) => (stderr += buf))
    if (interrupt) {
      for (let i = 0; i < 300 && child.exitCode === null; i++) {
        if (statSync(path + '.part', { throwIfNoEntry: false })?.size === 2097152) break
        await wait(25)
      }
      child.kill('SIGINT')
    }
    const [status] = await exit
    return { status, stdout, stderr }
  }
  const stopped = await test(true)
  assert.equal(stopped.status, 130, stopped.stderr)
  assert.equal(stopped.stdout, '')
  assert.equal(statSync(path + '.part').size, 2097152)
  const resumed = await test()
  assert.equal(resumed.status, 0, resumed.stderr)
  assert.equal(JSON.parse(resumed.stdout).result, 'installed')
  assert.equal(requests[1].headers.range, 'bytes=2097152-')
  assert.equal(statSync(path).size, bytes)
  assert.equal(JSON.parse((await test()).stdout).result, 'already installed')
  assert.equal(requests.length, 4)
  assert.equal(requests[2].headers.range, 'bytes=2097152-')
  assert.equal(requests[3].headers.range, 'bytes=3145728-')
  await rm(path)
  const refused = await test()
  assert.equal(JSON.parse(refused.stderr).error.code, 'redirect')
  assert.equal(requests.length, 5)
  for (const req of requests) {
    assert.equal(req.method, 'GET')
    assert.equal(req.url, '/v1/weights/' + sha256)
    assert.deepEqual(
      Object.keys(req.headers).filter(
        (k) => !['accept-encoding', 'connection', 'host', 'range'].includes(k),
      ),
      [],
    )
  }
  console.log(
    'OK · localhost HTTPS · paused at 2 MiB, retried a 503 and a broken stream, resumed at 3 MiB with Range, verified, reused without a request, refused a redirect',
  )
} finally {
  server?.closeAllConnections()
  server?.close()
  await rm(dir, { recursive: true, force: true })
}
