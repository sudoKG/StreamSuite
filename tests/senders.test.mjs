import test from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { chatURL, matches, submit } from '../senders/chat.mjs'
import { chatWindows } from '../senders/index.mjs'
import { canSend, senderPanel, browserPicker, firefoxShortcuts } from '../public/senders.js'

test('Firefox remembers confirmed channels only and reconnects without sending a message', async () => {
  const values = new Map()
  const storage = {
    getItem: (key) => values.get(key),
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  }
  const calls = []
  const request = async (op, args) => calls.push([op, args])
  const c = { id: 'channel1', platform: 'Kick' }
  const login = { ...c, sender: 'Sign in', senderBrowser: 'Firefox' }
  const first = firefoxShortcuts(storage, request)
  await first.open(c, 'Firefox')
  assert.equal(calls.length, 1)
  assert.equal(first.saved(c.id), false)
  await first.confirm({ ...login, senderBrowser: 'Chrome' })
  assert.equal(first.saved(c.id), false)
  await first.confirm(login)
  assert.deepEqual([...values.values()], ['1'])
  const next = firefoxShortcuts(storage, request)
  assert.deepEqual(next.available([c, login, { ...c, account: 'me' }, { ...c, id: 'other' }]), [c])
  assert.match(senderPanel(c, true, next.saved(c.id)), /Reconnect Kick/)
  calls.length = 0
  await Promise.all([next.open(c, 'Firefox'), next.open(c, 'Firefox')])
  assert.deepEqual(calls, [
    ['openSender', { id: c.id, browser: 'Firefox' }],
    ['confirmSender', { id: c.id }],
  ])
  calls.length = 0
  await next.open(c, 'Edge')
  await next.open(c, 'Firefox', true)
  assert.deepEqual(
    calls.map(([op]) => op),
    ['openSender', 'openSender'],
  )
  next.forget(c.id)
  assert.equal(values.size, 0)
  const failed = firefoxShortcuts(storage, async () => {
    throw Error('Offline')
  })
  await assert.rejects(failed.confirm(login), /Offline/)
  assert.equal(values.size, 0)
})

const channels = [
  { platform: 'Twitch', name: 'test1' },
  { platform: 'YouTube', name: 'test2', liveId: 'abcde012345' },
  { platform: 'Kick', name: 'test3' },
]

test('Sending requires a supported channel, exact destination and current video', () => {
  const [tw, yt, k] = channels
  assert.equal(chatURL(tw), 'https://www.twitch.tv/popout/test1/chat')
  assert.equal(chatURL(k), 'https://kick.com/popout/test3/chat')
  assert.equal(matches('https://kick.com/popout/Test3/chat/', chatURL(k)), true)
  assert.equal(matches('https://kick.com/popout/other/chat', chatURL(k)), false)
  assert.equal(matches('https://kick.com.example.org/popout/test3/chat', chatURL(k)), false)
  assert.equal(matches('https://www.youtube.com/live_chat?v=abcde012345', chatURL(yt)), true)
  assert.equal(matches(chatURL(yt) + '&v=another', chatURL(yt)), false)
  assert.throws(() => chatURL({ platform: 'YouTube' }), /Waiting/)
  assert.throws(() => chatURL({ platform: 'Rumble' }), /unavailable/)
  assert.equal(canSend({ ...k, sender: 'Sign in' }), false)
  assert.equal(canSend({ ...k, sender: 'Ready' }), true)
  assert.equal(canSend({ ...k, account: 'me' }), true)
  assert.match(senderPanel({ ...tw, sender: 'Sign in', name: '<test>' }), /&lt;test&gt;/)
})

function simulated(c) {
  const location = { href: chatURL(c) }
  let clicks = 0
  const editor = {
    innerText: '',
    isContentEditable: true,
    getClientRects: () => [{}],
    getAttribute: () => null,
    focus() {},
    querySelector: () => null,
    dispatchEvent: () => true,
  }
  const button = {
    innerText: 'Chat',
    closest: () => null,
    click() {
      clicks++
      editor.innerText = ''
    },
  }
  const document = {
    activeElement: editor,
    querySelectorAll: (selector) => (selector.includes('contenteditable') ? [editor] : [button]),
    execCommand: (_, __, text) => {
      editor.innerText = text
    },
  }
  const page = {
    inspect: (allowed, script) =>
      allowed(location.href)
        ? runInNewContext(script, {
            location,
            URL,
            document,
            DataTransfer: class {
              setData() {}
            },
            ClipboardEvent: class {},
          })
        : 'Return to chat',
  }
  return { page, editor, button, location, clicks: () => clicks }
}

