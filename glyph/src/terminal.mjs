// A text-only fallback for fixed-size terminals. One cell can carry four
// quadrants with two inks. No private-use glyphs or installed fonts.
import { unit, vertices, palette } from './tiles.mjs'
export const quadrants = Array.from(' ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█')
function inside(poly, x, y) {
  let on = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = poly[j],
      [c, d] = poly[i]
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) on = !on
  }
  return on
}
function cell(values) {
  const colors = [...new Set(values)].filter(Boolean)
  if (!colors.length) return null
  // The boundary of the crest sometimes shares a cell with the shoulder.
  // Resolve the outside quarter-cell in favour of the crest at this scale.
  if (colors.includes(palette.egg) && colors.includes(palette.red) && values.includes(''))
    values = values.map((c) => c || palette.red)
  if (colors.length > 2 || (colors.length > 1 && values.includes('')))
    throw Error('Cell exceeds two inks ' + values.join())
  const fg = colors[0],
    bg = colors[1] || ''
  const mask = values.reduce((n, c, i) => n | (c === fg ? 1 << i : 0), 0)
  return [quadrants[mask], fg, bg]
}
export function terminal(sheet, { rows = sheet.h === 10 ? 9 : 7, cols = sheet.w * 2 } = {}) {
  const ink = sheet.draws
    .slice()
    .sort((a, b) => b.layer - a.layer)
    .map((d) => ({ poly: vertices(d), color: palette[d.ink] }))
  const sx = (sheet.w * 4) / cols / 2,
    sy = sx * 2,
    top = (sheet.h * 4 - 2 * rows * sy) / 2
  const get = (x, y) => {
    // At nine rows the tip of the beak lands exactly between samples.
    // Hand-hint its three scanlines so the small bird still has a diamond.
    if (sheet.h === 10 && rows === 9 && cols === sheet.w * 2 && x >= 16 && x < 24 && y >= 10 && y <= 12) {
      return y === 11 || (x >= 18 && x <= 21) ? palette.orange : palette.egg
    }
    const p = (x + 0.5) * sx * unit,
      q = (top + (y + 0.5) * sy) * unit
    return ink.find((obj) => inside(obj.poly, p, q))?.color || ''
  }
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => {
      const x = 2 * c,
        y = 2 * r
      return cell([get(x, y), get(x + 1, y), get(x, y + 1), get(x + 1, y + 1)])
    }),
  )
}
