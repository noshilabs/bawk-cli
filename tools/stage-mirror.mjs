// This developer-only command writes one public, immutable object. It never uploads.
import { constants } from 'node:fs'
import { copyFile, link, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { flight, lookup, location, measure, openRegular, stat } from '../src/store.mjs'

const model = lookup(process.argv[2] ?? 'flock')
if (model === flight || process.argv.length > 3) throw new Error('Choose 2b or flock.')
const directory = resolve('dist/mirror/v1/weights')
const target = join(directory, model.weights.sha256)
async function verifyFile(path) {
  const file = await openRegular(path)
  try {
    await measure(file, model.weights)
  } finally {
    await file.close()
  }
}
await mkdir(directory, { recursive: true })
if (!stat(target)) {
  const { path } = location(model)
  await verifyFile(path)
  const temp = await mkdtemp(join(directory, 'stage-'))
  try {
    const staged = join(temp, 'model')
    await copyFile(path, staged, constants.COPYFILE_FICLONE | constants.COPYFILE_EXCL)
    await verifyFile(staged)
    await link(staged, target)
  } finally {
    await rm(temp, { force: true, recursive: true })
  }
}
await verifyFile(target)
console.log('Verified public object for /v1/weights/' + model.weights.sha256)
