import { Counter, startCounter } from './tally.mjs'
import { begin, finish, revokeLocal } from './oauth.mjs'
import { chatWindows } from './senders/index.mjs'
import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { voiceInstaller } from './voices/installer.mjs'
import { naturalVoices, synthesize } from './voices/service.mjs'
import { prepareStorage } from './storage.mjs'
import { randomUUID, randomBytes, createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { join, extname } from 'node:path'
import { parseChannel, setYouTubeTarget, authorize, connect, action, json } from './providers.mjs'
const root = fileURLToPath(new URL('.', import.meta.url))
const port = Number(process.env.STREAMSUITE_PORT || process.env.RELAY_PORT || 4788),
  host = '127.0.0.1:' + port,
  origin = 'http://' + host
const temp = (process.env.STREAMSUITE_TEMP ?? process.env.RELAY_TEMP) === '1'
if (!temp) {
  const current = await fetch(origin + '/health', {
    signal: AbortSignal.timeout(1200),
    redirect: 'error',
  }).catch(() => null)
  if (current)
    throw Error('Port ' + port + ' is already in use. Open StreamSuite at ' + origin + '/chat')
}
const db = new DatabaseSync(temp ? ':memory:' : await prepareStorage(root))
db.exec(
  'PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT); CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,c TEXT,t INTEGER,name TEXT,body TEXT,m TEXT); CREATE INDEX IF NOT EXISTS bytime ON messages(t); CREATE INDEX IF NOT EXISTS bychannel ON messages(c,t)',
)
const get = (k, f) => JSON.parse(db.prepare('SELECT v FROM kv WHERE k=?').get(k)?.v || 'null') ?? f
const put = (k, v) => db.prepare('INSERT OR REPLACE INTO kv VALUES(?,?)').run(k, JSON.stringify(v))
const prune = () => db.prepare('DELETE FROM messages WHERE t<?').run(Date.now() - 30 * 86400000)
prune()
setInterval(prune, 3600000)
const channels = get('channels', []),
  clients = new Set(),
  started = Date.now()
let prefs = get('prefs', {}),
  poll = get('poll', null)
const find = (id) => {
  const c = channels.find((c) => c.id === id)
  if (!c) throw Error('Channel unavailable')
  return c
}
const persist = () =>
  put(
    'channels',
    channels.map(({ platform, name, id, bridge, video, route, startupBrowser }) => ({
      platform,
      name,
      id,
      bridge,
      video,
      route,
      startupBrowser,
    })),
  )
const counter = new Counter(
  () => channels,
  () => refresh(),
)
const safe = () =>
  channels.map((channel) => {
    const { auth, stop, key, last, ...c } = channel
    return {
      ...c,
      viewers: counter.read(c).count ?? c.viewers,
      account: auth?.login,
      sender: senders.status(channel),
      senderBrowser: senders.browser(channel),
      senderError: senders.error(channel),
    }
  })
function broadcast(type, payload) {
  const data = 'data: ' + JSON.stringify({ type, payload }) + '\n\n'
  for (const res of clients) res.write(data)
}
const installer = voiceInstaller((status) => broadcast('voiceInstall', status))
const refresh = () => broadcast('channels', safe())
const senders = chatWindows(refresh)
const savePoll = () => {
  put('poll', poll)
  broadcast('poll', poll)
}
setInterval(() => {
  for (const res of clients) res.write(':keepalive\n\n')
  for (const c of channels)
    if (c.last && Date.now() - c.last > 30000 && c.status === 'Connected') {
      c.status = 'Pair tab'
      refresh()
    }
}, 10000)
const store = db.prepare('INSERT OR IGNORE INTO messages VALUES (?,?,?,?,?,?)')
function add(c, raw) {
  if (!channels.includes(c) || !raw.name || (!raw.text && !raw.event)) return
  const id = raw.remote
    ? createHash('sha256')
        .update(c.id + raw.remote)
        .digest('hex')
    : randomUUID()
  const m = { ...raw, id, c: c.id, t: Number.isFinite(raw.sourceTime) ? raw.sourceTime : Date.now() }
  if (m.t < Date.now() - 30 * 86400000) return
  if (store.run(id, c.id, m.t, m.name, m.text || '', JSON.stringify(m)).changes) broadcast('message', m)
}
function query(filter = '', args = [], limit = 500) {
  return db
    .prepare('SELECT m FROM messages ' + filter + ' ORDER BY t DESC,rowid DESC LIMIT ?')
    .all(...args, limit)
    .map((x) => JSON.parse(x.m))
    .reverse()
}
const message = (id) => query('WHERE id=?', [id], 1)[0]
// Only the style survives a restart. Never copy chat content into preferences.
delete prefs.spotlight
let spotlightTimer
function setSpotlight(pin) {
  clearTimeout(spotlightTimer)
  prefs.spotlight = pin
  if (pin?.until)
    spotlightTimer = setTimeout(
      () => {
        prefs.spotlight = null
        broadcast('prefs', prefs)
      },
      Math.max(0, pin.until - Date.now()),
    )
}
function validateSpotlight(pin) {
  if (pin === null) return null
  const m = typeof pin?.id === 'string' && message(pin.id)
  if (!m?.text || m.removed || m.c !== pin.c || pin.started !== started)
    throw Error('This message is no longer available.')
  if (
    !Number.isSafeInteger(pin.until) ||
    (pin.until !== 0 && (pin.until <= Date.now() || pin.until > Date.now() + 125000))
  )
    throw Error('Invalid Spotlight duration')
  return { id: m.id, c: m.c, until: pin.until, started }
}
function update(m) {
  db.prepare('UPDATE messages SET m=? WHERE id=?').run(JSON.stringify(m), m.id)
  if (m.removed && prefs.spotlight?.id === m.id) {
    setSpotlight(null)
    broadcast('prefs', prefs)
  }
  broadcast('change', m)
}
function remove(c, { remote, uid, timeout, all, by = 'Platform' }) {
  if (!all && !uid && !remote) return
  const reasons = {
    by,
    kind: remote ? 'Deleted' : timeout ? 'Timed out' : all ? 'Cleared' : 'Banned',
    until: timeout ? Date.now() + Number(timeout) * 1000 : null,
  }
  for (const m of query('WHERE c=? AND t>=?', [c.id, started], 3000)) {
    if (all || (remote && remote === m.remote) || (uid && String(uid) === String(m.uid)))
      update({ ...m, removed: reasons })
  }
}
function start(c) {
  c.stop?.()
  delete c.chatId
  if (c.platform === 'YouTube') delete c.liveId
  delete c.last
  delete c.key
  c.viewers = null
  c.stop = connect(c, {
    status(status, note = '') {
      Object.assign(c, { status, note })
      senders.streamFound(c)
      refresh()
    },
    add: (m) => add(c, m),
    remove: (q) => remove(c, q),
    counts(viewers, title, category) {
      Object.assign(c, { viewers, title, category })
      refresh()
    },
  })
}
async function each(ids, callback) {
  if (!Array.isArray(ids) || !ids.length) throw Error('Select at least one channel')
  return Promise.all(
    [...new Set(ids)].map(async (id) => {
      const c = find(id),
        name = c.platform + ' · ' + c.name
      try {
        return { name, id, value: await callback(c) }
      } catch (e) {
        return { name, id, error: e.message }
      }
    }),
  )
}
let polling = false
async function tick(end = false) {
  if (!poll || poll.ended || polling) return
  polling = true
  try {
    const expired = Date.now() >= poll.until
    const results = await each(Object.keys(poll.ids), async (c) => {
      if (poll.done[c.id]) return poll.votes[c.id]
      const finish = end || expired
      try {
        const votes = await action(c, { kind: finish ? 'end' : 'results', poll: poll.ids[c.id] })
        if (finish) poll.done[c.id] = true
        return votes
      } catch (err) {
        if (finish && c.platform === 'Twitch') {
          const votes = await action(c, { kind: 'results', poll: poll.ids[c.id] })
          if (expired) poll.done[c.id] = true
          return votes
        }
        throw err
      }
    })
    for (const r of results) if (r.value) poll.votes[r.id] = r.value
    poll.errors = results.filter((x) => x.error).map((r) => r.name + ' · ' + r.error)
    poll.ended = Object.keys(poll.ids).every((id) => poll.done[id])
    savePoll()
  } finally {
    polling = false
  }
}
setInterval(() => tick().catch(() => {}), 12000)
let rates,
  rateTime = 0
async function command(a, userAgent) {
  const { op, id } = a
  if (op === 'installVoices') return installer.install()
  if (op === 'uninstallVoices') {
    if (a.confirm !== true) throw Error('Confirm voice pack removal first.')
    const result = await installer.uninstall()
    if (prefs.speechVoice?.startsWith('kokoro:')) {
      await command({ op: 'prefs', values: { speechVoice: '' } })
    }
    return result
  }
  if (op === 'shutdown') {
    await senders.close()
    setTimeout(() => {
      broadcast('shutdown', null)
      for (const c of channels) c.stop()
      db.close()
      process.exit(0)
    }, 200)
    return
  }
  if (op === 'spotlightMessage') {
    if (!id || prefs.spotlight?.id !== id) return null
    const m = message(id)
    return m && !m.removed ? m : null
  }
  if (op === 'prefs') {
    const { spotlight, ...values } = a.values
    const selected = spotlight === undefined ? prefs.spotlight : validateSpotlight(spotlight)
    const { spotlight: unused, ...persisted } = prefs
    const next = { ...persisted, ...values }
    if (Object.keys(values).length) put('prefs', next)
    prefs = next
    if (values.autoReconnectChats === false) {
      senders.cancelWaiting()
      refresh()
    }
    setSpotlight(selected ?? null)
    broadcast('prefs', prefs)
    return
  }
  if (op === 'importFirefoxChats') {
    if (!Array.isArray(a.ids) || !senders.names.includes('Firefox')) return
    // Undefined means a pre-upgrade channel. Null records an explicit opt-out.
    const imported = channels.filter(c =>
      a.ids.includes(c.id) && c.startupBrowser === undefined && !c.auth && !senders.status(c)
      && ['Twitch', 'Kick', 'YouTube'].includes(c.platform))
    if (!imported.length) return
    for (const c of imported) c.startupBrowser = 'Firefox'
    persist()
    if (prefs.autoReconnectChats !== false) imported.forEach(c => senders.restore(c))
    refresh()
    return
  }
  if (op === 'add') {
    const item = parseChannel(a.platform, a.name)
    if (
      channels.some(
        (c) => c.platform === item.platform && (item.platform === 'YouTube' && item.video
          ? c.video === item.video
          : c.name.toLowerCase() === item.name.toLowerCase()),
      )
    )
      throw Error('This channel is already in your list')
    const c = { ...item, id: randomUUID(), bridge: !!a.bridge }
    channels.push(c)
    persist()
    start(c)
    refresh()
    return c.id
  }
  if (op === 'search') {
    const q =
      '%' +
      String(a.q || '')
        .slice(0, 150)
        .replace(/[\\%_]/g, '\\$&') +
      '%'
    let sql = "WHERE (body LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\')",
      args = [q, q]
    if (a.terms?.length) {
      sql += ' AND (' + a.terms.map(() => 'instr(lower(body),lower(?))>0').join(' OR ') + ')'
      args.push(...a.terms)
    }
    if (a.name) {
      sql += ' AND name=?'
      args.push(a.name)
    }
    if (id) {
      sql += ' AND c=?'
      args.push(id)
    }
    if (a.saved) sql += " AND json_extract(m,'$.saved')=1"
    return query(sql, args, 1000)
  }
  if (op === 'save') {
    const m = message(id)
    if (!m) throw Error('Message expired')
    m.saved = !m.saved
    update(m)
    return
  }
  if (op === 'rates') {
    if (Date.now() - rateTime > 86400000) {
      rates = await json('https://api.frankfurter.dev/v1/latest?base=USD')
      rateTime = Date.now()
    }
    return rates
  }
  if (op === 'poll') {
    if (poll && !poll.ended) throw Error('End the current poll first')
    if (
      !a.title?.trim() ||
      a.options.length < 2 ||
      a.options.length > 4 ||
      !a.options.every((x) => x.trim())
    )
      throw Error('Enter a question and 2–4 answers')
    const results = await each(a.ids, (c) => action(c, { ...a, kind: 'poll' }))
    const ids = Object.fromEntries(results.filter((x) => x.value).map((x) => [x.id, x.value]))
    if (Object.keys(ids).length) {
      poll = {
        ids,
        title: a.title,
        options: a.options,
        until: Date.now() + a.duration * 1000,
        votes: {},
        done: {},
        errors: [],
      }
      savePoll()
    }
    return results
  }
  if (op === 'end') {
    await tick(true)
    return
  }
  if (op === 'dismiss') {
    if (polling) throw Error('Please retry in a moment')
    poll = null
    savePoll()
    return
  }
  if (op === 'send' || op === 'stream') {
    if (op === 'send' && !a.text?.trim()) throw Error('Enter a message')
    const reply = a.reply && message(a.reply)
    return each(a.ids, async (c) => {
      if (op === 'send' && !c.auth && senders.status(c))
        return senders.send(c, reply ? '@' + reply.name + ' ' + a.text : a.text)
      const native = reply?.c === c.id && c.platform !== 'YouTube' && reply.remote
      await action(c, {
        ...a,
        kind: op,
        remote: native || undefined,
        text: reply && !native ? '@' + reply.name + ' ' + a.text : a.text,
      })
      if (op === 'stream') {
        if (a.title) c.title = a.title
        if (a.category && c.platform !== 'YouTube') c.category = a.category
        refresh()
      }
    })
  }
  const c = find(id)
  if (op === 'youtubeTarget') {
    setYouTubeTarget(c, a.url, channels)
    delete c.title
    persist()
    counter.sync()
    start(c)
    return
  }
  if (op === 'openSender') return senders.connect(c, a.browser ?? senders.preferred(userAgent))
  if (op === 'showSender') return senders.show(c)
  if (op === 'confirmSender' || op === 'signInSender' || op === 'disconnectSender') {
    const browser = senders.browser(c)
    if (op === 'disconnectSender') senders.disconnect(c)
    else await senders.navigate(c, op === 'signInSender')
    c.startupBrowser = op === 'confirmSender' && senders.browser(c) === browser ? browser : null
    persist()
    refresh()
    return
  }
  if (op === 'oauth') return begin(c, a.client, a.secret, port)
  if (op === 'remove') {
    if (poll?.ids[id] && !poll.ended) throw Error('End or dismiss the poll first')
    senders.disconnect(c)
    revokeLocal(c)
    c.stop()
    if (prefs.spotlight?.c === id) {
      setSpotlight(null)
      broadcast('prefs', prefs)
    }
    channels.splice(channels.indexOf(c), 1)
    db.prepare('DELETE FROM messages WHERE c=?').run(id)
    persist()
    refresh()
    broadcast('removed', id)
    return
  }
  if (op === 'showReader') {
    if (!c.stop?.show) throw Error('Retry the built-in reader first.')
    c.stop.show()
    return
  }
  if (op === 'retry') {
    c.bridge = false
    persist()
    start(c)
    return
  }
  if (op === 'pair') {
    c.bridge = true
    persist()
    start(c)
    c.key = randomBytes(18).toString('hex')
    return c.key
  }
  if (op === 'auth') {
    const auth = await authorize(c, { token: a.token.trim(), client: a.client?.trim() })
    c.startupBrowser = null
    senders.disconnect(c)
    revokeLocal(c)
    c.auth = auth
    c.bridge = false
    persist()
    start(c)
    refresh()
    return
  }
  if (op === 'logout') {
    revokeLocal(c)
    start(c)
    refresh()
    return
  }
  if (op === 'viewers') return action(c, { kind: 'viewers' })
  if (op === 'profile') return action(c, { kind: 'profile', target: a.target })
  if (op === 'mod') {
    const m = message(a.mid)
    if (!m || m.c !== id) throw Error('Message unavailable')
    if (!['delete', 'timeout', 'ban'].includes(a.kind)) throw Error('Invalid action')
    if (a.kind === 'delete' ? !m.remote : !m.uid) throw Error('No platform ID for this action')
    const seconds = a.kind === 'timeout' ? 600 : undefined
    await action(c, { kind: a.kind, target: m.uid, remote: m.remote, seconds })
    if (a.kind === 'delete') update({ ...m, removed: { kind: 'Deleted', by: c.auth.login } })
    else remove(c, { uid: m.uid, timeout: seconds, by: c.auth.login })
    return
  }
  throw Error('Unknown operation')
}
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}
const server = createServer(async (req, res) => {
  const respond = (obj = null, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(obj))
  }
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  )
  if (
    req.headers.host === 'localhost:' + port &&
    req.method === 'GET' &&
    req.url.startsWith('/oauth?')
  ) {
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    try {
      await finish(new URL(req.url, origin).searchParams, channels, (c) => {
        c.startupBrowser = null
        senders.disconnect(c)
        persist()
        start(c)
        refresh()
      })
      res.end('Connected. Return to StreamSuite and close this tab.')
    } catch {
      res.end('Connection unsuccessful. Check the app settings and sign in again from StreamSuite.')
    }
    return
  }
  if (
    req.headers.host !== host ||
    (req.headers['sec-fetch-site'] === 'cross-site' && req.url !== '/bridge')
  )
    return respond({ error: 'Local access only' }, 403)
  try {
    const path = new URL(req.url, origin).pathname
    if (req.method === 'POST') {
      if (
        path === '/bridge'
          ? !/^(chrome-extension:\/\/[a-p]{32}|moz-extension:\/\/[a-f0-9-]{36})$/.test(
              req.headers.origin || '',
            )
          : req.headers.origin !== origin || (path !== '/api' && path !== '/speech')
      )
        return respond({ error: 'Origin denied' }, 403)
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += chunk
        if (body.length > 150000) throw Error('Request too large')
      }
      const a = JSON.parse(body)
      if (path === '/speech') {
        if (installer.current().phase === 'removing') throw Error('Voice pack is being removed.')
        const audio = await synthesize(a)
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' })
        return res.end(audio)
      }
      if (path === '/bridge') {
        const c = channels.find((c) => c.key && c.key === a.key && c.platform === a.platform)
        if (!c) throw Error('Pair this tab again using a new code')
        c.last = Date.now()
        if (c.status !== 'Connected') {
          c.status = 'Connected'
          c.note = 'Browser tab paired'
          refresh()
        }
        for (const m of (a.messages || []).slice(0, 100))
          add(c, {
            name: String(m.name || '').slice(0, 80),
            text: String(m.text || '').slice(0, 1500),
            event: ['Gift', 'Follow', 'Subscription', 'Super Chat', 'Raid', 'Cheer'].includes(m.event)
              ? m.event
              : '',
            detail: String(m.detail || '').slice(0, 140),
          })
        return respond({ channel: c.name })
      }
      return respond(await command(a, req.headers['user-agent']))
    }
    if (path === '/health') return respond({ service: 'StreamSuite', pid: process.pid })
    if (path === '/state')
      return respond({
        channels: safe(),
        viewerCounts: true,
        builtInReaders: true,
        browserSending: senders.names.length > 0,
        startupSending: true,
        senderBrowsers: senders.names,
        preferredBrowser: senders.preferred(req.headers['user-agent']),
        naturalVoices: naturalVoices(),
        voiceInstall: installer.current(),
        prefs,
        started,
        poll,
        messages: query('', [], 800),
        activity: query("WHERE json_extract(m,'$.event')!=''", [], 150),
      })
    if (path === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', Connection: 'keep-alive' })
      clients.add(res)
      // A download may have started or completed between /state and this connection.
      const status = installer.current()
      res.write(status.phase === 'idle'
        ? ':ready\n\n'
        : 'data: ' + JSON.stringify({ type: 'voiceInstall', payload: status }) + '\n\n')
      // A background sender can become ready between /state and subscription.
      if (channels.some(c => senders.status(c) || senders.error(c)))
        res.write('data: ' + JSON.stringify({ type: 'channels', payload: safe() }) + '\n\n')
      req.on('close', () => clients.delete(res))
      return
    }
    const file = ['/', '/chat', '/overlay', '/activity'].includes(path) ? '/index.html' : path
    if (!/^\/(?:avatars\/)?[\w.-]+$/.test(file) || !mime[extname(file)]) return respond(null, 404)
    const data = readFileSync(join(root, 'public', file))
    res.setHeader('Content-Type', mime[extname(file)])
    if (file !== '/index.html') res.setHeader('Cache-Control', 'private,no-cache')
    res.end(data)
  } catch (e) {
    respond({ error: e.code === 'ENOENT' ? 'Missing file' : e.message }, 400)
  }
})
server.listen(port, '127.0.0.1', () => {
  console.log('StreamSuite  ' + origin + '/chat')
  // Pairing codes expire on restart. Resume the public reader on every channel.
  for (const c of channels) c.bridge = false
  persist()
  channels.forEach(start)
  if (prefs.autoReconnectChats !== false) channels.forEach(c => senders.restore(c))
  if (!temp && port === 4788)
    startCounter(counter).catch((e) => console.error('Viewer counter failed to start', e.message))
})
