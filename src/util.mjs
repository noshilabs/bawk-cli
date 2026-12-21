import { Failure, title } from './store.mjs'

export function abortOnSignal() {
  const controller = new AbortController()
  const abort = () => controller.abort(new Failure('Cancelled.', 130))
  process.on('SIGINT', abort)
  process.on('SIGTERM', abort)
  return controller.signal
}
export function fail(error, json, signal) {
  const err =
    signal?.reason ??
    (error instanceof Failure
      ? error
      : error?.code === 'ENOSPC'
        ? new Failure('Not enough free space. Free some disk space and retry.', 4)
        : ['EACCES', 'EPERM', 'EROFS', 'EIO', 'ENOTDIR', 'ENOENT', 'EDQUOT'].includes(error?.code)
          ? new Failure('Local storage is unavailable. Check the path and permissions.', 4)
          : new Failure('BAWK could not complete the operation.', 6))
  process.exitCode = err.code
  const details = { code: err.kind, message: err.message, ...err.details }
  if (json) console.error(JSON.stringify({ error: details }))
  else {
    console.error(err.message)
    if (err.details) {
      const { expected, observed } = err.details
      console.error('Expected   ' + expected.bytes + ' bytes   ' + expected.sha256)
      console.error(
        'Observed   ' + observed.bytes + ' bytes   ' + (observed.sha256 ?? 'size mismatch'),
      )
    }
  }
}
export function completion(action, json, model) {
  if (json) console.log(JSON.stringify({ model: model.id, result: action }))
  else console.log(title(model) + ' · ' + action)
}
