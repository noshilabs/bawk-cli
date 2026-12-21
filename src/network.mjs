// No TUI, inference, or input parser. The launcher supplies only a public origin and flags.
import { install } from './install.mjs'
import { gateway, mirrorOrigin } from './origin.mjs'
import { transfer } from './download.mjs'
import { completion, abortOnSignal, fail, progressPrinter } from './util.mjs'

const json = process.argv[2] === 'json'
const signal = abortOnSignal()
try {
  const origin = process.argv[3] ? mirrorOrigin(process.argv[3]) : null
  if (!json) console.error('Flock · 397 MB on disk · ' + (origin || gateway + ' · 1,000 fragments'))
  const result = await install((...args) => transfer(origin, ...args), {
    signal,
    progress: progressPrinter(json),
  })
  completion(result, json)
} catch (e) {
  fail(e, json, signal)
}
