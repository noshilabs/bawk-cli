import {
  write,
  fill,
  widthOf,
  wrap,
  truncate,
  wrapTextRows,
  textRowOf,
  drawMeter,
  drawSparkline,
} from '../vendor/tui.mjs'
import { brand, base } from './brand.mjs'
import { releases, title, chain, description, size, status, flight } from './store.mjs'

const gold = '#ffc260',
  white = '#faf8f2',
  body = '#e3e3e6',
  sub = '#b6b7c0',
  muted = '#9799a4',
  faint = '#48484e'
const mint = '#77deac',
  tint = '#232327',
  selected = '#392817',
  error = '#ff9880'
const spinner = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'
const commands = [
  ['/model', 'Switch models'],
  ['/info', 'Model details and inference'],
  ['/tokens', 'Explore token probabilities'],
  ['/clear', 'Clear this conversation'],
  ['/help', 'Keyboard shortcuts'],
  ['/exit', 'Close BAWK'],
]
export function suggestions({ editor, screen }) {
  if (screen !== 'chat' || !/^\/[a-z]*$/.test(editor.value)) return []
  return commands.filter(([cmd]) => cmd !== editor.value && cmd.startsWith(editor.value))
}
const elapsed = (ms) => (ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toFixed(2) + ' s')
const rate = (r) => {
  const speed = (1000 * r.tokens) / Math.max(1, r.ms)
  return (speed < 0.1 ? '<0.1' : speed < 10 ? speed.toFixed(1) : Math.round(speed)) + ' tok/s'
}
function transcript(turns, live, width, spin) {
  const log = []
  const add = (tag, text, color, kind, stats) => {
    for (const line of wrap(text, width)) {
      log.push({ tag, line, color, kind, stats })
      tag = ''
      stats = undefined
    }
  }
  function turn(t, busy) {
    if (log.length) log.push(null)
    add('❯', t.q, white, 'user')
    log.push(null)
    if (busy && !t.text) {
      add(spin, 'Running locally…', gold)
      return
    }
    add('✳', t.text + (busy ? '▎' : ''), body)
    if (!t.tokens) return
    const detail = [t.tokens + (t.tokens === 1 ? ' token' : ' tokens'), elapsed(t.ms)]
    if (t.samples && width > 38) detail.push(rate(t))
    if (width > 31) detail.push('CPU')
    if (t.reason === 'length') detail.push('limit reached')
    add('', detail.join(' · '), muted, 'stats', t.samples)
    if (t.dropped)
      add(
        '',
        t.dropped +
          (t.dropped === 1 ? ' earlier turn' : ' earlier turns') +
          ' outside model context',
        muted,
      )
  }
  for (const t of turns) turn(t, false)
  if (live) turn(live, true)
  return log
}
function details(model, last) {
  const lines = [
    title(model) + ' · ' + chain(model) + ' mainnet · ' + size(model),
    description(model) + ' · CPU inference',
    '',
    model.source.inscription
      ? 'Inscription  ' + model.source.inscription
      : 'Litecoin     3,000 data + 48 repair fragments',
    'SHA-256      ' + model.weights.sha256,
    '',
    '✓ Weights verified locally',
  ]
  if (last) {
    lines.push('')
    lines.push(
      'Last reply   ' +
        last.tokens +
        ' tokens · ' +
        elapsed(last.ms) +
        (last.samples ? ' · ' + rate(last) : ''),
    )
    if (last.firstTokenMs !== undefined) lines.push('First token  ' + elapsed(last.firstTokenMs))
  }
  return lines
}
const help = [
  ...commands.map(([cmd, desc]) => cmd.padEnd(14) + desc),
  'Shift+Enter   Insert a line break',
  'PgUp / PgDn   Scroll chat',
  'Esc           Back or cancel reply',
  'Ctrl+C        Cancel or exit at empty prompt',
  '//            Send a literal leading slash',
]

