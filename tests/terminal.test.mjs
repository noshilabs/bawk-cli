import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { createTestApp, widthOf } from 'tui'
import { startSession } from '../src/terminal.mjs'
import { flight, flock, Failure } from '../src/store.mjs'
import { load } from '../src/models.mjs'

async function screen(t, open = load) {
  const color = process.env.NO_COLOR
  delete process.env.NO_COLOR
  const session = await startSession(flight, {
    open,
    driver: (options) => createTestApp({ ...options, columns: 104, rows: 32 }),
  })
  if (color !== undefined) process.env.NO_COLOR = color
  t.after(session.dispose)
  const { app } = session
  const send = async (text) => {
    if (text) app.type(text)
    app.press('enter')
    for (let attempt = 0; attempt < 400 && !session.ready(); attempt++) await delay(10)
    assert(session.ready(), 'The turn should settle')
    app.settle()
  }
  return { app, send, text: () => app.screen().join('\n') }
}
test('Vercel TUI handles resizing, slash navigation, paste, multiple lines and clear', async (t) => {
  const { app, send, text } = await screen(t)
  for (const [width, height] of [
    [38, 14],
    [50, 16],
    [63, 20],
    [78, 23],
    [80, 24],
    [100, 30],
    [115, 42],
  ]) {
    app.resize(width, height)
    assert.match(text(), /Flight ready/)
    assert.match(text(), /Local only/)
    assert(app.screen().every((row) => widthOf(row) <= width))
    app.type('/')
    assert.match(text(), /Switch models/)
    app.press('tab')
    await send('')
    assert.match(text(), /Select a model/)
    assert.match(text(), /Flight ✓/)
    app.press('up')
    assert.match(text(), /❯  Qwen 2B/)
    app.press('down')
    app.press('down')
    assert.match(text(), /❯  Flock/)
    app.press('escape')
  }
  app.resize(24, 11)
  assert.match(text(), /Enlarge/)
  app.resize(90, 28)
  app.input('\x1b[200~Hello\r\nhow are you?\x1b[201~')
  assert.match(text(), /Hello[\s\S]*how are you\?/)
  app.press('escape')
  app.type('Who')
  app.press('shift+enter')
  await send('are you?')
  assert.match(text(), /i am bawk/)
  await send('/clear')
  assert.doesNotMatch(text(), /Who|i am bawk/)
  assert.deepEqual(app.copied(), [])
})
test('a failed model switch leaves the current engine and its chat intact', async (t) => {
  const { app, send, text } = await screen(t, (m) => {
    if (m === flock) throw new Failure('Flock is missing.', 3)
    return load(m)
  })
  await send('Who are you?')
  await send('/model flock')
  assert.match(text(), /Flock is missing/)
  assert.match(text(), /i am bawk/)
  assert.match(text(), /Ask Flight/)
  app.press('escape')
  await send('/info')
  assert.match(text(), /Weights verified locally/)
  app.press('escape')
  assert.match(text(), /i am bawk/)
})
test('old turns are scrollable and long drafts wrap without breaking graphemes', async (t) => {
  const { app, send, text } = await screen(t)
  app.resize(52, 17)
  await send('Who are you?')
  await send('How many parameters do you have?')
  assert.match(text(), /one brain cell/)
  app.press('pageup')
  assert.match(text(), /Who are you/)
  app.press('pagedown')
  app.type('a'.repeat(110))
  app.input('🌙')
  app.press('backspace')
  assert(!text().includes('\ufffd'))
  app.press('escape')
  app.input('\x1b[200~' + 'x'.repeat(8200) + '\x1b[201~')
  assert.match(text(), /8 KiB/)
})
test(
  'an interrupted Flock turn releases the process, can restart, and stays out of history',
  { skip: !process.env.BAWK_TEST_FLOCK },
  async (t) => {
    const { app, send, text } = await screen(t)
    await send('Who are you?')
    await send('/model flock')
    assert.doesNotMatch(text(), /i am bawk/)
    app.type('Write a long story about a flock.')
    app.press('enter')
    await delay(100)
    app.press('ctrl+c')
    await t.waitFor(() => assert(text().includes('Reply cancelled.')), { timeout: 5000 })
    assert.doesNotMatch(text(), /long story/)
    await send('Write three lines about a moonlit hen.')
    assert.match(text(), /Token time/)
    await send('/info')
    assert.match(text(), /First token/)
    assert.match(text(), /Context/)
    app.press('escape')
    await send('/model flight')
    assert.match(text(), /Flight ready/)
    assert.doesNotMatch(text(), /moonlit hen/)
  },
)

test('Flight token inspector shows full-vocabulary probabilities for the chosen token and steps both ways', async (t) => {
  const { app, send, text } = await screen(t)
  await send('/tokens')
  assert.match(text(), /Ask a question first/)
  await send('Who are you?')
  await send('/tokens')
  assert.match(text(), /Token 6 of 13/)
  assert.match(text(), /study.*39\.0%/)
  assert.match(text(), /chase.*31\.7%/)
  app.press('right')
  assert.match(text(), /Token 7 of 13/)
  app.press('left')
  app.press('home')
  assert.match(text(), /Token 1 of 13/)
  app.resize(38, 14)
  app.press('end')
  assert.match(text(), /Token 13 of 13/)
  app.press('escape')
  await send('/clear')
  await send('/tokens')
  assert.doesNotMatch(text(), /study|chase|Token probabilities/)
})
