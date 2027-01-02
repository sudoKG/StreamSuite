import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as flush } from 'node:timers/promises'
import { connect, parseChannel, setYouTubeTarget } from '../providers.mjs'
import { broadcast, chatContinuation, selectLiveChat } from '../youtube.mjs'
import { Counter } from '../tally.mjs'

const scheduled = 'Scheduled01'
const active = 'ActiveNow02'
const watch = (id) => 'https://www.youtube.com/watch?v=' + id
function page(id, live) {
  const options = ['Top chat', 'Live chat'].map((title, i) => ({
    title,
    continuation: { reloadContinuationData: { continuation: (i ? 'live-' : 'top-') + id } },
  }))
  const liveChatRenderer = {
    continuations: [options[0].continuation],
    header: {
      liveChatHeaderRenderer: { viewSelector: { sortFilterSubMenuRenderer: { subMenuItems: options } } },
    },
  }
  const data = { contents: { twoColumnWatchNextResults: { conversationBar: { liveChatRenderer } } } }
  return (
    '<link rel="canonical" href="' +
    watch(id) +
    '">' +
    JSON.stringify({
      liveBroadcastDetails: { isLiveNow: live },
      isUpcoming: !live,
      INNERTUBE_API_KEY: 'test',
      INNERTUBE_CONTEXT_CLIENT_VERSION: 'test',
    }) +
    '<script>var ytInitialData = ' +
    JSON.stringify(data) +
    ';</script>'
  )
}

test('use the initial feed to select Live chat and keep the default on failure', async (t) => {
  const html = page(scheduled, false)
  assert.deepEqual(broadcast(html), { id: scheduled, live: false, scheduled: true })
  assert.equal(chatContinuation(html), 'top-' + scheduled)
  assert.equal(chatContinuation('{"continuation":"unrelated"}'), undefined)
  const live = { title: 'Live chat', continuation: { reloadContinuationData: { continuation: 'full' } } }
  const menu = { sortFilterSubMenuRenderer: { subMenuItems: [live] } }
  const header = { liveChatHeaderRenderer: { viewSelector: menu } }
  const first = Response.json({ continuationContents: { liveChatContinuation: { header } } })
  const next = Response.json({ continuationContents: { liveChatContinuation: { continuations: [{}] } } })
  const opts = { body: '{}', signal: new AbortController().signal }
  const request = t.mock.method(globalThis, 'fetch', async () => next)
  assert.equal(await selectLiveChat(first, 'chat', opts), next)
  assert.equal(JSON.parse(request.mock.calls[0].arguments[1].body).continuation, 'full')
  request.mock.mockImplementation(async () => new Response(null, { status: 400 }))
  assert.equal(await selectLiveChat(first, 'chat', opts), first)
  assert.ok((await first.json()).continuationContents)
})

test('stream URLs can be pinned and released without replacing the channel or sign-in', () => {
  const c = { ...parseChannel('YouTube', '@example'), id: 'my-room', startupBrowser: 'Firefox' }
  const original = { ...c, bridge: false }
  const other = parseChannel('YouTube', watch(active))
  for (const url of [
    watch(scheduled) + '&t=20',
    'youtu.be/' + scheduled + '?si=share',
    'https://www.youtube.com/live/' + scheduled + '?feature=share',
    'https://www.youtube.com/live_chat?is_popout=1&v=' + scheduled,
  ]) {
    setYouTubeTarget(c, url, [c, other])
    assert.equal(c.video, scheduled)
    assert.equal(c.name, 'example')
  }
  for (const invalid of [
    '@handle',
    'https://example.org/watch?v=' + active,
    'https://youtu.be/bad',
    watch(active),
  ])
    assert.throws(() => setYouTubeTarget(c, invalid, [c, other]))
  assert.equal(c.video, scheduled)
  setYouTubeTarget(c, '', [c, other])
  assert.deepEqual(c, original)
  setYouTubeTarget(other, watch(scheduled), [c, other])
  assert.equal(other.name, scheduled)
  assert.throws(() => setYouTubeTarget(other, '', [other]))
})

test('a working waiting room switches to the live broadcast, a pinned URL stays put', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let html = page(scheduled, false)
  const tokens = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (opts.method !== 'POST')
      return new Response(url === watch(scheduled) ? page(scheduled, false) : html)
    const { continuation } = JSON.parse(opts.body)
    tokens.push(continuation)
    return Response.json({
      continuationContents: {
        liveChatContinuation: {
          continuations: [{ timedContinuationData: { continuation } }],
        },
      },
    })
  })
  const channel = parseChannel('YouTube', '@example')
  const pinned = parseChannel('YouTube', watch(scheduled))
  for (const c of [channel, pinned]) {
    const stop = connect(c, { status: (status, note) => Object.assign(c, { status, note }) })
    t.after(stop)
  }
  await flush()
  assert.equal(channel.liveId, scheduled)
  assert.match(channel.note, /Scheduled/)
  assert.equal(pinned.liveId, scheduled)
  html = ''
  t.mock.timers.tick(30000)
  await flush()
  assert.equal(channel.status, 'Connected')
  html = page(active, true)
  t.mock.timers.tick(30000)
  await flush()
  assert.equal(channel.liveId, active)
  assert.equal(channel.status, 'Connected')
  assert.ok(tokens.includes('top-' + active))
  assert.equal(pinned.liveId, scheduled)
})

test('the signed-in reader discards the old chat and page token on a broadcast change', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 100000 })
  const c = { ...parseChannel('YouTube', '@example'), auth: { token: 'mock' } }
  const requests = []
  let id = scheduled
  t.mock.method(globalThis, 'fetch', async (url) => {
    const { pathname, searchParams } = new URL(url)
    if (pathname === '/@example/live') return new Response(page(id, id === active))
    if (pathname.endsWith('/videos')) {
      const activeLiveChatId = 'chat-' + searchParams.get('id')
      return Response.json({ items: [{ snippet: {}, liveStreamingDetails: { activeLiveChatId } }] })
    }
    requests.push([searchParams.get('liveChatId'), searchParams.get('pageToken')])
    return Response.json({ items: [], nextPageToken: 'old', pollingIntervalMillis: 5000 })
  })
  const stop = connect(c, { status() {}, counts() {} })
  t.after(stop)
  await flush()
  id = active
  t.mock.timers.tick(95000)
  await flush()
  assert.deepEqual(requests, [
    ['chat-' + scheduled, null],
    ['chat-' + active, null],
  ])
})

test('viewer count follows URL changes on the same saved channel', async () => {
  const channel = { ...parseChannel('YouTube', '@example'), id: 'room' }
  const urls = []
  const counter = new Counter(
    () => [channel],
    () => {},
    async (url) => {
      urls.push(url)
      return new Response(page(active, true))
    },
  )
  for (const url of ['', watch(active), '']) {
    setYouTubeTarget(channel, url, [channel])
    counter.sync()
    await counter.sources.get(channel.id).pending
  }
  assert.equal(urls.length, 3)
  assert.equal(urls[0], urls[2])
  assert.ok(urls[1].startsWith(watch(active)))
})
