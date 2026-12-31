import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

// Firefox provides WebDriver BiDi on a temporary loopback port. Read the
// address only from this child's startup output, never from a page or client.
export function launchFirefox(exe, profile, closed, headless = false) {
  mkdirSync(profile, { recursive: true })
  const prefs = [
    ['browser.shell.checkDefaultBrowser', false],
    ['browser.aboutwelcome.enabled', false],
    ['browser.startup.page', 0],
    ['browser.startup.homepage', 'about:blank'],
    ['browser.sessionstore.resume_from_crash', false],
    ['media.volume_scale', '0.0'],
    ['signon.rememberSignons', false],
  ]
  writeFileSync(
    join(profile, 'user.js'),
    prefs
      .map(([k, v]) => 'user_pref(' + JSON.stringify(k) + ', ' + JSON.stringify(v) + ');')
      .join('\n') + '\n',
  )
  const child = spawn(
    exe,
    [
      '-no-remote',
      '-new-instance',
      '-wait-for-browser',
      '-profile',
      profile,
      '--remote-debugging-port',
      '0',
      ...(headless ? ['-headless'] : []),
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: headless },
  )
  const pending = new Map()
  let ws,
    serial = 0,
    stopped = false,
    first = true
  const ready = Promise.withResolvers()
  const unavailable = () =>
    Error('Firefox chat window unavailable. Close the separate window and reconnect.')
  const timer = setTimeout(finish, 20000)
  function finish() {
    if (stopped) return
    stopped = true
    clearTimeout(timer)
    ready.reject(unavailable())
    for (const p of pending.values()) p.reject(unavailable())
    ws?.close()
    // Firefox drops its socket before it finishes saving the profile.
    if (child.exitCode === null)
      setTimeout(() => {
        if (child.exitCode === null && !child.killed) child.kill()
      }, 5000).unref()
    closed()
  }
  child.once('error', finish)
  child.once('exit', finish)
  function call(method, params = {}) {
    return new Promise((resolve, reject) => {
      if (stopped || ws?.readyState !== WebSocket.OPEN) return reject(unavailable())
      const id = ++serial
      const timeout = setTimeout(() => {
        pending.delete(id)
        reject(unavailable())
      }, 10000)
      const done = (callback) => (result) => {
        clearTimeout(timeout)
        pending.delete(id)
        callback(result)
      }
      pending.set(id, { resolve: done(resolve), reject: done(reject) })
      ws.send(JSON.stringify({ id, method, params }))
    })
  }
  function startup(line) {
    if (ws || stopped) return
    const match = line.match(
      /^WebDriver BiDi listening on ws:\/\/(127\.0\.0\.1|localhost|\[::1\]):(\d+)\/?$/,
    )
    if (!match) return
    ws = new WebSocket('ws://' + match[1] + ':' + match[2] + '/session')
    ws.onclose = ws.onerror = finish
    ws.onmessage = ({ data }) => {
      const response = JSON.parse(data)
      const p = pending.get(response.id)
      if (!p) return
      if (response.type === 'success') p.resolve(response.result)
      else p.reject(unavailable())
    }
    ws.onopen = async () => {
      try {
        await call('session.new', { capabilities: {} })
        clearTimeout(timer)
        ready.resolve()
      } catch {
        finish()
      }
    }
  }
  for (const input of [child.stderr, child.stdout]) createInterface({ input }).on('line', startup)

  async function open(url) {
    await ready.promise
    const initial = first
    first = false
    const blank =
      initial &&
      (await call('browsingContext.getTree', { maxDepth: 0 })).contexts.find(
        (c) => c.url === 'about:blank',
      )
    const { context } = blank || (await call('browsingContext.create', { type: 'window' }))
    const current = async () =>
      (await call('browsingContext.getTree', { root: context, maxDepth: 0 })).contexts[0]
    const navigate = (url) => call('browsingContext.navigate', { context, url, wait: 'none' })
    const close = () => call('browsingContext.close', { context }).catch(() => {})
    try {
      await navigate(url)
      return {
        close,
        navigate,
        show: () => call('browsingContext.activate', { context }),
        check: () => current().then(Boolean, () => false),
        async inspect(allowed, expression) {
          const frame = await current()
          if (!frame || !allowed(frame.url)) return 'Return to chat'
          const response = await call('script.evaluate', {
            expression,
            target: { context, sandbox: 'StreamSuiteChat' },
            awaitPromise: false,
          })
          if (response.type !== 'success' || response.result.type !== 'string') throw unavailable()
          return response.result.value
        },
      }
    } catch (e) {
      await close()
      throw e
    }
  }
  return { open, close: () => call('browser.close').catch(finish) }
}
