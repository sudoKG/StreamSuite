import test from 'node:test'
import assert from 'node:assert/strict'
import { parseChannel, connect } from '../providers.mjs'
import { discover, feedInfo, makeHandler, sseEvents } from '../rumble.mjs'

const parse = (s) => parseChannel('Rumble', s)
const page =
  '<title>Live &amp; direct</title><script>RumbleChat(\n "https://web7.rumble.com/chat/api",\n "https://web7.rumble.com/chat/api",\n 1234,\n 0)</script>'

test('Rumble input accepts public handles and broadcast URLs and discards private query parameters', () => {
  assert.equal(parse('@streamer').name, 'streamer')
  assert.equal(parse('https://rumble.com/user/streamer/live').route, 'user')
  assert.equal(parse('rumble.com/c/streamer').route, 'c')
  assert.equal(parse('https://www.rumble.com/streamer/live').name, 'streamer')
  assert.equal(
    parse('https://rumble.com/v1a2b3c-example.html?ref=discard').video,
    'v1a2b3c-example.html',
  )
  assert.throws(() => parse('https://rumble.com.evil.invalid/user/test'))
  assert.throws(() => parse('https://rumble.com/-livestream-api/get-data?key=private'))
  assert.throws(() => parse('https://rumble.com/c/x%2Ftest'))
  assert.equal(feedInfo(page.replaceAll('web7.rumble.com', 'invalid.example')), null)
  assert.equal(feedInfo(page).title, 'Live & direct')
})
test('Offline or missing channel waits for a new public broadcast', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<title>Offline</title>'))
  const result = await discover(parse('example'), new AbortController().signal)
  assert.equal(result, null)
})
test('Channel falls back to user route and connects without pairing or credentials', async (t) => {
  const paths = [],
    statuses = [],
    rows = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    paths.push(String(url))
    assert.equal(opts.headers?.Authorization, undefined)
    if (String(url).endsWith('/c/test/live')) return new Response('', { status: 404 })
    if (String(url).endsWith('/user/test/live')) return new Response(page)
    const data = {
      users: [{ id: '1', username: 'Someone' }],
      messages: [{ id: '2', user_id: '1', text: 'hi', time: '2026-12-31T00:00:00Z' }],
    }
    return new Response('data: ' + JSON.stringify({ type: 'init', data }) + '\n\n', {
      headers: { 'content-type': 'text/event-stream' },
    })
  })
  const stop = connect(parse('test'), {
    status: (s) => statuses.push(s),
    counts: () => {},
    add: (m) => rows.push(m),
    remove: () => {},
  })
  await new Promise((resolve) => setImmediate(resolve))
  stop()
  assert.deepEqual(paths, [
    'https://rumble.com/c/test/live',
    'https://rumble.com/user/test/live',
    'https://web7.rumble.com/chat/api/chat/1234/stream',
  ])
  assert.ok(statuses.includes('Connected'))
  assert.equal(statuses.at(-1), 'Retrying')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].name, 'Someone')
})
test('Split UTF-8, heartbeat, authors, duplicate messages, tips and removals', async () => {
  const rows = [],
    changes = []
  const handle = makeHandler('42', { add: (m) => rows.push(m), remove: (e) => changes.push(e) })
  const packet = {
    type: 'init',
    data: {
      users: [{ id: 1, username: 'Sky', 'image.1': 'https://example.org/avatar' }],
      messages: [{ id: '50', user_id: '1', text: 'Hi 🌊' }],
    },
  }
  const next = {
    type: 'messages',
    data: {
      messages: [
        ...packet.data.messages,
        { id: 51, user_id: 1, text: 'thanks', rant: { price_cents: 250 } },
      ],
    },
  }
  const encoded = new TextEncoder().encode(
    ':ping\r\n\r\ndata: ' +
      JSON.stringify(packet) +
      '\r\n\r\ndata: ' +
      JSON.stringify(next) +
      '\n\ndata: {"type":"delete_messages","data":{"ids":["50"]}}\n\n',
  )
  async function* parts() {
    for (const b of encoded) yield Uint8Array.of(b)
  }
  for await (const e of sseEvents(parts())) handle(e)
  assert.equal(rows.length, 2)
  assert.equal(rows[0].text, 'Hi 🌊')
  assert.equal(rows[1].name, 'Sky')
  assert.equal(rows[1].amount, 2.5)
  assert.equal(rows[1].event, 'Tip')
  assert.equal(changes[0].remote, rows[0].remote)
})
