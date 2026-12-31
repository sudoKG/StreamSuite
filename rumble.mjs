const site = 'https://rumble.com'
const videoRE = /^v[a-z0-9]{4,}(?:-[a-z0-9_.~-]*)?\.html$/i
const channelRE = /^[\p{L}\p{N}_-][\p{L}\p{N}_.-]{0,79}$/u

// Only retain the public slug or video path, never query parameters or credentials.
export function parseRumble(input) {
  let name = String(input || '').trim(),
    route = '',
    video = ''
  if (/^(?:www\.)?rumble\.com\//i.test(name)) name = 'https://' + name
  if (/^https?:\/\//i.test(name)) {
    const url = new URL(name)
    if (!/^(?:www\.)?rumble\.com$/i.test(url.hostname) || url.port || url.username || url.password)
      throw Error('Use a public rumble.com channel or stream URL')
    const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
    if (parts[0] === 'user' || parts[0] === 'c') route = parts.shift()
    if (parts.at(-1) === 'live') parts.pop()
    if (parts.length !== 1 || parts[0] === '-livestream-api')
      throw Error('Paste a public channel or broadcast URL')
    name = parts[0]
  }
  name = name.replace(/^@/, '')
  if (videoRE.test(name) && !route) {
    video = name
    name = video.split(/[.-]/)[0]
  } else if (!channelRE.test(name)) throw Error('Enter the Rumble name from the public channel URL')
  return { platform: 'Rumble', name, video, route }
}

export function feedInfo(html) {
  // Rumble supplies the regional SSE host and numeric chat ID in the public player.
  const m = html.match(
    /\bRumbleChat\(\s*["'](https:\/\/(?:web\d*|chat)\.rumble\.com\/chat\/api)\/?["']\s*,\s*["'][^"']+["']\s*,\s*["']?(\d{1,20})["']?\s*,/i,
  )
  if (!m) return null
  const title = html
    .match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]
    ?.trim()
    .replaceAll('&amp;', '&')
  return { id: m[2], url: m[1] + '/chat/' + m[2] + '/stream', title }
}

async function pageFor(path, signal) {
  let url = new URL(path, site)
  for (let i = 0; i < 4; i++) {
    if (!/^https:\/\/(?:www\.)?rumble\.com$/.test(url.origin) || url.username || url.password)
      return null
    const r = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
    })
    if (r.ok) return r.text()
    await r.body?.cancel()
    if (r.status === 404 || r.status === 410) return null
    if (r.status >= 300 && r.status < 400 && r.headers.has('location')) {
      url = new URL(r.headers.get('location'), url)
      continue
    }
    throw Error('Rumble returned ' + r.status)
  }
  return null
}

export async function discover(c, signal, preferred) {
  const name = encodeURIComponent(c.name)
  const video = c.video || (videoRE.test(c.name) ? c.name : '')
  if (video && !videoRE.test(video)) throw Error('Invalid Rumble broadcast')
  const paths = video
    ? ['/' + video]
    : ['user', 'c'].includes(c.route)
      ? ['/' + c.route + '/' + name + '/live']
      : [
          ...new Set(
            [preferred, '/c/' + name + '/live', '/user/' + name + '/live', '/' + name + '/live'].filter(
              Boolean,
            ),
          ),
        ]
  let found = false,
    errored = false
  for (const path of paths) {
    signal.throwIfAborted()
    let html
    try {
      html = await pageFor(path, signal)
    } catch (e) {
      signal.throwIfAborted()
      errored = true
      continue
    }
    if (!html) continue
    found = true
    const info = feedInfo(html)
    if (info) return { ...info, path }
  }
  if (!found && errored) throw Error('Rumble unavailable')
  return null
}

export async function* sseEvents(body) {
  const decoder = new TextDecoder()
  let buffer = '',
    lines = []
  for await (const bytes of body) {
    buffer += decoder.decode(bytes, { stream: true })
    if (buffer.length > 4_000_000) throw Error('Rumble event is too large')
    const chunks = buffer.split(/\r?\n/)
    buffer = chunks.pop()
    for (const line of chunks) {
      if (line.startsWith('data:')) lines.push(line.slice(5).trimStart())
      if (line || !lines.length) continue
      const value = lines.join('\n')
      lines = []
      if (!value.trimStart().startsWith('{')) continue
      let payload
      try {
        payload = JSON.parse(value)
      } catch {
        continue
      }
      yield payload
    }
  }
}