for (const c of channels)
  test(c.platform + ' submits plain text exactly once and protects existing drafts', async () => {
    const { page, editor, clicks } = simulated(c)
    const url = chatURL(c)
    editor.innerText = 'unfinished'
    await assert.rejects(submit(page, c, url, 'hello'), /existing draft/)
    assert.equal(editor.innerText, 'unfinished')
    editor.innerText = ''
    await assert.rejects(submit(page, c, url, '/ban test'), /commands/)
    assert.equal(clicks(), 0)
    assert.equal(await submit(page, c, url, 'hello "chat" 🥑'), 'Submitted in browser')
    assert.equal(clicks(), 1)
  })

test('A changed destination or disabled submit button never posts', async () => {
  const c = channels[2],
    url = chatURL(c)
  const { page, location, clicks } = simulated(c)
  const first = submit(page, c, url, 'test')
  location.href = 'https://kick.com/popout/other/chat'
  await assert.rejects(first, /Could not submit/)
  const other = simulated(c)
  other.button.disabled = true
  await assert.rejects(submit(other.page, c, url, 'test'), /Could not submit/)
  assert.equal(clicks() + other.clicks(), 0)
  await assert.rejects(
    submit(other.page, channels[1], chatURL({ ...channels[1], liveId: 'abcde012346' }), 'test'),
    /changed/,
  )
})

test('Only explicit sign-in confirmation enables a window, and disconnect leaves the reader alone', async (t) => {
  const c = channels[0]
  const { page } = simulated(c)
  let stopped = false,
    opened
  const root = process.env.LOCALAPPDATA
  process.env.LOCALAPPDATA ||= 'test'
  t.after(() => {
    if (root === undefined) delete process.env.LOCALAPPDATA
  })
  const sender = chatWindows(() => {}, new Map([['Chrome', 'test']]), {
    Chrome: () => ({
      open: async (url) => {
        opened = url
        return {
          ...page,
          show: async () => {},
          navigate: async (u) => {
            opened = u
          },
          check: async () => true,
          close: () => {
            stopped = true
          },
        }
      },
    }),
  })
  await sender.connect(c)
  t.after(() => sender.disconnect(c))
  assert.equal(opened, 'https://www.twitch.tv/')
  assert.equal(sender.status(c), 'Sign in')
  await assert.rejects(sender.send(c, 'test'), /Finish connecting/)
  await sender.navigate(c, false)
  assert.equal(opened, chatURL(c))
  assert.equal(sender.status(c), 'Checking chat')
  sender.disconnect(c)
  assert.equal(stopped, true)
  assert.equal(sender.status(c), undefined)
  assert.equal(c.auth, undefined)
})

test('Browser choice follows the dashboard, stays local and never silently substitutes Chrome for Firefox', async () => {
  const paths = new Map([
    ['Chrome', 'chrome'],
    ['Edge', 'edge'],
    ['Firefox', 'firefox'],
  ])
  const missing = chatWindows(() => {}, new Map([['Chrome', 'chrome']]))
  const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0'
  const calls = []
  const stopped = {}
  const mock = (exe, profile, close) => {
    calls.push([exe, profile])
    stopped[exe] = close
    return { open: async () => ({ show() {}, close() {}, check: async () => true }), close }
  }
  const sender = chatWindows(() => {}, paths, { Chrome: mock, Firefox: mock, Edge: mock })
  assert.equal(sender.preferred(ua), 'Firefox')
  assert.equal(sender.preferred('Chrome/160.0 Edg/160.0'), 'Edge')
  assert.equal(sender.preferred('Chrome/160.0'), 'Chrome')
  assert.match(
    browserPicker({ senderBrowsers: sender.names, preferredBrowser: 'Firefox' }),
    /value="Firefox" selected/,
  )
  assert.match(
    browserPicker({ senderBrowsers: sender.names, preferredBrowser: 'Firefox' }, 'Edge'),
    /value="Edge" selected/,
  )
  await assert.rejects(missing.connect(channels[0], missing.preferred(ua)), /unavailable/)
  await assert.rejects(sender.connect(channels[0], 'unknown.exe'), /unavailable/)
  const root = process.env.LOCALAPPDATA
  process.env.LOCALAPPDATA ||= 'test'
  try {
    await sender.connect(channels[0], sender.preferred(ua))
    await sender.connect(channels[1], 'Chrome')
    await sender.connect(channels[2], 'Firefox')
    assert.deepEqual(
      calls.map(([exe]) => exe),
      ['firefox', 'chrome'],
    )
    assert.match(calls[0][1], /ChatFirefox$/)
    assert.notEqual(calls[0][1], calls[1][1])
    assert.equal(sender.browser(channels[0]), 'Firefox')
    stopped.firefox()
    assert.equal(sender.status(channels[0]), undefined)
    assert.equal(sender.status(channels[2]), undefined)
    assert.equal(sender.status(channels[1]), 'Sign in')
  } finally {
    await sender.close()
    if (root === undefined) delete process.env.LOCALAPPDATA
  }
})

