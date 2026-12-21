// The first 20 columns contain the chicken. The rest is the BAWK wordmark.
import { setCell, write } from '../vendor/tui.mjs'
import { inks, rows } from './mark.mjs'
export const base = '#101012'
export function brand(frame, top, { busy = false, pulse = 1, motion = true } = {}) {
  const { cells, styles, time } = frame
  const origin = Math.floor((cells.columns - 76) / 2)
  const paint = inks.map(([fg, bg]) => styles.style({ fg, bg: bg || base }))
  const blink = motion && time % 4200 >= 4020
  const hop = motion && ((pulse >= 0.12 && pulse < 0.3) || (busy && Math.floor(time / 260) % 2 === 1))
  for (let y = 1; y < rows.length - 1; y++) {
    for (const [left, ink, text] of rows[y]) {
      const row = top + y - (hop && left < 20 ? 1 : 0)
      for (let i = 0; i < text.length; i++) {
        // Briefly narrow the two black bars. Keep the flat mark intact at rest.
        const ch = blink && ink === 3 ? 0x2587 : text.charCodeAt(i)
        setCell(cells, origin + left + i, row, ch, paint[ink])
      }
    }
  }
  write(
    cells,
    origin + 32,
    top + 8,
    'Private chat with onchain models',
    styles.style({ fg: '#b6b7c0', bg: base }),
  )
}