export function makeHandler(chatId, { add, remove }) {
  const users = new Map(),
    channels = new Map(),
    seen = new Set()
  const remote = (id) => 'rumble:' + chatId + ':' + id
  function remember(cache, items) {
    for (const item of items || []) {
      if (item?.id == null) continue
      const key = String(item.id)
      cache.set(key, { ...cache.get(key), ...item })
      if (cache.size > 10000) cache.delete(cache.keys().next().value)
    }
  }
  return ({ type, data }) => {
    if (!data) return
    if (type === 'delete_messages' || type === 'delete_message') {
      const ids = data.message_ids || data.ids || data.messages || [data.message_id || data.id]
      for (const id of ids) if (id) remove({ remote: remote(id.id ?? id) })
      return
    }
    remember(users, data.users)
    remember(channels, data.channels)
    const list = data.messages || (data.message ? [data.message] : [])
    if (!Array.isArray(list)) return
    for (const m of [...list].sort((a, b) => Date.parse(a.time) - Date.parse(b.time))) {
      if (!m?.id || seen.has(m.id)) continue
      const u = channels.get(String(m.channel_id)) || users.get(String(m.user_id)) || {}
      const name = u.username || m.username || ('Viewer ' + (m.user_id || '')).trim()
      const text = typeof m.text === 'string' ? m.text : ''
      const amount = Number(m.rant?.price_cents ?? m.rant?.amount_cents ?? m.rant?.price ?? 0) / 100
      const gift = Number(m.gift?.total_gifts || m.gift?.amount || 0)
      const event =
        amount > 0 ? 'Tip' : gift > 0 ? 'Gift' : m.type === 'subscription' ? 'Subscription' : ''
      if (!text && !event) continue
      seen.add(m.id)
      if (seen.size > 4000) seen.delete(seen.values().next().value)
      const avatar = u['image.1']
      const badges = Array.isArray(u.badges)
        ? u.badges.map((x) => String(x.slug || x.name || x)).join(' ')
        : ''
      add({
        remote: remote(m.id),
        name,
        uid: String(m.user_id || ''),
        text,
        sourceTime: Date.parse(m.time),
        avatar: typeof avatar === 'string' && /^https:\/\//.test(avatar) ? avatar : undefined,
        color: typeof u.color === 'string' ? u.color : undefined,
        role: /moderator|admin/i.test(badges) ? 'Mod' : /subscriber/i.test(badges) ? 'Sub' : '',
        event,
        detail:
          amount > 0 ? 'Rant · $' + amount.toFixed(2) : gift > 0 ? 'Gifted ' + gift + ' subs' : event,
        amount: amount || undefined,
        currency: amount ? 'USD' : undefined,
      })
    }
  }
}

export function readRumble(c, hooks) {
  const { status, counts } = hooks
  const lifetime = new AbortController()
  const signal = lifetime.signal
  let path, retry, watchdog
  async function run() {
    if (signal.aborted) return
    const request = new AbortController()
    let initialized = false,
      wait = 45000
    function timeout(ms) {
      clearTimeout(watchdog)
      watchdog = setTimeout(() => request.abort(), ms)
    }
    try {
      const feed = await discover(c, signal, path)
      if (signal.aborted) return
      if (!feed) {
        status('Waiting', 'No public chat yet. Checking again in 45 seconds.')
        return
      }
      path = feed.path
      timeout(18000)
      const res = await fetch(feed.url, {
        redirect: 'error',
        signal: AbortSignal.any([signal, request.signal]),
        headers: { Accept: 'text/event-stream' },
      })
      if (!res.ok || !res.headers.get('content-type')?.includes('text/event-stream'))
        throw Error('Chat unavailable')
      const handle = makeHandler(feed.id, hooks)
      for await (const event of sseEvents(res.body)) {
        if (signal.aborted) return
        if (event.type === 'init') {
          initialized = true
          wait = 5000
          counts(null, feed.title)
          status('Connected', 'Public Rumble chat · Read only')
        }
        if (!initialized) continue
        timeout(180000)
        if (['end', 'stream_end', 'chat_closed'].includes(event.type)) break
        handle(event)
      }
      throw Error('Feed closed')
    } catch {
      if (!signal.aborted)
        status(
          'Retrying',
          initialized
            ? 'Rumble chat ended or disconnected. Checking for a new stream.'
            : 'Rumble chat is unavailable. Retrying in 45 seconds.',
        )
    } finally {
      request.abort()
      clearTimeout(watchdog)
      if (!signal.aborted) retry = setTimeout(run, wait)
    }
  }
  status('Connecting', 'Looking for a public Rumble stream…')
  run()
  return () => {
    lifetime.abort()
    clearTimeout(retry)
    clearTimeout(watchdog)
  }
}
