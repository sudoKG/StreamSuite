import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export function browserPaths() {
  const paths = new Map()
  if (process.platform !== 'win32' || !process.env.LOCALAPPDATA) return paths
  const roots = ['ProgramFiles', 'ProgramFiles(x86)', 'LOCALAPPDATA']
    .map((key) => process.env[key])
    .filter(Boolean)
  for (const [name, file] of [
    ['Chrome', 'Google/Chrome/Application/chrome.exe'],
    ['Edge', 'Microsoft/Edge/Application/msedge.exe'],
    ['Firefox', 'Mozilla Firefox/firefox.exe'],
    ['Firefox', 'Programs/Mozilla Firefox/firefox.exe'],
  ]) {
    const path = roots.map((base) => join(base, file)).find(existsSync)
    if (path && !paths.has(name)) paths.set(name, path)
  }
  return paths
}

// Only communicate with the dedicated child browser. No listening port, default
// browser profile, extension, cookie export, or page-controlled commands.
export function launch(exe, profile, closed, extra = []) {
  const child = spawn(
    exe,
    [
      '--user-data-dir=' + profile,
      '--remote-debugging-pipe',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-sync',
      '--disable-background-mode',
      '--mute-audio',
      '--window-size=600,820',
      ...extra,
      'about:blank',
    ],
    {
      stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
      windowsHide: extra.includes('--headless'),
    },
  )
  const input = child.stdio[3],
    output = child.stdio[4]
  const pending = new Map()
  let buffer = '',
    serial = 0,
    stopped = false
  const unavailable = () =>
    Error('Chat window unavailable. Close it and reconnect from StreamSuite.')
  function finish() {
    if (stopped) return
    stopped = true
    for (const p of pending.values()) p.reject(unavailable())
    pending.clear()
    closed()
  }
  child.once('error', finish)
  child.once('exit', finish)
  input.on('error', finish)
  output.on('error', finish)
  output.on('end', finish)
  output.setEncoding('utf8')
  output.on('data', (part) => {
    buffer += part
    let end
    while ((end = buffer.indexOf('\0')) !== -1) {
      const line = buffer.slice(0, end)
      buffer = buffer.slice(end + 1)
      let response
      try {
        response = JSON.parse(line)
      } catch {
        continue
      }
      const p = pending.get(response.id)
      if (!p) continue
      if (response.error) p.reject(unavailable())
      else p.resolve(response.result)
    }
  })
  function call(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      if (stopped) return reject(unavailable())
      const id = ++serial
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(unavailable())
      }, 8000)
      const done = (callback) => (result) => {
        clearTimeout(timer)
        pending.delete(id)
        callback(result)
      }
      pending.set(id, { resolve: done(resolve), reject: done(reject) })
      input.write(JSON.stringify({ id, method, params, sessionId }) + '\0')
    })
  }
  let first = true
  async function open(url) {
    const initial = first
    first = false
    const blank =
      initial &&
      (await call('Target.getTargets')).targetInfos.find(
        (t) => t.type === 'page' && t.url === 'about:blank',
      )
    const { targetId } =
      blank || (await call('Target.createTarget', { url: 'about:blank', newWindow: true }))
    const close = () => call('Target.closeTarget', { targetId }).catch(() => {})
    try {
      const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true })
      const tab = (method, params) => call(method, params, sessionId)
      const navigate = (url) => tab('Page.navigate', { url })
      await navigate(url)
      return {
        close,
        navigate,
        check: () =>
          call('Target.getTargetInfo', { targetId }).then(
            () => true,
            () => false,
          ),
        show: () => call('Target.activateTarget', { targetId }),
        async inspect(allowed, expression) {
          // Evaluate only in this chat's top frame and isolate the script from site JS.
          const {
            frameTree: { frame },
          } = await tab('Page.getFrameTree')
          if (!allowed(frame.url)) return 'Return to chat'
          const { executionContextId } = await tab('Page.createIsolatedWorld', {
            frameId: frame.id,
            worldName: 'StreamSuiteChat',
          })
          const { result, exceptionDetails } = await tab('Runtime.evaluate', {
            expression,
            contextId: executionContextId,
            returnByValue: true,
          })
          if (exceptionDetails || typeof result.value !== 'string') throw unavailable()
          return result.value
        },
      }
    } catch (error) {
      await close()
      throw error
    }
  }
  return { open, close: () => call('Browser.close').catch(() => {}) }
}
