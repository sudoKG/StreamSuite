import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { Counter, combine, preferences, sourceFor, viewerServer } from '../tally.mjs'
import { defaults } from '../public/appearance.mjs'

test('counter follows StreamSuite channels with public data and falls back to Rumble profiles', async () => {
  const channels = ['Twitch', 'Kick', 'YouTube', 'Rumble'].map((platform) => ({
    platform,
    id: platform,
    name: 'example',
  }))
  const calls = []
  const counter = new Counter(
    () => channels,
    () => {},
    async (url) => {
      calls.push(url)
      if (url.includes('decapi.me/')) return new Response('12')
      if (url.includes('kick.com/')) return Response.json({ data: { is_live: true, viewers: 4 } })
      if (url.includes('youtube.com/@example/live')) {
        const main = {
          videoPrimaryInfoRenderer: {
            viewCount: { videoViewCountRenderer: { isLive: true, originalViewCount: '9' } },
          },
        }
        const page = {
          contents: { twoColumnWatchNextResults: { results: { results: { contents: [main] } } } },
        }
        return new Response('<script>var ytInitialData = ' + JSON.stringify(page) + ';</script>')
      }
      if (url === 'https://rumble.com/c/example/livestreams') return new Response('', { status: 404 })
      if (url === 'https://rumble.com/user/example/livestreams') {
        const v = { id: 1, object_type: 'video', live: true, watching_now: 7, views: 9000 }
        const items = [v, v, { ...v, id: 2, live_placeholder: true }, { ...v, id: 3, live: false }]
        return new Response(
          '<rum-videos-grid><script type="application/json">' +
            JSON.stringify({ items }) +
            '</script></rum-videos-grid>',
        )
      }
      throw Error(url)
    },
  )
  counter.sync()
  counter.sync()
  await Promise.all([...counter.sources.values()].map((s) => s.pending))
  assert.deepEqual(
    counter.rows().map((r) => r.count),
    [12, 4, 9, 7],
  )
  assert.equal(combine(counter.rows(), defaults).total, 32)
  channels.pop()
  counter.sync()
  assert.equal(calls.length, 5)
  assert.equal(counter.sources.size, 3)
  assert.equal(sourceFor({ platform: 'YouTube', video: '12345678901' }).channel, '12345678901')
  assert.equal(
    sourceFor({ platform: 'Rumble', name: 'test', route: 'user' }).channel,
    'https://rumble.com/user/test',
  )
})

test('offline, unavailable and excluded channels have distinct totals', () => {
  const a = { id: 'a', platform: 'Kick', count: null }
  const b = { ...a, id: 'b', count: 0 }
  const c = { ...a, id: 'c', count: 7 }
  assert.equal(combine([a], defaults).total, null)
  assert.equal(combine([a, b, c], defaults, ['c']).total, 0)
  assert.deepEqual(combine([a, b, c, { ...c, id: 'd' }], defaults).parts, [
    { platform: 'Kick', count: 14 },
  ])
  assert.throws(() => preferences({ style: { size: 999 }, excluded: [] }))
})

test('OBS receives only saved styles and included counts, never channel details', async (t) => {
  const rows = [
    { id: 'a', name: 'example', platform: 'Twitch', count: 24 },
    { id: 'b', name: 'example2', platform: 'Kick', count: 7 },
  ]
  let saved
  const server = viewerServer(
    { rows: () => rows, sync() {} },
    { style: defaults, excluded: [] },
    (next) => {
      saved = next
    },
  )
  server.listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  const post = (value, origin = base) =>
    fetch(base + '/api/save', {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    })
  const read = () => fetch(base + '/api/overlay').then((r) => r.json())
  assert.match(await (await fetch(base + '/')).text(), /counter-editor.js/)
  assert.match(await (await fetch(base + '/overlay')).text(), /counter.js/)
  assert.equal((await read()).total, 31)
  const changes = {
    excluded: ['a'],
    style: { label: 'WATCHING', layout: 'both', direction: 'column', hideZero: true },
  }
  assert.equal((await post(changes, 'https://example.org')).status, 403)
  assert.equal((await post({ ...changes, excluded: ['a', 'b'] })).status, 400)
  assert.equal((await post({ ...changes, style: { opacity: 101 } })).status, 400)
  assert.equal(saved, undefined)
  assert.equal((await post(changes)).status, 200)
  assert.deepEqual(saved, preferences(changes))
  assert.deepEqual(await read(), {
    total: 7,
    parts: [{ platform: 'Kick', count: 7 }],
    style: { ...defaults, ...changes.style },
  })
})
