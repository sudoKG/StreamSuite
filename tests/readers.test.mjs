import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { setImmediate as turn } from 'node:timers/promises'
import { parseChannel } from '../providers.mjs'
import { liveURL, liveCount, readLivePage } from '../readers/index.mjs'
import { Counter, combine } from '../tally.mjs'

test('X and TikTok handles and broadcast links only target the intended service', () => {
  for (const input of ['@a.b', 'a.b', 'https://www.tiktok.com/@a.b/live?lang=en']) {
    assert.equal(liveURL(parseChannel('TikTok', input)), 'https://www.tiktok.com/@a.b/live')
  }
  for (const input of ['@test_one', 'x.com/test_one', 'https://twitter.com/test_one/']) {
    assert.equal(liveURL(parseChannel('X', input)), 'https://x.com/test_one')
  }
  const live = parseChannel('X', 'https://x.com/i/broadcasts/ABCdef123?t=2')
  assert.equal(live.video, 'ABCdef123')
  assert.equal(liveURL(live), 'https://x.com/i/broadcasts/ABCdef123')
  for (const input of [
    'https://x.com/i/broadcasts/',
    'https://fake.com/user',
    'x.com/user/status/123',
    'x.com/messages',
    '../test',
  ]) {
    assert.throws(() => parseChannel('X', input))
  }
  assert.throws(() => parseChannel('TikTok', 'https://tiktok.com.example.org/@test/live'))
  assert.throws(() => parseChannel('TikTok', 'https://www.tiktok.com/@test/video/123'))
})

test('Only current audiences contribute to the combined counter and OBS', () => {
  assert.equal(liveCount('1,234 viewers'), 1234)
  assert.equal(liveCount('1.5K'), 1500)
  assert.equal(liveCount('27 watching now'), 27)
  assert.equal(liveCount('0'), 0)
  for (const label of ['40 views', '21 likes', '1,22', '8.1', '12 comments', '-1', null])
    assert.equal(liveCount(label), null)
  const feeds = [
    { platform: 'TikTok', id: 'a', status: 'Connected', viewers: 23 },
    { platform: 'X', id: 'b', status: 'Connected', viewers: null },
  ]
  const counter = new Counter(() => feeds)
  counter.sync()
  assert.equal(counter.sources.size, 0)
  assert.equal(combine(counter.rows(), {}).total, 23)
  feeds[1].viewers = 5
  assert.equal(combine(counter.rows(), {}).total, 28)
  assert.equal(combine(counter.rows(), {}, ['b']).total, 23)
  feeds[0].status = 'Sign in'
  assert.equal(combine(counter.rows(), {}).total, 5)
})

async function fixture(t, platform, input) {
  const child = new EventEmitter()
  child.stdin = new PassThrough()
  child.stdout = new PassThrough()
  child.kill = () => child.emit('exit', 0)
  const statuses = [],
    counts = [],
    messages = [],
    commands = []
  child.stdin.on('data', (d) => commands.push(d.toString().trim()))
  const stop = readLivePage(
    parseChannel(platform, input),
    {
      status: (s) => statuses.push(s),
      counts: (n) => counts.push(n),
      add: (m) => messages.push(m),
    },
    async () => ({ root: 'test', exe: 'test' }),
    () => child,
  )
  t.after(() => {
    stop()
    child.kill()
  })
  await turn()
  const feed = (obj) => child.stdout.write(JSON.stringify(obj) + '\n')
  return { feed, statuses, counts, messages, commands, stop }
}

test('X discovers a live link only on the specified profile and ignores other broadcasts', async (t) => {
  const { feed, statuses, counts, messages, commands, stop } = await fixture(t, 'X', '@demo')
  stop.show()
  feed({ state: 'login' })
  assert.equal(statuses.at(-1), 'Sign in')
  feed({ state: 'profile', profile: 'someone', broadcast: 'wrong123' })
  feed({ state: 'profile', profile: 'demo', broadcast: 'abc123' })
  assert.deepEqual(commands, ['show', 'broadcast:abc123'])
  const row = {
    state: 'chat',
    room: 'abc123',
    messages: [{ name: 'Test', text: 'hello' }],
    count: '14',
  }
  feed({ ...row, room: 'different' })
  feed(row)
  assert.equal(messages.length, 1)
  assert.equal(statuses.at(-1), 'Connected')
  feed({ state: 'ended', room: 'abc123' })
  assert.deepEqual(counts, [14, null])
  assert.equal(statuses.at(-1), 'Waiting')
  stop()
  feed(row)
  assert.equal(messages.length, 1)
})

test('TikTok keeps chat and visible events scoped to the requested account', async (t) => {
  const { feed, counts, messages } = await fixture(t, 'TikTok', '@demo')
  const row = {
    state: 'chat',
    room: 'Demo',
    count: '3K',
    messages: [
      { name: 'a', text: 'hi' },
      { name: 'b', text: 'sent a gift', event: 'Gift' },
      { name: 'c', text: 'followed', event: 'Follow' },
      { name: 'x', text: '' },
    ],
  }
  feed({ ...row, room: 'elsewhere' })
  feed(row)
  feed({ state: 'login' })
  assert.deepEqual(counts, [3000, null])
  assert.deepEqual(
    messages.map((m) => m.event),
    ['', 'Gift', 'Follow'],
  )
})
