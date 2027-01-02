import { join } from 'node:path'
import { browserPaths, launch } from './browser.mjs'
import { launchFirefox } from './firefox.mjs'
import { sites, chatURL, inspect, submit } from './chat.mjs'

export function chatWindows(
  refresh,
  paths = browserPaths(),
  launchers = { Firefox: launchFirefox, Chrome: launch, Edge: launch },
) {
  const browsers = new Map()
  const names = [...paths.keys()]
  function preferred(userAgent = '') {
    if (/Firefox\//i.test(userAgent)) return 'Firefox'
    if (/Edg\//i.test(userAgent) && paths.has('Edge')) return 'Edge'
    return names[0]
  }
  const windows = new Map()
  const waiting = new Set()
  const attempted = new WeakSet()
  const failures = new WeakMap()
  function report(w, status) {
    if (windows.get(w.c) !== w || w.status === status) return
    w.status = status
    refresh()
  }
  function disconnect(c) {
    waiting.delete(c)
    failures.delete(c)
    const w = windows.get(c)
    if (!w) return
    windows.delete(c)
    clearInterval(w.timer)
    w.page?.close()
    refresh()
  }
  function stopped(name, owner) {
    if (owner !== browsers.get(name)) return
    browsers.delete(name)
    for (const w of windows.values())
      if (w.browser === name) {
        clearInterval(w.timer)
        windows.delete(w.c)
      }
    refresh()
  }
  async function poll(w) {
    if (w.busy || w.checking || !w.page) return
    w.checking = true
    const url = w.url
    try {
      const present = await w.page.check()
      if (windows.get(w.c) !== w) return
      if (!present) return disconnect(w.c)
      if (!url) return
      if (w.c.platform === 'YouTube' && url !== chatURL(w.c) && !w.busy) {
        await navigate(w.c, false)
        return
      }
      const status = await inspect(w.page, w.c, url)
      if (url === w.url && !w.busy) report(w, status)
    } catch {
      if (url === w.url) report(w, 'Check chat')
    } finally {
      w.checking = false
    }
  }
  async function connect(c, name = names[0], resume = false) {
    const exe = paths.get(name)
    if (!exe) throw Error('Browser unavailable. Choose an installed sign-in browser.')
    if (!sites.has(c.platform) || c.auth) throw Error('Choose an available browser chat channel.')
    if (windows.has(c)) {
      if (windows.get(c).browser !== name) throw Error('Disconnect the existing chat window first.')
      return show(c)
    }
    const url = resume ? chatURL(c) : null
    const w = { c, browser: name, url }
    waiting.delete(c)
    failures.delete(c)
    windows.set(c, w)
    report(w, 'Opening')
    try {
      if (!browsers.has(name)) {
        const folder = { Firefox: 'ChatFirefox', Chrome: 'ChatBrowser', Edge: 'ChatEdge' }[name]
        const owner = launchers[name](
          exe,
          join(process.env.LOCALAPPDATA, 'StreamSuite', folder),
          () => stopped(name, owner),
        )
        browsers.set(name, owner)
      }
      w.page = await browsers.get(name).open(url || sites.get(c.platform))
      if (windows.get(c) !== w) return w.page.close()
      if (!resume) await w.page.show()
      if (windows.get(c) !== w) return
      report(w, resume ? 'Checking chat' : 'Sign in')
      w.timer = setInterval(() => poll(w), 2500)
      w.timer.unref()
    } catch (error) {
      if (windows.get(c) === w) disconnect(c)
      throw error
    }
  }
  // Each server run gets a single attempt per saved channel. YouTube handles
  // resolve asynchronously, sometimes well after the dashboard has loaded.
  async function restore(c) {
    if (!c.startupBrowser || !sites.has(c.platform) || c.auth || windows.has(c) || attempted.has(c))
      return
    if (c.platform === 'YouTube' && !c.video && !c.liveId) {
      waiting.add(c)
      return
    }
    waiting.delete(c)
    attempted.add(c)
    try {
      await connect(c, c.startupBrowser, true)
    } catch {
      if (!c.startupBrowser || c.auth || windows.has(c)) return
      failures.set(c, 'Could not reopen chat. Check the browser and reconnect.')
      refresh()
    }
  }
  function active(c) {
    const w = windows.get(c)
    if (!w?.page || w.busy) throw Error('Wait for the chat window or reconnect.')
    return w
  }
  async function show(c) {
    await active(c).page.show()
  }
  async function navigate(c, login) {
    const w = active(c)
    w.busy = true
    try {
      const url = login ? null : chatURL(c)
      await w.page.navigate(url || sites.get(c.platform))
      w.url = url
      report(w, login ? 'Sign in' : 'Checking chat')
      if (login) await w.page.show()
    } finally {
      w.busy = false
    }
  }
  async function send(c, text) {
    const w = active(c)
    if (!w.url || w.status !== 'Ready') throw Error('Finish connecting to chat first.')
    w.busy = true
    try {
      return await submit(w.page, c, w.url, text)
    } finally {
      w.busy = false
    }
  }
  return {
    names,
    preferred,
    browser: (c) => windows.get(c)?.browser ?? (waiting.has(c) ? c.startupBrowser : undefined),
    status: (c) =>
      windows.get(c)?.status ?? (waiting.has(c) ? 'Waiting for YouTube LIVE' : undefined),
    error: (c) => failures.get(c),
    restore,
    streamFound: (c) => {
      if (c.platform !== 'YouTube' || !(c.liveId || c.video)) return
      if (waiting.has(c)) return restore(c)
      const w = windows.get(c)
      if (w?.url && w.url !== chatURL(c)) return poll(w)
    },
    cancelWaiting: () => waiting.clear(),
    connect,
    show,
    navigate,
    disconnect,
    send,
    close: () => Promise.all([...browsers.values()].map((browser) => browser.close())),
  }
}
