import { join } from 'node:path'
import { browserPath, launch } from './browser.mjs'
import { sites, chatURL, inspect, submit } from './chat.mjs'

export function chatWindows(refresh, exe = browserPath(), start = launch) {
  let browser
  const windows = new Map()
  function report(w, status) {
    if (windows.get(w.c) !== w || w.status === status) return
    w.status = status
    refresh()
  }
  function disconnect(c) {
    const w = windows.get(c)
    if (!w) return
    windows.delete(c)
    clearInterval(w.timer)
    w.page?.close()
    refresh()
  }
  function stopped(owner) {
    if (owner !== browser) return
    browser = null
    for (const w of windows.values()) clearInterval(w.timer)
    windows.clear()
    refresh()
  }
  async function poll(w) {
    if (w.busy || w.checking || !w.page) return
    w.checking = true
    const url = w.url
    try {
      if (!(await w.page.check())) return disconnect(w.c)
      if (!url) return
      const status = await inspect(w.page, w.c, url)
      if (url === w.url && !w.busy) report(w, status)
    } catch {
      if (url === w.url) report(w, 'Check chat')
    } finally {
      w.checking = false
    }
  }
  async function connect(c) {
    if (!exe) throw Error('Install Chrome or Edge for Windows to use browser sending.')
    if (!sites.has(c.platform) || c.auth) throw Error('Choose an available browser chat channel.')
    if (windows.has(c)) return show(c)
    const w = { c }
    windows.set(c, w)
    report(w, 'Opening')
    try {
      if (!browser) {
        const owner = start(exe, join(process.env.LOCALAPPDATA, 'StreamSuite', 'ChatBrowser'), () =>
          stopped(owner),
        )
        browser = owner
      }
      w.page = await browser.open(sites.get(c.platform))
      if (windows.get(c) !== w) return w.page.close()
      await w.page.show()
      if (windows.get(c) !== w) return
      report(w, 'Sign in')
      w.timer = setInterval(() => poll(w), 2500)
      w.timer.unref()
    } catch (error) {
      if (windows.get(c) === w) disconnect(c)
      throw error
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
    available: !!exe,
    status: (c) => windows.get(c)?.status,
    connect,
    show,
    navigate,
    disconnect,
    send,
    close: () => browser?.close(),
  }
}
