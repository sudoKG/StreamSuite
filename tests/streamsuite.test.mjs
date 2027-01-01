import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, writeFile, rm, readFile, unlink, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { action, irc, parseChannel, authorize } from '../providers.mjs'
import { begin, finish } from '../oauth.mjs'
import { readText } from '../public/speech.js'
test('Speech applies voice, rate and volume with fallback, mute and queue limits', (t) => {
  const spoken = []
  const voice = { voiceURI: 'local-test', lang: 'es-MX' }
  const speechSynthesis = {
    pending: false,
    getVoices: () => [voice],
    speak: (msg) => spoken.push(msg),
  }
  globalThis.window = { speechSynthesis }
  globalThis.SpeechSynthesisUtterance = class {}
  t.after(() => {
    delete globalThis.window
    delete globalThis.SpeechSynthesisUtterance
  })
  readText('Default')
  readText('Quiet', { speechVolume: 23, speechVoice: voice.voiceURI, speechSpeed: 1.4 })
  readText('Muted', { speechVolume: 0 })
  readText('Below range', { speechVolume: -1 })
  readText('Unavailable', { speechVolume: 107, speechSpeed: 12, speechVoice: 'missing' })
  readText('Slow', { speechSpeed: 0 })
  speechSynthesis.pending = true
  readText('Queue full', { speechVolume: 50 })
  assert.deepEqual(spoken.map((msg) => msg.volume), [1, 0.23, 1, 1])
  assert.deepEqual(spoken.map((msg) => msg.rate), [1, 1.4, 2, 0.5])
  assert.equal(spoken[0].voice, undefined)
  assert.equal(spoken[1].voice, voice)
  assert.equal(spoken[1].lang, 'es-MX')
  assert.equal(spoken[2].voice, undefined)
})
test('URLs, channel handles and IRC', () => {
  assert.equal(parseChannel('YouTube', 'https://youtu.be/jfKfPfyJRdk').video, 'jfKfPfyJRdk')
  assert.equal(parseChannel('TikTok', '@example').name, 'example')
  assert.equal(parseChannel('Kick', 'https://kick.com/example').name, 'example')
  assert.throws(() => parseChannel('Twitch', 'a b'))
  assert.throws(() => parseChannel('invalid', 'a'))
  const { msg } = irc(
    '@display-name=Hi;id=xyz;user-id=35;emotes=25:0-4;mod=1 :sample!sample PRIVMSG #room :Kappa hey',
  )
  assert.equal(msg.role, 'Mod')
  assert.equal(msg.text, 'Kappa hey')
  assert.match(msg.images.Kappa, /25/)
  assert.equal(irc('PING :tmi.twitch.tv').cmd, 'PING')
})
test('Uninstall requires confirmation and removes only the isolated pack', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'streamsuite-uninstall-'))
  const path = join(root, 'StreamSuite', 'Kokoro-1')
  const port = 20200 + Math.floor(Math.random() * 200)
  const origin = 'http://127.0.0.1:' + port
  const child = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, LOCALAPPDATA: root, STREAMSUITE_TEMP: '1', STREAMSUITE_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(async () => {
    child.kill()
    await rm(root, { recursive: true, force: true })
  })
  await once(child.stdout, 'data')
  const call = (body, from = origin) => fetch(origin + '/api', {
    method: 'POST',
    headers: { origin: from, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const state = () => fetch(origin + '/state').then((r) => r.json())
  const uninstall = { op: 'uninstallVoices', confirm: true }
  const sentinel = join(root, 'StreamSuite', 'keep.txt')
  for (const speechVoice of ['kokoro:af_test', 'browser-voice']) {
    await mkdir(join(path, 'model'), { recursive: true })
    await mkdir(join(path, 'node_modules'))
    await writeFile(join(path, 'ready.json'), '["af_test"]')
    await writeFile(sentinel, 'keep')
    assert.deepEqual((await state()).naturalVoices, ['af_test'])
    await call({ op: 'prefs', values: { speechVoice, speechVolume: 41, speechSpeed: 1.3 } })
    assert.equal((await call(uninstall, 'https://example.com')).status, 403)
    assert.equal((await call({ op: 'uninstallVoices' })).status, 400)
    const unknown = join(path, 'unexpected.txt')
    await writeFile(unknown, 'keep')
    assert.equal((await call(uninstall)).status, 400)
    assert.equal(await readFile(unknown, 'utf8'), 'keep')
    assert.equal((await state()).prefs.speechVoice, speechVoice)
    await unlink(unknown)
    assert.equal((await call(uninstall)).status, 200)
    assert.deepEqual(await readdir(join(root, 'StreamSuite')), ['keep.txt'])
    const { prefs, naturalVoices } = await state()
    assert.deepEqual(naturalVoices, [])
    assert.equal(prefs.speechVoice, speechVoice === 'kokoro:af_test' ? '' : speechVoice)
    assert.equal(prefs.speechVolume, 41)
    assert.equal(prefs.speechSpeed, 1.3)
  }
})

test('Application, SSE, channel pairing, activity, search, bookmarks, removal and token isolation', async (t) => {
  const port = 19480 + Math.floor(Math.random() * 300)
  const origin = 'http://127.0.0.1:' + port
  const child = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, STREAMSUITE_TEMP: '1', STREAMSUITE_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(() => child.kill())
  await once(child.stdout, 'data')
  const call = async (a, orig = origin, path = '/api') => {
    const r = await fetch(origin + path, {
      method: 'POST',
      headers: { origin: orig, 'content-type': 'application/json' },
      body: JSON.stringify(a),
    })
    const j = await r.json()
    if (!r.ok) throw Error(j.error)
    return j
  }
  const state = () => fetch(origin + '/state').then((r) => r.json())
  for (const path of [
    '/chat',
    '/overlay',
    '/activity',
    '/app.js',
    '/chat-display.js',
    '/speech.js',
    '/natural.js',
    '/spotlight.html',
    '/spotlight-overlay.js',
    '/spotlight.js',
    '/spotlight-tools.js',
    '/spotlight.css',
    '/notes.js',
    '/icons.svg',
    '/avatars/1.svg',
    '/inter.woff2',
  ])
    assert.equal((await fetch(origin + path)).status, 200)
  for (const path of ['/server.mjs', '/data/streamsuite.sqlite', '/../server.mjs'])
    assert.equal((await fetch(origin + path)).status, 404)
  await assert.rejects(call({ op: 'add' }, 'https://example.com'), /denied/)
  const speech = { voice: 'af_heart', text: 'Hello', speed: 1 }
  await assert.rejects(call(speech, 'https://example.com', '/speech'), /denied/)
  await assert.rejects(call({ ...speech, voice: 'unknown' }, origin, '/speech'), /unavailable/)
  await assert.rejects(call({ op: 'installVoices' }, 'https://example.com'), /denied/)
  const { naturalVoices, voiceInstall } = await state()
  assert.equal(voiceInstall.phase, 'idle')
  assert.ok(Array.isArray(naturalVoices))
  if (!naturalVoices.length) {
    await assert.rejects(call(speech, origin, '/speech'), /unavailable/)
  } else {
    assert.ok(naturalVoices.includes('af_heart'))
    assert.deepEqual(await call({ op: 'installVoices' }), { phase: 'ready', voices: naturalVoices })
    await assert.rejects(call({ ...speech, speed: 3 }, origin, '/speech'), /speed/)
    await assert.rejects(call({ ...speech, text: 'x'.repeat(321) }, origin, '/speech'), /text/)
  }
  const id = await call({ op: 'add', platform: 'TikTok', name: '@local_test', bridge: true })
  assert.equal((await state()).channels[0].status, 'Pair tab')
  const key = await call({ op: 'pair', id })
  const bridge = (a) =>
    call({ platform: 'TikTok', key, ...a }, 'chrome-extension://' + 'a'.repeat(32), '/bridge')
  await assert.rejects(bridge({ key: 'wrong' }))
  const ctrl = new AbortController()
  const events = await fetch(origin + '/events', { signal: ctrl.signal })
  const stream = events.body.getReader()
  await stream.read()
  await bridge({
    messages: [
      { name: 'A', text: 'Hello @local_test 100% <b>' },
      { name: 'B', text: 'One', event: 'Gift' },
    ],
  })
  assert.match(new TextDecoder().decode((await stream.read()).value), /channels|message/)
  ctrl.abort()
  const s = await state()
  assert.ok(!JSON.stringify(s).includes(key))
  assert.equal(s.messages.length, 2)
  assert.equal(s.activity.length, 1)
  const arr = await call({ op: 'search', q: '100%' })
  assert.equal(arr.length, 1)
  assert.equal(arr[0].name, 'A')
  assert.equal((await call({ op: 'search', terms: ['@local_test'] })).length, 1)
  await call({ op: 'save', id: arr[0].id })
  assert.equal((await call({ op: 'search', saved: true })).length, 1)
  const chatCleared = { all: Date.now() }
  await call({ op: 'prefs', values: { chatCleared } })
  const afterClear = await state()
  assert.deepEqual(afterClear.prefs.chatCleared, chatCleared)
  assert.equal(afterClear.messages.length, 2)
  assert.equal(afterClear.activity.length, 1)
  assert.equal((await call({ op: 'search', saved: true }))[0].id, arr[0].id)
  const sent = await call({ op: 'send', ids: [id], text: 'Should fail' })
  assert.ok(sent[0].error)
  await call({ op: 'prefs', values: { overlayHidden: [id] } })
  assert.deepEqual((await state()).prefs.overlayHidden, [id])
  await call({ op: 'prefs', values: { speechVoice: 'local-test', speechSpeed: 1.4 } })
  for (const speechVolume of [35, 0]) {
    await call({ op: 'prefs', values: { speechVolume } })
    const prefs = (await state()).prefs
    assert.equal(prefs.speechVolume, speechVolume)
    assert.equal(prefs.speechSpeed, 1.4)
    assert.equal(prefs.speechVoice, 'local-test')
  }
  const pin = { id: arr[0].id, c: id, started: s.started, until: 0 }
  const feature = (spotlight) => call({ op: 'prefs', values: { spotlight } })
  await assert.rejects(feature({ ...pin, started: s.started - 1 }))
  await assert.rejects(feature({ ...pin, id: 'unknown' }))
  await feature({ ...pin, text: 'other' })
  assert.deepEqual((await state()).prefs.spotlight, pin)
  assert.equal((await call({ op: 'spotlightMessage', id: pin.id })).text, arr[0].text)
  await feature({ ...pin, id: s.activity[0].id })
  assert.equal(await call({ op: 'spotlightMessage', id: pin.id }), null)
  await feature(null)
  assert.equal((await state()).prefs.spotlight, null)
  await feature({ ...pin, until: Date.now() + 120 })
  await new Promise((resolve) => setTimeout(resolve, 200))
  assert.equal((await state()).prefs.spotlight, null)
  await feature(pin)
  await call({ op: 'remove', id })
  assert.equal((await state()).prefs.spotlight, null)
  assert.equal((await state()).messages.length, 0)
  await assert.rejects(bridge({}))
})
test('OAuth state, channel binding and callback URL', async () => {
  const c = { platform: 'Kick' },
    url = new URL(begin(c, 'client', 'private', 4788))
  assert.equal(url.searchParams.get('redirect_uri'), 'http://localhost:4788/oauth')
  assert.ok(url.searchParams.has('code_challenge'))
  assert.ok(!url.href.includes('private'))
  await assert.rejects(finish(new URLSearchParams('state=bad'), [c], () => {}))
  await assert.rejects(
    finish(url.searchParams, [c], () => {}),
    /Not authorized/,
  )
  await assert.rejects(
    finish(url.searchParams, [c], () => {}),
    /Expired/,
  )
  await assert.rejects(
    authorize({ platform: 'Rumble' }, { token: 'https://example.com/-livestream-api/' }),
  )
})
test('Mock provider requests for sending, moderation, title edits and native polls', async (t) => {
  let url, body, method
  t.mock.method(globalThis, 'fetch', async (u, o) => {
    url = new URL(u)
    body = o.body ? JSON.parse(o.body) : null
    method = o.method
    const result = url.pathname.endsWith('/videos')
      ? {
          items: [
            {
              snippet: { channelId: '5', categoryId: '20', description: 'keep' },
              liveStreamingDetails: { activeLiveChatId: 'a' },
            },
          ],
        }
      : { id: 'y', data: [{ is_sent: true, id: 'p', choices: [{ votes: 7 }] }] }
    return Response.json(result)
  })
  for (const platform of ['Kick', 'Twitch', 'YouTube']) {
    const c = {
      platform,
      auth: { uid: '5', room: '5', token: 'fake', client: 'test' },
      chatId: 'a',
      video: 'b',
    }
    await action(c, { kind: 'send', text: 'test' })
    assert.equal(method, 'POST')
    assert.match(JSON.stringify(body), /test/)
    await action(c, { kind: 'delete', remote: 'message-id' })
    assert.equal(method, 'DELETE')
    assert.match(url.href, /message-id/)
    await action(c, { kind: 'timeout', target: '43', seconds: 600 })
    assert.equal(method, 'POST')
    assert.match(JSON.stringify(body), /43/)
    await action(c, { kind: 'stream', title: 'New title' })
    assert.match(JSON.stringify(body), /New title/)
    if (platform === 'YouTube') assert.equal(body.snippet.description, 'keep')
    if (platform !== 'Kick') {
      const poll = await action(c, { kind: 'poll', title: 'test', options: ['yes', 'no'], duration: 60 })
      assert.ok(poll)
      assert.match(JSON.stringify(body), /yes/)
      if (platform === 'Twitch') assert.deepEqual(await action(c, { kind: 'end', poll }), [7])
    }
  }
})
