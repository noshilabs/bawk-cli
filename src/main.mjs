#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { createInterface } from 'node:readline/promises'
import { spawn } from 'node:child_process'
import {
  asset,
  dataDir,
  lookup,
  releases,
  status,
  location,
  title,
  chain,
  size,
  flock,
  verify,
  Failure,
  stat,
} from './store.mjs'
import { load } from './models.mjs'
import { completion, abortOnSignal, fail, progressPrinter } from './util.mjs'
import { mirrorOrigin } from './origin.mjs'
import pkg from '../package.json' with { type: 'json' }

const help = `BAWK   Private chat with onchain models

  bawk                       Start with Flight
  bawk chat [MODEL]          Chat locally with flight or flock
  bawk ask [-m MODEL]        Ask one question via stdin
  bawk models                List local models
  bawk info [MODEL]          Inspect a release and its limits
  bawk verify [MODEL]        Check the local model fingerprint

  bawk import flock PATH     Install a local GGUF or readback directory
  bawk pull flock            Fetch the public release from index.noshi.cc
  bawk remove flock          Remove the managed copy and partial downloads

Use --mirror HTTPS_ORIGIN with pull for a direct GGUF mirror.
Use --yes with remove for non-interactive confirmation.
Use --json with any command except chat. Use /help in chat.
Only pull contacts the network. Chat runs on this computer.`

