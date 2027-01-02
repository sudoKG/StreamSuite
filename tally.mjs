import { createServer } from 'node:http'
import { readFileSync, writeFileSync, mkdirSync, renameSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, extname } from 'node:path'
import { Source, configFor, platforms } from './tally-platforms.mjs'
import { defaults, validateStyle } from './public/appearance.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))
const filename = join(root, 'data', 'viewer-counter.json')
export const counterPort = 4789
const initial = { style: { ...defaults, color: '#b4f66d' }, excluded: [] }

export function sourceFor(c) {
  const p = c.platform.toLowerCase()
  if (!platforms.includes(p)) return null
  if (p === 'rumble' && c.video) return null
  let input = c.name
  if (p === 'youtube' && c.video) input = 'https://youtu.be/' + c.video
  if (p === 'rumble' && c.route === 'user') input = 'https://rumble.com/user/' + c.name
  const settings = configFor(p, { channel: input })
  if (p === 'rumble') settings.tryUser = !c.route
  return settings
}

export function combine(rows, style, excluded = []) {
  const byPlatform = new Map()
  let total = null
  for (const row of rows) {
    if (excluded.includes(row.id)) continue
    if (!byPlatform.has(row.platform)) byPlatform.set(row.platform, null)
    if (row.count === null) continue
    total = (total ?? 0) + row.count
    byPlatform.set(row.platform, (byPlatform.get(row.platform) ?? 0) + row.count)
  }
  const parts = Array.from(byPlatform, ([platform, count]) => ({ platform, count }))
  return { total, parts, style }
}

export function preferences(value) {
  if (
    !Array.isArray(value?.excluded) ||
    !value.excluded.every((x) => typeof x === 'string' && /^[\w-]{1,64}$/.test(x))
  )
    throw Error('Invalid selection')
  const style = validateStyle({ ...defaults, ...value.style })
  return { style, excluded: [...new Set(value.excluded)] }
}
function save(value) {
  mkdirSync(join(root, 'data'), { recursive: true })
  writeFileSync(filename + '.tmp', JSON.stringify(value, null, 2))
  renameSync(filename + '.tmp', filename)
}
async function load() {
  if (existsSync(filename)) return preferences(JSON.parse(readFileSync(filename, 'utf8')))
  // Import only the appearance, once. Leave the old server and its configuration intact.
  let value = initial
  try {
    const response = await fetch('http://127.0.0.1:17861/api/overlay', {
      redirect: 'error',
      signal: AbortSignal.timeout(1200),
    })
    const { style } = await response.json()
    value = preferences({ style: validateStyle(style), excluded: [] })
  } catch {}
  save(value)
  return value
}

export class Counter {
  constructor(getChannels, onChange = () => {}, request = fetch) {
    this.getChannels = getChannels
    this.onChange = onChange
    this.request = request
    this.sources = new Map()
  }
  sync(force = false) {
    const channels = this.getChannels()
    const keep = new Set()
    for (const c of channels) {
      if (!platforms.includes(c.platform.toLowerCase())) continue
      keep.add(c.id)
      let source = this.sources.get(c.id)
      if (source && c.platform === 'YouTube' && source.videoTarget !== c.video) {
        this.sources.delete(c.id)
        source = null
      }
      if (!source) {
        let settings
        try {
          settings = sourceFor(c)
        } catch {}
        if (!settings) continue
        source = new Source(c.platform.toLowerCase(), settings, this.request)
        if (c.platform === 'YouTube') source.videoTarget = c.video
        this.sources.set(c.id, source)
      }
      if (source.pending) continue
      const before = source.result
      source.refresh(force)?.then(() => {
        if (
          this.sources.get(c.id) === source &&
          (source.result.count !== before.count || source.result.status !== before.status)
        )
          this.onChange()
      })
    }
    for (const id of this.sources.keys()) if (!keep.has(id)) this.sources.delete(id)
  }
  read(c) {
    const source = this.sources.get(c.id)
    const result = source?.result
    if (result?.count != null) return result
    const managed = ['X', 'TikTok'].includes(c.platform)
    if (Number.isSafeInteger(c.viewers) && c.viewers >= 0 &&
        (c.status === 'Connected' || (managed && !c.bridge && c.status === 'Waiting')))
      return { count: c.viewers, status: 'StreamSuite' }
    if (managed) return { count: null, status: 'Count unavailable' }
    return result || { status: c.video ? 'Use a channel link' : 'Count unavailable', count: null }
  }
  rows() {
    return this.getChannels()
      .filter((c) => platforms.includes(c.platform.toLowerCase()) || ['X', 'TikTok'].includes(c.platform))
      .map((c) => ({
        id: c.id,
        platform: c.platform,
        name: c.name,
        ...this.read(c),
        checking: !!this.sources.get(c.id)?.pending,
      }))
  }
}

