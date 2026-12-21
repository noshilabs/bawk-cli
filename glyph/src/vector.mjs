// Join only touching edges of the same ink, so a vector export has no
// hairline gaps at fractional zoom. The editable project retains every piece.
import { unit, vertices, palette } from './tiles.mjs'
const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
const dot = (p, q, r) => (q[0] - p[0]) * (r[0] - p[0]) + (q[1] - p[1]) * (r[1] - p[1])
function edges(outline, fn) {
  for (let i = 0; i < outline.length; i++) fn(outline[i], outline[(i + 1) % outline.length])
}
export function area(poly) {
  let s = 0
  edges(poly, (p, q) => (s += p[0] * q[1] - p[1] * q[0]))
  return s / 2
}
export function joined(polys) {
  const points = [...new Map(polys.flat().map((p) => [String(p), p])).values()]
  const lines = new Map()
  for (const poly of polys) {
    const positive = area(poly) > 0 ? poly : poly.slice().reverse()
    edges(positive, (p, q) => {
      const along = (r) => dot(p, q, r)
      const line = points
        .filter((r) => cross(p, q, r) === 0 && along(r) >= 0 && along(r) <= along(q))
        .sort((a, b) => along(a) - along(b))
      for (let i = 0; i < line.length - 1; i++) {
        const a = line[i],
          b = line[i + 1]
        if (!lines.delete(b + '>' + a)) {
          if (lines.has(a + '>' + b)) throw Error('Coincident shapes')
          lines.set(a + '>' + b, [a, b])
        }
      }
    })
  }
  const loops = []
  while (lines.size) {
    const [first, to] = lines.values().next().value
    const loop = [first]
    lines.delete(first + '>' + to)
    let p = to
    while (String(first) !== String(p)) {
      loop.push(p)
      const candidates = [...lines.values()].filter(([a]) => String(a) === String(p))
      if (!candidates.length) throw Error('Open outline at ' + p)
      const [, q] = candidates[0]
      lines.delete(p + '>' + q)
      p = q
    }
    loops.push(
      loop.filter((p, i, a) => cross(a[(i + a.length - 1) % a.length], p, a[(i + 1) % a.length]) !== 0),
    )
  }
  const total = loops.reduce((s, l) => s + area(l), 0)
  if (total !== polys.reduce((s, l) => s + Math.abs(area(l)), 0)) throw Error('Area mismatch')
  return loops
}
export function contours(sheet) {
  const groups = new Map()
  for (const d of sheet.draws) {
    const k = d.layer + '-' + d.ink
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(vertices(d))
  }
  return [...groups]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([k, ps]) => ({ layer: +k[0], ink: k.slice(2), loops: joined(ps) }))
}
export const fmt = (n) => Number((n / unit).toFixed(5))
// On long sloped stems a font-unit rounding error can leave a redundant
// point. Keep every corner, joining collinear segments to within one unit.
function simplify(points) {
  const copy = points.slice()
  while (copy.length > 3) {
    const i = copy.findIndex((p, i, a) => {
      const l = a[(i + a.length - 1) % a.length],
        r = a[(i + 1) % a.length]
      return Math.abs(cross(l, p, r)) <= Math.hypot(l[0] - r[0], l[1] - r[1])
    })
    if (i < 0) break
    copy.splice(i, 1)
  }
  return copy
}
export const path = (points) =>
  'M' +
  simplify(points)
    .map((p) => p.map(fmt).join(' '))
    .join('L') +
  'Z'
export const groupSvg = (g) =>
  '<path id="layer-' +
  g.layer +
  '-' +
  g.ink +
  '" fill="' +
  palette[g.ink] +
  '" fill-rule="evenodd" d="' +
  g.loops.map(path).join('') +
  '"/>'
export function vector(sheet, { paper = '', pixel = 24, view = [0, 0, sheet.w * 4, sheet.h * 4] } = {}) {
  const [x, y, w, h] = view
  const parts = contours(sheet).map(groupSvg)
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' +
    view.join(' ') +
    '" width="' +
    Math.round(w * pixel) +
    '" height="' +
    Math.round(h * pixel) +
    '" role="img" aria-label="' +
    sheet.name.replaceAll('-', ' ') +
    '">\n' +
    (paper
      ? '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + paper + '"/>\n'
      : '') +
    parts.join('\n') +
    '\n</svg>\n'
  )
}
