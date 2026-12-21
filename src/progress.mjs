// stderr only. Render in place without starting an interactive app, switching
// screens, reading stdin or hiding the cursor. Plain pipes and JSON stay clean.
import { inks, rows } from './mark.mjs'
import { flight, title, qwen } from './store.mjs'

const esc = '\x1b['
const rgb = (s, n = 38) =>
  esc +
  n +
  ';2;' +
  s
    .slice(1)
    .match(/../g)
    .map((x) => parseInt(x, 16))
    .join(';') +
  'm'
const number = (n) => n.toLocaleString('en-US')
const time = (ms) =>
  Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0')
const clamp = (r) => Math.max(0, Math.min(1, r))
const noop = () => {}
noop.stop = noop

function chicken(motion, t) {
  const blink = motion && t % 4200 > 4020
  return rows.slice(1, 8).map((line) => {
    let x = 2,
      s = ''
    for (const [left, ink, text] of line) {
      if (left >= 20) break
      const [fg, bg] = inks[ink]
      s +=
        ' '.repeat(left - x) +
        rgb(fg) +
        (bg ? rgb(bg, 48) : '') +
        (blink && ink === 3 ? '▇'.repeat(text.length) : text) +
        esc +
        '0m'
      x = left + text.length
    }
    return s + ' '.repeat(19 - x)
  })
}

export function progressPrinter(
  json,
  model,
  { stream = process.stderr, env = process.env, now = Date.now, resume = false } = {},
) {
  if (json || !stream.isTTY || model === flight) return noop
  const start = now(),
    mono = !!env.NO_COLOR || env.TERM === 'dumb',
    motion = !mono && env.BAWK_MOTION !== '0'
  const ink = (text, hex) => (mono ? text : rgb(hex) + text + esc + '0m')
  const gold = (s) => ink(s, '#f39122'),
    white = (s) => ink(s, '#ffefd1'),
    grey = (s) => ink(s, '#acacb8')
  let label = '',
    ratio = 0,
    info = {},
    retry,
    startPoint,
    painted = 0,
    previous = '',
    last = -Infinity,
    timer,
    stopped = false
  function draw() {
    const at = now(),
      t = at - start
    const width = Math.max(1, (stream.columns || 80) - 1),
      height = stream.rows || 24
    const art = !mono && width >= 54 && height >= 9
    const left = art ? chicken(motion, t) : null
    const w = Math.min(58, width - (art ? 19 : 2))
    const percent = Math.floor(ratio * 100) + '%'
    const wait = retry && retry.until > at ? retry : null
    const remain = wait ? Math.ceil((wait.until - at) / 1000) : 0
    const done = label === 'Verified'
    const status = wait
      ? 'Retry ' + wait.attempt + '/' + wait.max + ' · ' + wait.reason + ' · ' + remain + 's'
      : label
    const busy = label.startsWith('Loading') || label.startsWith('Connecting')
    let output
    if (mono || w < 33 || height < 8) {
      const msg = title(model) + '  ' + (busy ? '' : percent + '  ') + status
      output = [msg.slice(0, width).padEnd(Math.min(width, Math.max(previous.length, msg.length)))]
    } else {
      const pulse = motion ? '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'[Math.floor(t / 110) % 10] : '›'
      const barWidth = w - 6,
        filled = Math.floor(barWidth * ratio)
      let bar = gold('━'.repeat(filled)) + ink('━'.repeat(barWidth - filled), '#46464e')
      if (busy) {
        const i = motion ? Math.round(((barWidth - 4) * (1 - Math.cos(t / 510))) / 2) : 0
        bar = grey('─'.repeat(i)) + gold('━━━━') + grey('─'.repeat(barWidth - 4 - i))
      }
      let count = info.total
        ? number(info.completed) + ' / ' + number(info.total) + ' fragments'
        : info.saved
          ? number(info.saved) + ' frames verified'
          : info.bytes
            ? number(Math.floor(info.bytes / 1e6)) + ' MB'
            : ''
      if (info.repaired) count += ' · ' + info.repaired + ' repaired'
      let clock = time(t) + ' elapsed'
      if (
        info.total &&
        startPoint &&
        ratio > startPoint.r &&
        ratio < 1 &&
        at - startPoint.at >= 3500
      )
        clock +=
          ' · ~' + time(((1 - ratio) * (at - startPoint.at)) / (ratio - startPoint.r)) + ' left'
      const lines = [
        gold('BAWK') +
          grey('  /  ') +
          white(model === qwen ? 'Qwen3.5 2B Heretic' : 'Qwen3 0.6B Heretic'),
        '',
        gold((done ? '✓' : pulse) + '  ') +
          (wait ? gold(status.slice(0, w - 3)) : white(status.slice(0, w - 3))),
        bar + white((busy ? '' : percent).padStart(6)),
        grey(count.slice(0, w)),
        grey(clock.slice(0, w)),
        grey(
          done
            ? 'SHA-256  ' + model.weights.sha256.slice(0, 10) + '…' + model.weights.sha256.slice(-8)
            : resume
              ? 'Ctrl+C to pause'
              : 'Ctrl+C to cancel',
        ),
      ]
      output = lines.map((line, i) => ' ' + (art ? left[i] + ' ' : '') + line)
    }
    const next = output.join('\n')
    if (next === previous) return
    last = at
    const rewind = painted > 1 ? esc + (painted - 1) + 'A' : ''
    if (mono) stream.write('\r' + next)
    else {
      const erase = painted > output.length ? esc + '0J' : ''
      stream.write('\r' + rewind + erase + output.map((row) => esc + '2K' + row).join('\r\n'))
    }
    painted = output.length
    previous = next
  }
  const update = (stage, fraction, extra = {}) => {
    if (stopped) return
    const changed = stage !== label
    if (extra.retry) {
      const until = now() + extra.retry.ms
      if (!retry || until >= retry.until) retry = { ...extra.retry, until }
    } else {
      label = stage
      ratio = clamp(fraction ?? 0)
      info = extra
      if (extra.total && !startPoint) startPoint = { at: now(), r: ratio }
      if (ratio === 1) retry = null
    }
    if (!timer) timer = setInterval(draw, motion ? 110 : 500).unref()
    if (changed || ratio === 1 || now() - last >= 90) draw()
  }
  update.stop = (clear = false) => {
    if (stopped) return
    stopped = true
    clearInterval(timer)
    if (!painted) return
    if (clear && !mono)
      stream.write('\r' + (painted > 1 ? esc + (painted - 1) + 'A' : '') + esc + '0J')
    else stream.write('\n')
  }
  return update
}

export async function tracking(json, model, task, clear = false) {
  const progress = progressPrinter(json, model)
  try {
    return await task(progress)
  } finally {
    progress.stop(clear)
  }
}
