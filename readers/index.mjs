import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { join } from 'node:path'
import { prepareReader } from './windows.mjs'

export const usesReader = (platform) => platform === 'X' || platform === 'TikTok'

export function parseLiveChannel(platform, input) {
  let name = String(input || '').trim()
  const x = platform === 'X'
  const help = x
    ? 'Use an X handle or an x.com/i/broadcasts/… link.'
    : 'Use a TikTok handle or a tiktok.com/@name/live link.'
  if (/^(?:www\.)?(?:x\.com|twitter\.com|tiktok\.com)\//i.test(name)) name = 'https://' + name
  if (/^https?:\/\//i.test(name)) {
    const { hostname, pathname, username, password, port } = new URL(name)
    const host = hostname.replace(/^www\./, '')
    if (
      port ||
      username ||
      password ||
      (x ? !['x.com', 'twitter.com'].includes(host) : host !== 'tiktok.com')
    )
      throw Error(help)
    const path = pathname.replace(/\/$/, '')
    const video = x && path.match(/^\/i\/broadcasts\/([a-zA-Z0-9]{6,64})$/)?.[1]
    if (video) return { platform, name: 'Live ' + video, video }
    name = (x ? path.match(/^\/@?(\w+)$/) : path.match(/^\/@([\w.]+)(?:\/live)?$/i))?.[1] || ''
  }
  name = name.replace(/^@/, '')
  if (
    x
      ? !/^\w{1,15}$/.test(name) ||
        /^(?:home|messages|i|explore|settings|login|notifications|search)$/i.test(name)
      : !/^[\w.]{1,24}$/.test(name) || name.endsWith('.')
  )
    throw Error(help)
  return { platform, name, video: '' }
}

export function liveURL(c) {
  const { name, video } = parseLiveChannel(
    c.platform,
    c.platform === 'X' && c.video ? 'https://x.com/i/broadcasts/' + c.video : c.name,
  )
  if (c.platform === 'TikTok') return 'https://www.tiktok.com/@' + name + '/live'
  return video ? 'https://x.com/i/broadcasts/' + video : 'https://x.com/' + name
}

export function liveCount(value) {
  if (typeof value !== 'string') return null
  const m = value
    .trim()
    .match(
      /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s*([km])?(?:\s+(?:viewers?|watching(?: now)?))?$/i,
    )
  if (!m || (m[2] && !m[3])) return null
  const scale = { k: 1000, m: 1000000 }[m[3]?.toLowerCase()] || 1
  const count = Math.round(Number(m[1].replaceAll(',', '') + '.' + (m[2] || '')) * scale)
  return Number.isSafeInteger(count) ? count : null
}

export function readLivePage(c, { status, add, counts }, prepare = prepareReader, launch = spawn) {
  let stopped = false,
    child,
    watchdog,
    pendingShow = false,
    room = c.video || ''
  let previous,
    viewers = null,
    last = Date.now(),
    check = last,
    retries = 0,
    restart
  const x = c.platform === 'X'
  const report = (state, note, count = null) => {
    if (stopped) return
    if (previous !== state + note) {
      previous = state + note
      status(state, note)
    }
    if (viewers !== count) {
      viewers = count
      counts(count)
    }
  }
  const send = (cmd) => {
    if (child?.stdin.writable) child.stdin.write(cmd + '\n')
  }
  function snapshot(data) {
    last = Date.now()
    if (data?.state === 'login') {
      check = last
      return report(
        'Sign in',
        'Open the reader window and sign in or complete the check on ' +
          c.platform +
          '. Then choose Return to channel.',
      )
    }
    if (
      x &&
      !c.video &&
      data?.state === 'profile' &&
      data.profile === c.name.toLowerCase() &&
      typeof data.broadcast === 'string' &&
      /^[a-zA-Z0-9]{6,64}$/.test(data.broadcast) &&
      data.broadcast !== room
    ) {
      room = data.broadcast
      send('broadcast:' + room)
      check = last
      return report('Connecting', 'Opening the live X broadcast…')
    }
    const expected = x
      ? typeof data?.room === 'string' &&
        /^[a-zA-Z0-9]{6,64}$/.test(data.room) &&
        (!room || data.room === room)
      : typeof data?.room === 'string' && data.room.toLowerCase() === c.name.toLowerCase()
    if (expected && data.state === 'waiting' && liveCount(data.count) !== null) {
      check = last
      return report(
        'Waiting',
        'Viewer count found. Open the reader window to check that the live chat is visible.',
        liveCount(data.count),
      )
    }
    if (expected && data.state === 'chat') {
      if (x) room = data.room
      retries = 0
      check = last
      report(
        'Connected',
        'Reading live chat in the muted StreamSuite window.',
        liveCount(data.count),
      )
      for (const m of Array.isArray(data.messages) ? data.messages.slice(-120) : []) {
        if (
          typeof m?.name !== 'string' ||
          !m.name.trim() ||
          typeof m.text !== 'string' ||
          !m.text.trim()
        )
          continue
        const event = !x && ['Gift', 'Follow'].includes(m.event) ? m.event : ''
        add({ name: m.name.slice(0, 80), text: m.text.slice(0, 1500), event, detail: event })
      }
      return
    }
    if (expected && data.state === 'ended') {
      report(
        'Waiting',
        'The broadcast has ended.' +
          (c.video
            ? ' Add a new broadcast link to follow another stream.'
            : ' Checking for the next stream.'),
      )
    } else if (last - check > 10000 || viewers !== null) {
      report(
        'Waiting',
        x
          ? 'Open the reader window to find the live broadcast or add the direct x.com/i/broadcasts/… link.'
          : 'Waiting for TikTok LIVE. Open the reader window if TikTok needs sign-in or verification.',
      )
    }
    if (last - check > 120000 && !c.video) {
      if (x) room = ''
      check = last
      send('home')
    }
  }
  async function open() {
    report(
      'Connecting',
      'Starting the built-in reader. First use downloads Microsoft WebView2 support files.',
    )
    let runtime, url
    try {
      url = liveURL(c)
      runtime = await prepare()
    } catch {
      return report(
        'Retry',
        'Check the channel, Windows WebView2 Runtime and access to NuGet, or use extension pairing.',
      )
    }
    if (stopped) return
    const proc = (child = launch(runtime.exe, [url, join(runtime.root, c.platform)], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    }))
    proc.stdin.on('error', () => {})
    const lines = createInterface({ input: proc.stdout })
    lines.on('line', (line) => {
      if (stopped || proc !== child || line.length > 500000) return
      let data
      try {
        data = JSON.parse(line)
      } catch {
        return
      }
      snapshot(data)
    })
    check = last = Date.now()
    watchdog = setInterval(() => {
      if (Date.now() - last > 45000) proc.kill()
    }, 10000)
    if (pendingShow) send('show')
    const ended = () => {
      if (proc !== child) return
      clearInterval(watchdog)
      child = null
      if (stopped) return
      if (++retries > 2)
        return report(
          'Retry',
          'Could not start the reader. Check Microsoft Edge WebView2 Runtime or pair a browser tab.',
        )
      report('Waiting', 'Reader disconnected. Retrying in 15 seconds.')
      room = c.video || ''
      restart = setTimeout(open, 15000)
    }
    proc.once('error', ended)
    proc.once('exit', ended)
  }
  open()
  function stop() {
    stopped = true
    clearTimeout(restart)
    clearInterval(watchdog)
    const proc = child
    if (proc) {
      proc.stdin.end()
      setTimeout(() => {
        if (proc === child) proc.kill()
      }, 3000).unref()
    }
  }
  stop.show = () => {
    if (child) send('show')
    else if (previous?.startsWith('Retry')) throw Error('Retry the automatic connection first.')
    else pendingShow = true
    check = Date.now()
  }
  return stop
}
