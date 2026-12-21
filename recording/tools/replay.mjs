// Replay the original PTY bytes through xterm.js. Nothing is generated here.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
const dir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
process.chdir(dir)
mkdirSync('work', { recursive: true })
const xterm = process.env.XTERM || resolve('tools/node_modules/@xterm/xterm')
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright-core')
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  channel: process.env.CHROME ? undefined : 'chrome',
  headless: true,
  args: [
    '--disable-background-networking',
    '--disable-sync',
    '--disable-component-update',
    '--no-first-run',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-extensions',
    '--disable-default-apps',
  ],
})
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, offline: true })
  await page.route('**/*', (route) => route.abort())
  const [header, ...events] = readFileSync('BAWK-live.cast', 'utf8')
    .trimEnd()
    .split('\n')
    .map((l) => JSON.parse(l))
  await page.setContent('<!DOCTYPE html><html><head></head><body><div id="screen"></div></body></html>')
  await page.addStyleTag({ path: xterm + '/css/xterm.css' })
  await page.addStyleTag({
    content:
      '@font-face{font-family:Geist;src:url(data:font/woff2;base64,' +
      readFileSync('geist-mono.woff2').toString('base64') +
      ')}body{background:#101012;margin:0;width:1920px;height:1080px;position:relative;overflow:hidden}.xterm-viewport{overflow:hidden!important}#screen{position:absolute;top:50%;left:50%;width:fit-content}.xterm .xterm-scrollable-element>.scrollbar{display:none;}',
  })
  await page.addScriptTag({ path: xterm + '/lib/xterm.js' })
  await page.addScriptTag({ path: xterm + '/../addon-webgl/lib/addon-webgl.js' })
  console.log(
    await page.evaluate(async (h) => {
      await document.fonts.load('28px Geist')
      window.term = new Terminal({
        cols: h.width,
        rows: h.height,
        allowProposedApi: true,
        fontFamily: 'Geist, Menlo, monospace',
        fontSize: 28,
        letterSpacing: 0,
        lineHeight: 1,
        fontWeight: '400',
        fontWeightBold: '700',
        cursorStyle: 'bar',
        cursorBlink: false,
        theme: { background: '#101012', foreground: '#f4f3ed', cursor: '#ffc260' },
        scrollback: 100,
        minimumContrastRatio: 1,
        convertEol: false,
      })
      term.open(document.querySelector('#screen'))
      term.loadAddon(new WebglAddon.WebglAddon(true))
      term.focus()
      await document.fonts.ready
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const el = document.querySelector('.xterm-screen')
      const dim = el.getBoundingClientRect()
      document.querySelector('#screen').style.transform =
        'translate(-50%,-50%) scale(' + Math.min(1850 / dim.width, 1024 / dim.height) + ')'
      const box = document.querySelector('#screen').getBoundingClientRect()
      if (box.top < 10 || box.bottom > 1070 || box.left < 10 || box.right > 1910)
        throw Error('Terminal is clipped')
      return [box.x, box.y, box.width, box.height]
    }, header),
  )
  const steps = process.argv.includes('--proofs')
    ? [0.89, 2.58, 5.3, 9.5, 13.81, 17.13, 18.94, 20.52, 25.53, 28.18, 34.5, 38.5, 42.8]
    : null
  const fps = 30
  let event = 0,
    buf,
    ff,
    frames = steps?.length ?? Math.ceil(header.duration * fps)
  if (!steps)
    ff = spawn(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        String(fps),
        '-vcodec',
        'png',
        '-i',
        '-',
        '-vf',
        'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
        '-c:v',
        'libx264',
        '-threads',
        '4',
        '-preset',
        'veryfast',
        '-crf',
        '13',
        '-colorspace',
        'bt709',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-color_range',
        'tv',
        '-movflags',
        'faststart',
        'work/terminal.mp4',
      ],
      { stdio: ['pipe', 'inherit', 'inherit'] },
    )
  for (let i = 0; i < frames; i++) {
    let time = steps?.[i] ?? i / fps,
      data = ''
    while (event < events.length && events[event][0] <= time) data += events[event++][2]
    const paint = data.replace(/\x1b\[\?2026h\x1b\[\?25l(?:\x1b\[\?25h)?\x1b\[\?2026l/g, '')
    if (paint.length || !buf || steps) {
      const snapshot = await page.evaluate(
        async ([chunk, log]) => {
          if (chunk) await new Promise((r) => term.write(chunk, r))
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
          if (log)
            return Array.from(
              { length: term.rows },
              (_, i) => term.buffer.active.getLine(i)?.translateToString(true) || '',
            ).join('\n')
        },
        [data, !!steps],
      )
      buf = await page.screenshot({ type: 'png', animations: 'disabled' })
      if (steps) {
        writeFileSync('work/shot' + i + '.png', buf)
        writeFileSync('work/shot' + i + '.txt', snapshot)
      }
    }
    if (!steps && [285, 514, 1035, 1155, 1284].includes(i)) writeFileSync('work/film-' + i + '.png', buf)
    if (ff && !ff.stdin.write(buf)) await once(ff.stdin, 'drain')
  }
  if (ff) {
    ff.stdin.end()
    const [status] = await once(ff, 'close')
    if (status) throw Error('Encoder failed')
  }
  console.log('Replayed', event, 'events into', frames, 'frames')
} finally {
  await browser.close()
}
