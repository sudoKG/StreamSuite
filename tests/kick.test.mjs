import test from 'node:test'
import assert from 'node:assert/strict'
import { connect } from '../providers.mjs'

test('Kick history uses the channel ID, ignores unrelated rows and deduplicates messages', async (t) => {
  const urls = []
  const recent = {
    id: '2',
    chat_id: 42,
    content: 'hi',
    sender: { username: 'alice' },
    created_at: '2026-12-31T10:36:17Z',
  }
  const older = { ...recent, id: '1', chat_id: '42', created_at: '2026-12-31T10:27:27Z' }
  t.mock.method(globalThis, 'fetch', async (url) => {
    urls.push(url)
    return Response.json(
      url.endsWith('/history')
        ? { data: { messages: [recent, older, { ...recent, chat_id: 91, id: 'foreign' }, older] } }
        : { id: 42, chatroom: { id: 91 } },
    )
  })
  const messages = []
  const ready = Promise.withResolvers()
  const stop = connect(
    { platform: 'Kick', name: 'Test' },
    {
      add: (m) => messages.push(m.remote),
      counts() {},
      status: (s) => {
        if (s !== 'Connecting') ready.resolve(s)
      },
    },
  )
  t.after(stop)
  assert.equal(await ready.promise, 'Connected')
  assert.deepEqual(urls, [
    'https://kick.com/api/v2/channels/test',
    'https://web.kick.com/api/v1/chat/42/history',
  ])
  assert.deepEqual(messages, ['1', '2'])
})
