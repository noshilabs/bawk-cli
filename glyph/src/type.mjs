import { pieces, unit, Sheet, vertices, chicken } from './tiles.mjs'
import { area } from './vector.mjs'
// Match turned and mirrored blocks before adding a new cut to the font.
function signature(poly) {
  return [poly, poly.slice().reverse()]
    .flatMap((r) => r.map((_, i) => r.slice(i).concat(r.slice(0, i)).join('|')))
    .sort()[0]
}
const modules = new Map()
function indexPiece(key) {
  for (const flip of [false, true])
    for (let turn = 0; turn < 4; turn++) {
      const id = signature(vertices({ x: 0, y: 0, key, flip, turn, dx: 0, dy: 0 }))
      if (!modules.has(id)) modules.set(id, { key, flip, turn })
    }
}
for (const key of Object.keys(pieces)) indexPiece(key)
function cut(section, axis, pos, side) {
  const out = []
  for (let i = 0; i < section.length; i++) {
    const a = section[i],
      b = section[(i + 1) % section.length]
    const da = side * (a[axis] - pos),
      db = side * (b[axis] - pos)
    if (da >= 0) out.push(a)
    if (da * db < 0) out.push(a.map((v, k) => v + ((b[k] - v) * da) / (da - db)))
  }
  return out
}
function trim(poly) {
  let p = poly,
    done = false
  while (p.length >= 3 && !done) {
    done = true
    for (let i = 0; i < p.length; i++) {
      const [x, y] = p[(i + p.length - 1) % p.length],
        [u, v] = p[i],
        [a, b] = p[(i + 1) % p.length]
      if ((u - x) * (b - y) === (v - y) * (a - x)) {
        p.splice(i, 1)
        done = false
        break
      }
    }
  }
  return p
}
function fit(sheet, x, y, poly, l) {
  const p = trim(poly.map((v) => v.map((c) => Math.round(c * unit))))
  if (p.length < 3 || area(p) === 0) return
  const sig = signature(p)
  if (!modules.has(sig)) {
    const name = 'cut' + Object.keys(pieces).length
    pieces[name] = p
    indexPiece(name)
  }
  const { key, flip, turn } = modules.get(sig)
  sheet.put(1 + x, 1 + y, key, 'egg', l, turn, flip)
}
// A band is a set of straight cuts described in eighths / quarters of a
// module. Where it crosses a gridline, use the same joint on each side.
function band(sheet, layer, ...coords) {
  const poly = []
  for (let i = 0; i < coords.length; i += 2) poly.push(coords.slice(i, i + 2))
  for (let y = 0; y < 6; y++)
    for (let x = 0; x < 26; x++) {
      // Leave the A counter for the interchangeable cut pieces.
      if (layer === 2 && x >= 7 && x <= 9 && y >= 1 && y <= 3) continue
      let p = poly.map(([a, b]) => [a - 4 * x, b - 4 * y])
      for (let axis = 0; axis <= 1; axis++) p = cut(cut(p, axis, 0, 1), axis, 4, -1)
      fit(sheet, x, y, p, layer)
    }
}
export function lettering() {
  const s = new Sheet(28, 8, 'BAWK-wordmark')
  // B. Three rows of the bowl and stem, reflected across its waist.
  const bowl = [
    [null, null, null, null, [0, 0, 4, 4, 0, 4]],
    [
      null,
      [0, 0, 4, 0, 4, 1, 2, 1, 2, 4, 0, 4],
      [0, 0, 4, 0, 4, 1, 0, 1],
      [0, 0, 4, 0, 4, 4, 2, 4, 2, 2, 1, 1, 0, 1],
      null,
    ],
    [
      null,
      [0, 0, 2, 0, 2, 2, 4, 2, 4, 4, 0, 4],
      [0, 2, 4, 2, 4, 4, 0, 4],
      [2, 0, 4, 0, 4, 4, 0, 4, 0, 2, 1, 2, 2, 1],
      [0, 0, 4, 0, 4, 1, 1, 4, 0, 4],
    ],
  ]
  for (let y = 0; y < 3; y++)
    for (let x = 0; x < 5; x++) {
      const shape = bowl[y][x] || [0, 0, 4, 0, 4, 4, 0, 4]
      const poly = []
      for (let i = 0; i < shape.length; i += 2) poly.push(shape.slice(i, i + 2))
      fit(s, x, y, poly, 1)
      fit(
        s,
        x,
        5 - y,
        poly.map(([a, b]) => [a, 4 - b]),
        1,
      )
    }
  // A. The two legs are one unit wider at the foot than the straight stems.
  // The counter meets the top of the crossbar at row 3.75.
  band(s, 2, 22, 24, 30, 0, 38, 0, 46, 24, 39, 24, 37.5, 19.5, 30.5, 19.5, 29, 24)
  // Fill in the counter using matching left and right shoulders.
  const replace = (x, y, ...v) => {
    const p = []
    for (let i = 0; i < v.length; i += 2) p.push(v.slice(i, i + 2))
    fit(s, x, y, p, 2)
  }
  const full = [0, 0, 4, 0, 4, 4, 0, 4]
  for (const x of [7, 9]) {
    const side = (y, ...v) => {
      if (x === 9) v = v.map((n, i) => (i % 2 ? n : 4 - n))
      replace(x, y, ...v)
    }
    side(1, 2 / 3, 0, 4, 0, 4, 4, 0, 4, 0, 2)
    side(2, ...full)
    side(3, 0, 0, 4, 0, 3, 3, 4, 3, 4, 4, 0, 4)
  }
  replace(8, 1, 0, 0, 4, 0, 4, 4, 8 / 3, 4, 2, 2, 4 / 3, 4, 0, 4)
  // Two opposing triangles leave a single continuous channel. Their
  // common closing segment has zero area and cancels on outline export.
  replace(8, 2, 0, 0, 4 / 3, 0, 0, 4, 4, 4, 8 / 3, 0, 4, 0, 4, 4, 0, 4)
  replace(8, 3, 0, 3, 4, 3, 4, 4, 0, 4)
  // W. Two mirrored troughs join at the same apex as the centre of the comb.
  band(
    s,
    3,
    42,
    0,
    49,
    0,
    52,
    16,
    56.5,
    0,
    63.5,
    0,
    68,
    16,
    71,
    0,
    78,
    0,
    72,
    24,
    64,
    24,
    60,
    10,
    56,
    24,
    48,
    24,
  )
  // K. Diagonal strokes with a 45 degree upper cut, aligned to the stem.
  band(
    s,
    4,
    80,
    0,
    86,
    0,
    86,
    10,
    96,
    0,
    104,
    0,
    92,
    11.5,
    104,
    24,
    96,
    24,
    87.5,
    15.5,
    86,
    17,
    86,
    24,
    80,
    24,
  )
  return s
}
export function lockup(word = lettering()) {
  const pair = new Sheet(38, 10, 'BAWK-lockup')
  pair.add(chicken(), 0, 0)
  pair.add(word, 10, 1)
  return pair
}
