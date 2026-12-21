import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createStyles, createCells, rowText } from 'tui'
import { brand, base } from '../src/brand.mjs'
import { lockup } from '../glyph/src/type.mjs'
import { terminal } from '../glyph/src/terminal.mjs'

const data = terminal(lockup())
const rgb = (c) => Number.parseInt(c.slice(1), 16)
const render = (width, time, options) => {
  const frame = { time, cells: createCells(width, 20), styles: createStyles() }
  brand(frame, 1, options)
  return frame
}
test('the CLI has the same 76-column glyphs and RGB colors as the approved BAWK lockup', () => {
  for (const width of [78, 79, 80, 104, 141]) {
    const { cells, styles } = render(width, 4150, { motion: false, busy: true, pulse: 0.2 })
    const left = Math.floor((width - 76) / 2)
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < width; x++) {
        const pos = (y + 1) * width + x
        const item = data[y][x - left],
          style = cells.styles[pos]
        assert.equal(String.fromCodePoint(cells.chars[pos] || 32), item?.[0] || ' ')
        if (item) {
          assert.equal(styles.foregrounds[style] & 0xffffff, rgb(item[1]))
          assert.equal(styles.backgrounds[style] & 0xffffff, rgb(item[2] || base))
        }
      }
    assert.equal(rowText(cells, 9).trim(), 'Private chat with onchain models')
  }
})
test('the chicken blinks and moves without disturbing the lettering or the prompt', () => {
  const still = render(80, 900, {}),
    blink = render(80, 4100, {}),
    hop = render(80, 230, { pulse: 0.2 })
  assert.notEqual(rowText(still.cells, 5), rowText(blink.cells, 5))
  assert.notEqual(rowText(still.cells, 1), rowText(hop.cells, 1))
  for (const f of [blink, hop]) {
    for (let y = 0; y < 10; y++)
      assert.equal(rowText(still.cells, y).slice(22), rowText(f.cells, y).slice(22))
    assert.equal(rowText(f.cells, 10).trim(), '')
  }
})