const usage = () => new Failure('Run bawk --help. Send prompts through stdin.', 2)
const args = process.argv.slice(2)
const json = args.includes('--json')
let signal
function parse() {
  let parsed
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: {
        json: { type: 'boolean' },
        model: { type: 'string', short: 'm' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean' },
        yes: { type: 'boolean' },
        mirror: { type: 'string' },
      },
    })
  } catch {
    throw usage()
  }
  const { positionals: p, values: v } = parsed
  const [cmd = 'chat', name, path] = p
  if (v.help || v.version || cmd === 'help') return { cmd: v.version ? 'version' : 'help' }
  const commands = ['chat', 'ask', 'models', 'info', 'verify', 'pull', 'import', 'remove']
  if (!commands.includes(cmd)) throw usage()
  const named = ['import', 'remove', 'pull'].includes(cmd)
  if (named && (p.length !== (cmd === 'import' ? 3 : 2) || lookup(name) !== flock))
    throw new Failure('Only Flock is managed. See bawk --help.', 2)
  if (
    (!named && p.length > 2) ||
    (cmd === 'ask' && p.length > 1) ||
    (cmd === 'models' && p.length > 1) ||
    (v.model !== undefined && (name !== undefined || !['ask', 'chat', 'info', 'verify'].includes(cmd))) ||
    (v.yes && cmd !== 'remove') ||
    (v.mirror !== undefined && cmd !== 'pull') ||
    (cmd === 'chat' && v.json)
  )
    throw usage()
  return {
    cmd,
    model: lookup(name ?? v.model),
    path,
    yes: v.yes,
    origin: v.mirror === undefined ? null : mirrorOrigin(v.mirror),
  }
}
async function readLine(message) {
  const rl = createInterface({ input: process.stdin, output: process.stderr, historySize: 0 })
  rl.on('SIGINT', () => process.emit('SIGINT'))
  try {
    return await Promise.race([
      rl.question(message, { signal }),
      new Promise((_, reject) => rl.once('close', () => reject(new Failure('No input received.', 2)))),
    ])
  } finally {
    rl.close()
  }
}
async function readQuestion() {
  if (process.stdin.isTTY) return readLine('Question › ')
  const chunks = []
  let bytes = 0
  const stop = () => process.stdin.destroy()
  signal.addEventListener('abort', stop, { once: true })
  try {
    for await (const buf of process.stdin) {
      if ((bytes += buf.length) > 8192) throw new Failure('Input limit is 8 KiB.', 2)
      chunks.push(buf)
    }
  } finally {
    signal.removeEventListener('abort', stop)
  }
  signal.throwIfAborted()
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))
  } catch {
    throw new Failure('Send UTF-8 text.', 2)
  }
}
async function ask(model) {
  const session = await load(model, undefined, signal)
  try {
    const q = await readQuestion()
    let shown = 0
    const result = await session.ask(
      q,
      [],
      (text) => {
        if (!json) {
          process.stdout.write(text.slice(shown))
          shown = text.length
        }
      },
      signal,
    )
    if (json)
      console.log(
        JSON.stringify({
          model: model.id,
          chain: model.chain,
          execution: 'local',
          weights_sha256: model.weights.sha256,
          text: result.text,
          finish_reason: result.reason,
          completion_tokens: result.tokens,
          dropped_turns: result.dropped,
          elapsed_ms: Math.round(result.ms),
          prompt_tokens: result.inputTokens,
          first_token_ms: result.firstTokenMs === undefined ? undefined : Math.round(result.firstTokenMs),
        }),
      )
    else console.log()
  } finally {
    session.close()
  }
}
async function inspect(model, strict = false) {
  const state = status(model).toLowerCase()
  const { storage } = location(model)
  if (state !== 'missing' || strict) {
    try {
      return { ...model, storage, status: state, verified: true, ...(await verify(model, signal)) }
    } catch (e) {
      if (strict || signal.aborted || !(e instanceof Failure)) throw e
      return { ...model, storage, status: 'invalid', verified: false }
    }
  }
  return { ...model, storage, status: state, verified: false }
}
async function report(cmd, model) {
  if (cmd === 'models') {
    const rows = await Promise.all(releases.map((m) => inspect(m)))
    if (json) return console.log(JSON.stringify(rows))
    for (const m of rows)
      console.log([title(m).padEnd(11), chain(m).padEnd(13), size(m).padEnd(10), m.status].join(''))
    return
  }
  const info = await inspect(model, cmd === 'verify')
  if (json) return console.log(JSON.stringify(info))
  console.log(
    title(model) +
      ' · ' +
      chain(model) +
      ' · ' +
      info.storage +
      ' · ' +
      (info.verified ? 'verified' : info.status),
  )
  console.log(model.weights.name + ' · ' + model.weights.format + ' · ' + model.weights.bytes + ' bytes')
  console.log(
    'Inscription    ' +
      model.source.inscription +
      '\nSource SHA256  ' +
      model.source.sha256 +
      '\nModel SHA256   ' +
      model.weights.sha256,
  )
  if (cmd === 'verify')
    console.log('Observed       ' + info.observed.sha256 + ' · ' + info.observed.bytes + ' bytes')
  else {
    console.log(
      model === flock
        ? '1,024 context tokens · up to 128 reply tokens · 8 prior pairs'
        : '31 English words · up to 23 reply tokens · 1 prior question',
    )
    if (model === flock) console.log('Setup          bawk pull flock  or  bawk import flock PATH')
  }
}
async function pull(origin) {
  const { storage } = location(flock)
  if (storage !== 'missing') {
    try {
      await verify(flock, signal)
      return completion('already available (' + storage + ')', json)
    } catch (e) {
      if (storage !== 'managed' || e.code !== 5) throw e
    }
  }
  // No inherited input, tokens or user configuration in the download process.
  const worker = spawn(
    process.execPath,
    [asset('src/network.mjs'), json ? 'json' : 'text', ...(origin ? [origin] : [])],
    {
      env: { BAWK_HOME: dataDir() },
      stdio: ['ignore', 'inherit', 'inherit'],
      windowsHide: true,
    },
  )
  signal.addEventListener('abort', () => worker.kill('SIGINT'), { once: true })
  process.exitCode = await new Promise((resolve, reject) => {
    worker.once('error', () => reject(new Failure('Cannot start the downloader.', 4)))
    worker.once('close', (code) => resolve(code ?? (signal.aborted ? 130 : 4)))
  })
}
async function run() {
  const { cmd, model, path, yes, origin } = parse()
  if (cmd === 'version') return console.log(pkg.version)
  if (cmd === 'help') return console.log(help)
  if (cmd === 'chat') {
    if (!process.stdin.isTTY || !process.stdout.isTTY)
      throw new Failure('Open a terminal or use bawk ask with stdin.', 2)
    const { chat } = await import('./terminal.mjs')
    process.exitCode = await chat(model)
    return
  }
  signal = abortOnSignal()
  if (cmd === 'ask') return ask(model)
  if (cmd === 'pull') return pull(origin)
  if (cmd === 'remove') {
    if (!yes) {
      if (!process.stdin.isTTY || json) throw new Failure('Use --yes to remove managed Flock files.', 2)
      if ((await readLine('Remove the managed Flock files? Type yes to continue › ')).trim() !== 'yes')
        return completion('kept', json)
    }
    const { remove } = await import('./install.mjs')
    return completion(await remove(), json)
  }
  if (cmd === 'import') {
    const { importFile, rejectRemote } = await import('./install.mjs')
    rejectRemote(path)
    const importer = stat(path)?.isDirectory()
      ? (await import('./fragments.mjs')).importReadback
      : importFile
    return completion(await importer(path, { signal, progress: progressPrinter(json) }), json)
  }
  return report(cmd, model)
}
process.stdout.on('error', (e) => {
  if (e.code === 'EPIPE') process.exit(0)
  else process.exit(6)
})
try {
  await run()
} catch (e) {
  fail(e, json, signal)
}
