// BAWK modular type. One cell is 4 x 4 units. A unit contains 420 font units,
// so the original 5:6 and 5:7 slopes meet the adjacent cell without rounding.
export const unit = 420,
  em = 4 * unit
export const palette = { black: '#000000', egg: '#ffefd1', red: '#db2419', orange: '#f39122' }
export const slots = { black: 0, egg: 8, red: 102, orange: 39 }
export const pieces = {}
export function piece(key, ...points) {
  if (key in pieces) throw Error('duplicate ' + key)
  if (points.length % 2) throw Error('bad vertex ' + key)
  const outline = []
  for (let i = 0; i < points.length; i += 2) {
    const pt = points.slice(i, i + 2).map((n) => Math.round(n * unit))
    if (pt.some((n) => n < 0 || n > em || !Number.isInteger(n))) throw Error('out of bounds ' + key)
    outline.push(pt)
  }
  pieces[key] = outline
}
// Use small interchangeable blocks, not whole letters or outlines.
piece('block', 0, 0, 4, 0, 4, 4, 0, 4)
piece('half', 0, 0, 4, 0, 4, 2, 0, 2)
piece('quarter', 0, 0, 1, 0, 1, 2, 0, 2)
piece('slab', 1, 0, 4, 0, 4, 4, 1, 4)
piece('strip', 1, 0, 4, 0, 4, 1, 1, 1)
piece('ear', 0, 4, 4, 1, 4, 4)
piece('triangle', 0, 4, 4, 0, 4, 4)
piece('corner', 0, 2, 2, 4, 0, 4)
piece('tip', 0, 4, 3, 2, 3, 4)
piece('chamfer', 0, 0, 2, 0, 3, 1, 3, 4, 0, 4)
// Left shoulder and wing. The reflected right half uses the same pieces.
piece('neck', 3, 1, 4, 1, 4, 4, 0.5, 4)
piece('shoulder', 4, 0.6, 4, 4, 9 / 7, 4, 2, 3)
piece('shoulderIn', 0.5, 0, 4, 0, 4, 4, 0, 4, 0, 0.6)
piece('wing', 4, 1.8, 4, 4, 17 / 7, 4)
piece('wingIn', 9 / 7, 0, 4, 0, 4, 4, 0, 4, 0, 1.8)
piece('feather', 17 / 7, 0, 4, 0, 4, 3.5, 1, 2)
piece('featherIn', 0, 0, 4, 0, 4, 4, 1, 4, 0, 3.5)
// The bottom deliberately tapers differently on each side in the flat mark.
piece('left', 1, 0, 4, 0, 4, 4, 3, 4)
piece('right', 0, 0, 3, 0, 5 / 3, 4, 0, 4)
piece('baseL', 3, 0, 4, 0, 4, 2)
piece('baseR', 0, 0, 5 / 3, 0, 1, 2, 0, 2)

export class Sheet {
  constructor(w, h, name) {
    Object.assign(this, { w, h, name, draws: [] })
    this.used = new Set()
  }
  put(x, y, key, ink = 'egg', layer = 1, turn = 0, flip = false, dx = 0, dy = 0) {
    const k = [x, y, layer].join('/')
    if (
      this.used.has(k) ||
      x < 0 ||
      y < 0 ||
      x >= this.w ||
      y >= this.h ||
      !pieces[key] ||
      !(ink in palette) ||
      layer < 1 ||
      layer > 4
    )
      throw Error('Check ' + k + ': ' + key)
    this.used.add(k)
    this.draws.push({ x, y, key, ink, layer, turn, flip, dx, dy })
  }
  add(other, ox, oy) {
    for (const d of other.draws)
      this.put(d.x + ox, d.y + oy, d.key, d.ink, d.layer, d.turn, d.flip, d.dx, d.dy)
  }
}
// x0,y0 denote the top left of the eight-cell drawing. One row of
// breathing room surrounds the drawing in the exported 10 x 10 project.
export function chicken() {
  const a = new Sheet(10, 10, 'BAWK-chicken')
  const put = (x, y, ...args) => a.put(x + 1, y + 1, ...args)
  const both = (x, y, k, c = 'egg', l = 1, t = 0) => {
    put(x, y, k, c, l, t)
    put(7 - x, y, k, c, l, t, true)
  }
  // Layer 1. Set the left contour, mirror it, then fill the middle.
  both(2, 2, 'neck')
  both(3, 2, 'slab', 'egg', 1, 1)
  both(1, 3, 'shoulder')
  both(2, 3, 'shoulderIn')
  both(0, 4, 'wing')
  both(1, 4, 'wingIn')
  both(0, 5, 'feather')
  both(1, 5, 'featherIn')
  put(1, 6, 'left')
  put(6, 6, 'right')
  put(1, 7, 'baseL')
  put(6, 7, 'baseR')
  for (let row = 3; row <= 6; row++) {
    both(3, row, 'block')
    if (row > 3) both(2, row, 'block')
  }
  both(2, 7, 'half')
  both(3, 7, 'half')
  // Layer 2. Comb. The small and large cuts are different on purpose.
  put(3, 0, 'tip', 'red', 2, 0, false, 1, 0)
  put(4, 0, 'corner', 'red', 2)
  put(3, 1, 'slab', 'red', 2)
  put(4, 1, 'chamfer', 'red', 2)
  both(3, 2, 'strip', 'red', 2)
  // Layer 3. Five units wide on both sides. No highlights.
  both(2, 4, 'half', 'black', 3)
  both(3, 4, 'quarter', 'black', 3)
  // Layer 4. One triangle, reflected and turned to make the entire bill.
  both(3, 4, 'ear', 'orange', 4)
  put(3, 5, 'ear', 'orange', 4, 2, true)
  put(4, 5, 'ear', 'orange', 4, 2)
  return a
}
export function vertices(d) {
  return pieces[d.key].map(([x, y]) => {
    for (let i = 0; i < d.turn; i++) [x, y] = [em - y, x]
    if (d.flip) x = em - x
    return [d.x * em + x + Math.round(d.dx * unit), d.y * em + y + Math.round(d.dy * unit)]
  })
}
