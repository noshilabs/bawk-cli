import { runApp, createMultilineEditing } from '../vendor/tui.mjs'
import { releases, lookup, flight, Failure } from './store.mjs'
import { clean, load } from './models.mjs'
import { tracking } from './progress.mjs'
import { draw, suggestions } from './view.mjs'

const blank = () => ({ value: '', cursor: 0, goal: -1 })
export async function startSession(initial, { driver = runApp, open = load } = {}) {
  const boot = new AbortController()
  const cancelBoot = () => boot.abort(new Failure('Cancelled.', 130))
  process.on('SIGINT', cancelBoot)
  process.on('SIGTERM', cancelBoot)
  let engine
  try {
    engine = await tracking(false, initial, (p) => open(initial, p, boot.signal, true), true)
  } finally {
    process.off('SIGINT', cancelBoot)
    process.off('SIGTERM', cancelBoot)
  }
  let app, timer
  const edit = createMultilineEditing()
  const state = {
    model: initial,
    screen: 'chat',
    choice: 0,
    editor: blank(),
    turns: [],
    job: null,
    scroll: 0,
    overflow: 0,
    inputWidth: 60,
    notice: '',
    pulse: performance.now(),
    active: true,
    mono: !!process.env.NO_COLOR,
    motion: !process.env.NO_COLOR && process.env.BAWK_MOTION !== '0',
  }
  const redraw = () => {
    if (state.active) app?.frame.redraw()
  }
  const pulse = () => (state.pulse = performance.now())
  function dismiss() {
    state.screen = 'chat'
    state.notice = ''
    state.scroll = state.choice = 0
    state.editor = blank()
  }
  function clear(release = true) {
    dismiss()
    state.turns = []
    if (release && engine?.portable) {
      engine.close()
      engine = null
      void change(state.model)
    }
    pulse()
  }
  function dispose() {
    if (!state.active) return
    state.active = false
    clearTimeout(timer)
    state.job?.abort.abort()
    state.job = null
    engine?.close()
    clear(false)
  }
  function quit() {
    dispose()
    app.stop?.()
  }
  function report(e) {
    state.notice =
      e instanceof Failure ? e.message : 'Local inference failed. Choose the model again.'
  }
  async function change(next, recover = false) {
    dismiss()
    if (next === state.model && engine) return
    const job = {
      kind: 'loading',
      next,
      abort: new AbortController(),
      label: 'Verifying weights',
      fraction: 0,
    }
    state.job = job
    redraw()
    try {
      const fresh = await open(
        next,
        (label, fraction) => {
          job.label = label
          job.fraction = fraction
          if (label.startsWith('Loading')) redraw()
        },
        job.abort.signal,
        true,
      )
      if (!state.active || job.abort.signal.aborted) {
        fresh.close()
        return
      }
      engine?.close()
      engine = fresh
      if (next !== state.model) state.turns = []
      state.model = next
      if (recover) state.notice = 'Reply cancelled.'
      pulse()
    } catch (e) {
      if (!job.abort.signal.aborted) report(e)
    } finally {
      if (state.job === job) state.job = null
      redraw()
    }
  }
  async function ask(q) {
    if (!engine) {
      state.notice = 'Model stopped. Choose it again with /model.'
      return
    }
    const job = {
      kind: 'generating',
      q,
      text: '',
      abort: new AbortController(),
      started: performance.now(),
    }
    state.job = job
    redraw()
    let last = 0
    try {
      const out = await engine.ask(
        q,
        state.turns,
        (text, stats) => {
          job.text = text
          Object.assign(job, stats)
          const now = performance.now()
          if (now - last >= 33) {
            last = now
            redraw()
          }
        },
        job.abort.signal,
      )
      if (job.abort.signal.aborted || !state.active) return
      if (state.turns.length) state.turns.at(-1).trace = undefined
      state.turns.push({ q, ...out })
      if (state.turns.length > 32) state.turns.shift()
      pulse()
    } catch (e) {
      if (!job.abort.signal.aborted) {
        if (e.code === 6) {
          engine.close()
          engine = null
        }
        state.editor = { value: q, cursor: q.length, goal: -1 }
        report(e)
      }
    } finally {
      if (state.job === job) state.job = null
      redraw()
    }
  }
  function submit(value) {
    const s = clean(value).trim()
    if (!s) return
    dismiss()
    if (s === '/exit' || s === '/quit') quit()
    else if (s === '/model') {
      state.screen = 'models'
      state.choice = releases.indexOf(state.model)
    } else if (s.startsWith('/model ')) {
      try {
        void change(lookup(s.slice(7).trim()))
      } catch (e) {
        report(e)
      }
    } else if (s === '/info') state.screen = 'info'
    else if (s === '/tokens') {
      const trace = state.turns.at(-1)?.trace
      if (!trace?.length) {
        state.notice = 'Ask a question first to inspect the reply.'
        return
      }
      state.screen = 'tokens'
      // Start at the least decisive prediction, where the alternatives are most informative.
      state.choice = trace.reduce((best, t, i) => (t.prob < trace[best].prob ? i : best), 0)
    } else if (s === '/help') state.screen = 'help'
    else if (s === '/clear') clear()
    else if (s.startsWith('/') && !s.startsWith('//'))
      state.notice = 'Unknown command. Type /help for shortcuts.'
    else void ask(s.startsWith('//') ? s.slice(1) : s)
  }
  function cancel() {
    const { job, model } = state
    state.job = null
    job.abort.abort()
    if (job.kind === 'generating' && model !== flight) {
      engine.close()
      engine = null
      void change(model, true)
    } else state.notice = engine ? 'Cancelled.' : 'Model stopped. Select it with /model.'
  }
  function keys(key) {
    const k = key.name,
      ctrl = (c) => key.ctrl && key.text === c
    const { job, editor, screen } = state
    if (!state.active) return true
    if (ctrl('d') && !editor.value) {
      quit()
      return true
    }
    if (job) {
      if (k === 'escape' || ctrl('c')) cancel()
      return true
    }
    if (k === 'escape' || ctrl('c')) {
      if (ctrl('c') && screen === 'chat' && !editor.value) quit()
      else dismiss()
      return true
    }
    const up = k === 'up',
      down = k === 'down'
    if (screen === 'models') {
      if (up || down || k === 'tab' || key.text === 'j' || key.text === 'k') {
        const delta = up || key.text === 'k' || key.shift ? -1 : 1
        state.choice = (state.choice + delta + releases.length) % releases.length
        pulse()
      } else if (k === 'enter') void change(releases[state.choice])
      return true
    }
    if (screen === 'tokens') {
      const count = state.turns.at(-1).trace.length
      if (k === 'left' || up) state.choice = Math.max(0, state.choice - 1)
      if (k === 'right' || down) state.choice = Math.min(count - 1, state.choice + 1)
      if (k === 'home') state.choice = 0
      if (k === 'end') state.choice = count - 1
      if (k === 'enter') dismiss()
      return true
    }
    const matches = suggestions(state)
    if (matches.length && (up || down || k === 'tab')) {
      if (k === 'tab') {
        const value = matches[state.choice][0]
        state.editor = { value, cursor: value.length, goal: -1 }
        state.choice = 0
      } else state.choice = (state.choice + (up ? -1 : 1) + matches.length) % matches.length
      return true
    }
    if (k === 'pageup' || k === 'pagedown' || ((up || down) && !editor.value)) {
      const delta = k === 'pageup' ? 5 : k === 'pagedown' ? -5 : up ? 1 : -1
      state.scroll = Math.max(
        0,
        Math.min(state.overflow, state.scroll + (screen === 'chat' ? delta : -delta)),
      )
      return true
    }
    if (screen !== 'chat') {
      if (k === 'enter') dismiss()
      return true
    }
    if (k === 'enter' && !key.shift) {
      submit(matches[state.choice]?.[0] ?? editor.value)
      return true
    }
    if (ctrl('l')) {
      clear()
      return true
    }
    if (k === 'paste')
      key = { ...key, text: clean(key.text.replace(/\r\n?/g, '\n').replaceAll('\t', ' ')) }
    const next = edit.edit(editor, state.inputWidth, key)
    if (next) {
      if (Buffer.byteLength(next.value) > 8192) {
        state.notice = 'Input limit is 8 KiB.'
        return true
      }
      state.editor = next
      state.notice = ''
      state.choice = state.scroll = 0
    }
    return !!next
  }
  function view(frame) {
    const delay = draw(frame, state)
    // Sleep between blinks. No unconditional fps loop or background work.
    clearTimeout(timer)
    if (driver === runApp && state.active && delay) timer = setTimeout(redraw, delay)
  }
  try {
    app = driver({ keys, view, mouse: false, surfaces: false, onSignal: dispose })
  } catch (e) {
    dispose()
    throw e
  }
  return { app, dispose, ready: () => !state.job }
}
export async function chat(initial) {
  if (process.env.TERM === 'dumb')
    throw new Failure('For this terminal, use bawk ask or bawk ask -m 2b.', 2)
  const { app, dispose } = await startSession(initial)
  try {
    return await app.done()
  } finally {
    dispose()
  }
}
