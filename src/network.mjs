// Only a public model alias, optional HTTPS origin and display flags enter here.
import { install } from './install.mjs'
import { gateway, mirrorOrigin } from './origin.mjs'
import { transfer } from './download.mjs'
import { Failure, flight, lookup, title, size } from './store.mjs'
import { completion, abortOnSignal, fail } from './util.mjs'
import { progressPrinter } from './progress.mjs'

const json = process.argv[2] === 'json'
const signal = abortOnSignal()
let progress
try {
  const model = lookup(process.argv[3])
  if (model === flight) throw new Failure('Flight is bundled.', 2)
  const origin = process.argv[4] ? mirrorOrigin(process.argv[4]) : null
  if (!json)
    console.error(
      title(model) +
        ' · ' +
        size(model) +
        ' on disk · ' +
        (origin ||
          gateway + ' · ' + model.source.dataPieces.toLocaleString('en-US') + ' fragments'),
    )
  progress = progressPrinter(json, model, { resume: true })
  progress('Connecting', 0)
  const result = await install(
    (file, report, abort) => transfer(origin, file, report, abort, model),
    { model, signal, progress },
  )
  progress('Verified', 1, { bytes: model.weights.bytes })
  progress.stop()
  completion(result, json, model)
} catch (e) {
  progress?.stop()
  fail(e, json, signal)
  if (!json && signal.aborted) console.error('Repeat the pull to resume from verified data.')
}
