// Applied only in tests. Reject even attempted address lookups, listeners and clients,
// including attempts an error handler might otherwise swallow.
import { syncBuiltinESMExports } from 'node:module'
import net from 'node:net'
import tls from 'node:tls'
import http from 'node:http'
import https from 'node:https'
import http2 from 'node:http2'
import dns from 'node:dns'
import dgram from 'node:dgram'

function deny() {
  process.stderr.write('Network use detected\n')
  process.exit(90)
}
function block(o, names) {
  for (const k of names) if (typeof o[k] === 'function') o[k] = deny
}
block(net, ['connect', 'createConnection', 'createServer'])
block(net.Socket.prototype, ['connect'])
block(net.Server.prototype, ['listen'])
block(tls, ['connect', 'createServer'])
for (const protocol of [http, https, http2])
  block(protocol, ['get', 'request', 'connect', 'createServer', 'createSecureServer'])
block(dgram, ['createSocket'])
for (const api of [dns, dns.promises, dns.Resolver.prototype, dns.promises.Resolver.prototype])
  block(
    api,
    Object.getOwnPropertyNames(api).filter((n) => /^(lookup|resolve|reverse)/.test(n)),
  )
block(globalThis, ['fetch', 'WebSocket', 'EventSource'])
syncBuiltinESMExports()
