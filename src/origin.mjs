import { Failure } from './store.mjs'
export const gateway = 'https://index.noshi.cc'
export function mirrorOrigin(raw) {
  try {
    const u = new URL(raw)
    if (
      u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      u.pathname === '/' &&
      !u.search &&
      !u.hash &&
      /^https:\/\/[^\\/?#@\s]+\/?$/i.test(raw)
    )
      return u.origin
  } catch {}
  throw new Failure('Use an HTTPS mirror origin without a path, credentials, query or fragment.', 2)
}