export function draw(frame, s) {
  const { cells, styles } = frame,
    { rows: H, columns: W } = cells
  const { screen, turns, editor, model, job, notice, choice, motion, mono } = s
  const left = Math.max(1, Math.floor((W - Math.min(W - (W < 65 ? 4 : 6), 104)) / 2)),
    span = W - left * 2
  fill(cells, frame.rect, styles.style({ fg: white, bg: base }))
  function put(x, y, text, fg = white, bg = base, bold = false) {
    if (y >= 0 && y < H && x >= 0 && x < span)
      write(cells, left + x, y, truncate(text, span - x), styles.style({ fg, bg, bold }))
  }
  const right = (y, text, fg = sub, bg = base) => put(span - 1 - widthOf(text), y, text, fg, bg)
  const bar = (y, bg) =>
    fill(cells, { x: left, y, columns: span, rows: 1 }, styles.style({ bg, fg: white }))
  const rule = (y, col = faint) => put(0, y, '─'.repeat(span), col)
  const meter = (x, y, w, p) =>
    drawMeter(frame, { x: left + x, y, columns: w, rows: 1 }, p, {
      style: { fg: gold, bg: base },
      track: { fg: faint, bg: base },
    })
  if (W < 38 || H < 14) {
    put(0, 1, 'BAWK · Enlarge the terminal', gold)
    put(0, 3, 'Minimum 38 × 14   Ctrl+D exits', sub)
    return
  }
  const spin = motion ? spinner[Math.floor(frame.time / 83) % spinner.length] : '•'
  const live = job?.kind === 'generating' ? job : null,
    loading = job?.kind === 'loading'
  const big =
    W >= 78 && H >= 23 && !mono && (screen !== 'chat' || (!turns.length && !live) || H >= 27)
  const top = H >= 26 ? 1 : 0
  const pulse = (performance.now() - s.pulse) / 1000
  let wake = job ? 75 : undefined
  if (big) {
    brand(frame, top, { busy: !!job, pulse, motion })
    if (motion && !job) {
      const t = frame.time % 4200
      wake = pulse < 0.31 ? 60 : Math.max(20, (t < 4020 ? 4020 : 4200) - t)
    }
  } else {
    put(1, 1, mono ? 'BAWK' : '✳ BAWK', gold, base, true)
    if (span > 39) put(10, 1, 'Private chat', sub)
    right(1, '● Local only', mint)
    rule(2)
  }
  const start = big ? top + 10 : 4
  const foot = H - 2,
    bottom = foot - 2
  function local() {
    if (!big) return
    right(foot, 'Local only', body)
    put(span - 13, foot, '●', mint)
  }
  function footer() {
    const m = job?.next || model
    put(1, foot, title(m), gold, base, true)
    put(title(m).length + 1, foot, ' · ' + chain(m), sub)
    if (span >= 63) {
      put(Math.floor(span / 2) - 7, foot, '/model', white)
      put(Math.floor(span / 2), foot, 'switch', sub)
    } else right(foot, '/model', sub)
    local()
  }
  if (screen !== 'chat') {
    const y = start,
      heading = {
        models: 'Select a model',
        help: 'Shortcuts',
        info: 'Model details',
        tokens: 'Token probabilities',
      }[screen]
    put(1, y, heading, white, base, true)
    put(heading.length + 3, y, '─'.repeat(span - heading.length - 3), faint)
    if (screen === 'tokens') {
      const trace = turns.at(-1).trace,
        item = trace[choice],
        space = bottom - y
      const label = (t) =>
        t.token.includes('\ufffd') ? '#' + t.id : t.token.replace(/\n/g, '↵').trim() || '␠'
      const pct = (p) => (p < 0.0005 ? '<0.1%' : (p * 100).toFixed(1) + '%')
      const token = 'Token ' + (choice + 1) + ' of ' + trace.length
      put(1, y + 1, token, sub)
      if (span > 48) right(y + 1, title(model) + ' · greedy decoding', sub)
      const roomy = space >= 9
      if (roomy) {
        // Show a window around this token. Leading whitespace and line breaks
        // are represented by separators, and incomplete UTF-8 pieces by ID.
        const middle = Math.floor((span - widthOf(label(item))) / 2)
        let x = Math.max(1, middle),
          end = x + widthOf(label(item)) + 3
        for (let i = choice - 1; i >= 0; i--) {
          const word = label(trace[i])
          x -= widthOf(word) + 1
          if (x < 1) break
          put(x, y + 3, word, sub)
        }
        put(Math.max(1, middle), y + 3, ' ' + label(item) + ' ', gold, selected, true)
        for (let i = choice + 1; i < trace.length; i++) {
          const word = label(trace[i])
          if (end + widthOf(word) >= span) break
          put(end, y + 3, word, sub)
          end += widthOf(word) + 1
        }
      }
      const pos = roomy ? y + 5 : y + 2
      const x = span >= 64 ? 23 : Math.floor(span * 0.4)
      const stride = space >= 13 ? 2 : 1
      const count = Math.min(item.choices.length, Math.ceil((bottom - pos) / stride))
      item.choices.slice(0, count).forEach((t, i) => {
        const hot = t.id === item.id,
          row = pos + i * stride
        if (hot) put(1, row, '✓', mint)
        put(4, row, truncate(label(t), x - 5), hot ? gold : body, base, hot)
        const p = t.prob
        drawMeter(frame, { x: left + x, y: row, columns: span - x - 10, rows: 1 }, p, {
          style: { fg: hot ? gold : '#8f919b', bg: base },
          track: { fg: '#343438', bg: base },
        })
        right(row, pct(p), hot ? gold : body)
      })
      const note = pos + (count - 1) * stride + 2
      if (note < bottom)
        put(
          1,
          note,
          span > 61
            ? '✓ Chosen token   ·   Probabilities use the full vocabulary.'
            : '✓ Chosen token',
          muted,
        )
      put(1, foot, '← → step   esc back', body)
    } else if (screen === 'models') {
      const tight = bottom - y < 2 * releases.length + 5
      releases.forEach((m, i) => {
        const hot = choice === i,
          row = y + (tight ? 1 + i : 2 + i * 2),
          bg = hot ? selected : base
        if (hot) {
          bar(row, bg)
          put(1, row, '❯', gold, bg)
        }
        put(4, row, title(m) + (m === model ? ' ✓' : ''), hot ? gold : white, bg, true)
        put(Math.max(14, Math.floor(span * 0.29)), row, chain(m), hot ? white : sub, bg)
        if (span > 46) put(Math.floor(span * 0.59), row, size(m), hot ? white : sub, bg)
        right(row, status(m), hot ? gold : sub, bg)
      })
      const m = releases[choice],
        found = status(m)
      const hint = y + (tight ? 1 + releases.length : 2 + 2 * releases.length)
      if (hint < bottom)
        put(4, hint, m !== flight ? description(m) : 'Flight · 420,690 parameters', sub)
      const setup = found === 'Missing' || found === 'Invalid'
      let note = 'Switching starts a new chat.'
      if (setup)
        note =
          m !== flight
            ? found === 'Missing'
              ? 'Run bawk pull ' + m.alias
              : 'Check bawk verify ' + m.alias
            : 'Restore the BAWK package.'
      if (hint + 1 < bottom) put(4, Math.min(hint + 2, bottom - 1), note, setup ? gold : muted)
      else if (setup) put(4, hint, note, gold)
      put(
        1,
        foot,
        span < 38 ? '↑↓ move   enter pick   esc back' : '↑↓ move   enter select   esc back',
        body,
      )
    } else {
      const last = turns.at(-1)
      const context = screen === 'info' && last?.inputTokens
      const content = screen === 'help' ? help : details(model, last)
      const lines = content.flatMap((line) => (line ? wrap(line, span - 2) : ['']))
      if (context) lines.push(null)
      const space = bottom - y - 1
      s.overflow = Math.max(0, lines.length - space)
      s.scroll = Math.min(s.scroll, s.overflow)
      lines.slice(s.scroll, s.scroll + space).forEach((line, i) => {
        const row = y + i + 1
        if (line !== null) {
          put(1, row, line, line.startsWith('✓') ? mint : body)
          return
        }
        const used = last.inputTokens + last.tokens
        put(1, row, 'Context      ' + used + ' / 1,024', sub)
        if (span > 46) meter(29, row, span - 31, used / 1024)
      })
      put(1, foot, s.overflow ? '↑↓ scroll   esc back' : 'esc  back', body)
    }
    rule(bottom)
    local()
    return wake
  }
  if (loading) {
    const y = start + 1,
      m = job.next
    put(1, y, spin + '  ' + job.label, gold)
    if (span >= 57)
      right(y, 'SHA-256  ' + m.weights.sha256.slice(0, 8) + '…' + m.weights.sha256.slice(-8))
    put(4, y + 1, description(m), sub)
    const row = Math.min(y + 3, bottom - 1)
    if (job.label.startsWith('Loading')) {
      put(4, row, '✓ Weights verified locally', mint)
    } else {
      meter(4, row, span - 13, job.fraction)
      right(row, Math.floor(job.fraction * 100) + '%', body)
    }
    if (row + 2 < bottom) put(4, row + 2, 'esc to cancel', muted)
    rule(bottom)
    footer()
    return wake
  }
  s.inputWidth = span - 7
  const rows = wrapTextRows(editor.value, s.inputWidth)
  const cursor = textRowOf(rows, editor.cursor)
  const first = Math.max(0, cursor - 2),
    visible = rows.slice(first, first + 3)
  const promptTop = bottom - 1 - visible.length
  const matches = suggestions(s)
  const notes = notice ? wrap(notice, span - 2).slice(0, Math.max(1, promptTop - start)) : []
  const nRows = Math.max(1, promptTop - start - 1 - notes.length)
  const log = transcript(turns, live, span - 6, spin)
  s.overflow = Math.max(0, log.length - nRows)
  s.scroll = Math.min(s.scroll, s.overflow)
  if (matches.length) {
    const count = Math.min(nRows, matches.length),
      offset = Math.max(0, choice - count + 1)
    matches.slice(offset, offset + count).forEach(([cmd, desc], i) => {
      const y = promptTop - count - 1 + i,
        hot = choice === i + offset,
        bg = hot ? selected : base
      if (hot) {
        bar(y, bg)
        put(1, y, '❯', gold, bg)
      }
      put(4, y, cmd, hot ? gold : white, bg, true)
      put(14, y, desc, hot ? white : sub, bg)
    })
  } else if (!log.length && !notice) {
    const y = start + Math.max(0, Math.floor((nRows - 4) / 2))
    put(1, y, '✓', mint)
    put(4, y, title(model) + ' ready', white, base, true)
    if (nRows >= 2) put(4, y + 1, description(model) + ' · ' + size(model), sub)
    if (nRows >= 4)
      put(
        4,
        y + 3,
        model !== flight
          ? 'Type / for commands.'
          : span > 61
            ? 'Up to 31 words per prompt. Try /model for longer chats.'
            : 'Up to 31 words per prompt.',
        muted,
      )
  } else {
    const from = s.overflow - s.scroll
    log.slice(from, from + nRows).forEach((item, i) => {
      if (!item) return
      const y = start + i,
        bg = item.kind === 'user' ? tint : base
      if (bg !== base) bar(y, bg)
      put(1, y, item.tag, item.kind === 'user' ? sub : gold, bg)
      put(4, y, item.line, item.color, bg)
      if (item.stats?.length >= 5 && span > widthOf(item.line) + 36 && !mono) {
        const times = item.stats.slice(1).slice(-14)
        const min = Math.min(...times),
          max = Math.max(...times)
        const margin = Math.max((max - min) * 0.12, 0.1)
        put(span - 27, y, 'Token time', muted)
        drawSparkline(frame, { x: left + span - 15, y, columns: 14, rows: 1 }, times, {
          // Leave one block of height for the fastest sample.
          min: min - 1.75 * margin,
          max: max + margin,
          style: { fg: '#c79f6a', bg: base },
        })
      }
    })
  }
  notes.forEach((line, i) =>
    put(1, promptTop - notes.length + i, line, notice === 'Reply cancelled.' ? sub : error),
  )
  rule(promptTop, editor.value ? '#906e44' : faint)
  rule(bottom, editor.value ? '#906e44' : faint)
  put(1, promptTop + 1, '❯', gold)
  if (live) put(4, promptTop + 1, 'esc to cancel', sub)
  else {
    if (!editor.value) put(5, promptTop + 1, 'Ask ' + title(model) + ' anything…', muted)
    visible.forEach((row, i) =>
      put(
        4,
        promptTop + 1 + i,
        editor.value.slice(row.start, row.end),
        editor.value.startsWith('/') ? gold : white,
      ),
    )
    const index = rows[cursor].start
    frame.cursor = {
      x: left + 4 + widthOf(editor.value.slice(index, editor.cursor)),
      y: promptTop + 1 + cursor - first,
      shape: 'bar',
      blink: true,
    }
  }
  footer()
  if (s.scroll) put(span - 18, promptTop, ' ↓ ' + s.scroll + ' rows below ', gold)
  return wake
}