test('Only previously confirmed, unmigrated Firefox channels are imported', async () => {
  const requests = []
  const shortcuts = firefoxShortcuts(
    { getItem: (key) => (key.endsWith('.new') ? null : '1') },
    (op, data) => requests.push({ op, ...data }),
  )
  const live = {
    startupSending: true,
    senderBrowsers: ['Firefox'],
    channels: [
      { id: 'saved', platform: 'Kick' },
      { id: 'disabled', platform: 'Kick', startupBrowser: null },
      { id: 'other', platform: 'YouTube', startupBrowser: 'Edge' },
      { id: 'active', platform: 'Twitch', sender: 'Ready' },
      { id: 'new', platform: 'Twitch' },
      { id: 'read-only', platform: 'Rumble' },
    ],
  }
  await shortcuts.importSaved({ ...live, startupSending: false })
  await shortcuts.importSaved({ ...live, senderBrowsers: ['Chrome'] })
  await shortcuts.importSaved(live)
  assert.deepEqual(requests, [{ op: 'importFirefoxChats', ids: ['saved'] }])
})

test('Startup opens each saved chat once and waits for a live YouTube ID', async (t) => {
  const opened = []
  const navigated = []
  const root = process.env.LOCALAPPDATA
  process.env.LOCALAPPDATA ||= 'test'
  const sender = chatWindows(() => {}, new Map([['Firefox', 'test']]), {
    Firefox: () => ({
      async open(url) {
        opened.push(url)
        return {
          close() {},
          check: async () => true,
          inspect: async () => 'Ready',
          navigate: async (url) => navigated.push(url),
        }
      },
    }),
  })
  const [tw, yt, k] = channels.map((c) => ({ ...c, startupBrowser: 'Firefox' }))
  delete yt.liveId
  t.after(() => {
    for (const c of [tw, yt, k]) sender.disconnect(c)
    if (root === undefined) delete process.env.LOCALAPPDATA
  })
  await Promise.all(
    [tw, tw, yt, k, channels[0], { ...k, auth: {} }, { ...k, platform: 'Rumble' }].map(
      sender.restore,
    ),
  )
  assert.deepEqual(opened, [chatURL(tw), chatURL(k)])
  assert.equal(sender.status(yt), 'Waiting for YouTube LIVE')
  yt.liveId = 'abcdefghijk'
  await Promise.all([sender.streamFound(yt), sender.streamFound(yt)])
  assert.deepEqual(opened, [chatURL(tw), chatURL(k), chatURL(yt)])
  yt.liveId = 'newvideo123'
  await sender.streamFound(yt)
  assert.deepEqual(navigated, [chatURL(yt)])
  assert.equal(sender.status(yt), 'Checking chat')
  sender.disconnect(tw)
  await sender.restore(tw)
  assert.equal(sender.status(tw), undefined)
  const canceled = { ...yt, liveId: undefined }
  await sender.restore(canceled)
  sender.cancelWaiting()
  canceled.liveId = yt.liveId
  await sender.streamFound(canceled)
  assert.equal(sender.status(canceled), undefined)
  const missing = { ...k, startupBrowser: 'Edge' }
  await sender.restore(missing)
  assert.match(sender.error(missing), /reopen/)
  assert.equal(opened.length, 3)
})