const assets = new Map(
  Object.entries({
    '/': 'counter-editor.html',
    '/overlay': 'viewers.html',
    '/counter.js': 'counter.js',
    '/counter.css': 'counter.css',
    '/counter-editor.js': 'counter-editor.js',
    '/counter-editor.css': 'counter-editor.css',
    '/counter-scene.js': 'counter-scene.js',
    '/appearance.mjs': 'appearance.mjs',
    '/ui.js': 'ui.js',
    '/mark.svg': 'mark.svg',
    '/inter.woff2': 'inter.woff2',
    '/icons.svg': 'icons.svg',
  }),
)
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}

export function viewerServer(counter, settings = initial, persist = save) {
  let lastForce = 0
  const timer = setInterval(() => counter.sync(), 1500)
  timer.unref()
  const server = createServer(async (req, res) => {
    const reply = (value, code = 200, type = 'application/json') => {
      res.writeHead(code, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy':
          "default-src 'self'; style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
      })
      res.end(type === 'application/json' ? JSON.stringify(value) : value)
    }
    const host = '127.0.0.1:' + server.address().port
    if (req.headers.host !== host) return reply({}, 403)
    try {
      const path = new URL(req.url, 'http://' + host).pathname
      if (req.method === 'GET' && assets.has(path)) {
        const file = assets.get(path)
        return reply(readFileSync(join(root, 'public', file)), 200, mime[extname(file)])
      }
      if (req.method === 'GET' && path === '/health')
        return reply({ service: 'StreamSuite counter', pid: process.pid })
      if (req.method === 'GET' && (path === '/api/status' || path === '/api/overlay')) {
        const rows = counter.rows()
        const output = combine(rows, settings.style, settings.excluded)
        return reply(path === '/api/status' ? { ...output, rows, excluded: settings.excluded } : output)
      }
      if (req.method !== 'POST' || !['/api/save', '/api/refresh'].includes(path)) return reply({}, 404)
      if (req.headers.origin !== 'http://' + host || req.headers['content-type'] !== 'application/json')
        return reply({}, 403)
      let data = ''
      for await (const chunk of req.setEncoding('utf8')) {
        data += chunk
        if (data.length > 16000) return reply({}, 413)
      }
      if (path === '/api/refresh') {
        if (Date.now() - lastForce >= 5000) {
          counter.sync(true)
          lastForce = Date.now()
        }
      } else {
        const next = preferences(JSON.parse(data))
        const rows = counter.rows()
        if (rows.length && rows.every((c) => next.excluded.includes(c.id)))
          return reply({ error: 'Select at least one channel.' }, 400)
        try {
          persist(next)
        } catch {
          return reply({ error: 'Could not save the viewer counter settings.' }, 500)
        }
        settings = next
      }
      reply({ ok: true })
    } catch {
      reply({ error: 'Check the counter settings.' }, 400)
    }
  })
  server.on('listening', () => counter.sync())
  server.on('close', () => clearInterval(timer))
  return server
}
export async function startCounter(counter) {
  const config = await load()
  const server = viewerServer(counter, config)
  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE')
      setTimeout(() => server.listen(counterPort, '127.0.0.1'), 4000).unref()
    else console.error('Counter unavailable', error.code)
  })
  server.listen(counterPort, '127.0.0.1', () =>
    console.log('Viewer counter  http://127.0.0.1:' + counterPort + '/'),
  )
  return server
}

// A temporary companion for an already running version of StreamSuite. Disappears
// when that instance exits. Future starts run the counter in the chat process.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const base = 'http://127.0.0.1:4788'
  const health = () =>
    fetch(base + '/health', { signal: AbortSignal.timeout(3000) }).then((r) => r.json())
  const current = await health()
  if (current.service !== 'StreamSuite') throw Error('Start StreamSuite first')
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(join(root, 'data', 'streamsuite.sqlite'), { readOnly: true })
  const read = db.prepare("SELECT v FROM kv WHERE k='channels'")
  let channels = []
  const reload = () => {
    channels = JSON.parse(read.get()?.v || '[]')
  }
  reload()
  await startCounter(new Counter(() => channels))
  let missed = 0
  setInterval(async () => {
    try {
      if ((await health()).pid !== current.pid) process.exit(0)
      reload()
      missed = 0
    } catch {
      if (++missed > 2) process.exit(0)
    }
  }, 2000)
}
