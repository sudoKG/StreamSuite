import test from 'node:test'
import assert from 'node:assert/strict'
import { activePin, spotMessage, spotStyle, cardMarkup, resolvePin } from '../public/spotlight.js'
import { noteStore, noteUser, possibleMatches } from '../public/notes.js'

test('a Kick note is a suggestion for the same YouTube name, never an automatic link', () => {
  const data = new Map()
  const storage = {
    get length() {
      return data.size
    },
    key: (i) => Array.from(data.keys())[i],
    getItem: (k) => data.get(k),
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  }
  const kick = { platform: 'Kick', name: 'channel-one' }
  const yt = { platform: 'YouTube', name: 'channel-two' }
  const a = noteUser({ name: 'Test User One', uid: '10' }, kick)
  const b = noteUser({ name: ' @TEST   USER ONE ', uid: '10' }, yt)
  const c = noteUser({ name: 'Test User One', uid: '12' }, kick)
  const d = noteUser({ name: 'Test User One' }, { ...kick, name: 'Elsewhere' })
  const store = noteStore(storage, false)
  store.save(a, 'Kick only')
  assert.equal(noteStore(storage, true).get(a.key), null)
  assert.equal(store.get(b.key), null)
  assert.equal(store.get(c.key), null)
  assert.deepEqual(
    possibleMatches(b, store.list()).map((n) => n.text),
    ['Kick only'],
  )
  assert.equal(possibleMatches(a, store.list()).length, 0)
  assert.equal(possibleMatches(c, store.list()).length, 0)
  assert.equal(possibleMatches(d, store.list()).length, 1)
  assert.equal(possibleMatches({ ...b, name: 'Test User Two' }, store.list()).length, 0)
  store.save(b, 'YouTube only')
  store.save(a, 'Kick updated')
  assert.equal(store.get(b.key).text, 'YouTube only')
  assert.equal(store.get(noteUser({ uid: 10, name: 'Renamed' }, kick).key).text, 'Kick updated')
  store.delete(a.key)
  assert.deepEqual(
    store.list().map((n) => n.text),
    ['YouTube only'],
  )
})
test('Spotlight uses only a current, non-moderated message and escapes untrusted text', async () => {
  const pin = { started: 123, c: 'c', id: 'm', until: 0 }
  const message = { id: 'm', c: 'c', text: '<img src=x>', name: '<script>', note: 'private' }
  const channels = [{ id: 'c', platform: 'Kick' }]
  assert.equal(activePin(pin, 124), null)
  assert.equal(activePin({ ...pin, until: 202 }, 123, 202), null)
  assert.equal(spotMessage(pin, { ...message, removed: true }, channels), null)
  assert.equal(spotMessage(pin, message, []), null)
  assert.equal(spotMessage(pin, { ...message, c: 'other' }, channels), null)
  const active = await resolvePin({
    started: 123,
    channels,
    messages: [message],
    prefs: { spotlight: pin },
  })
  const html = cardMarkup(active, { accent: 'red;background:url(bad)', theme: 'unknown' })
  assert.match(html, /&lt;script&gt;/)
  assert.match(html, /&lt;img src=x&gt;/)
  assert.doesNotMatch(html, /private|<script>|<img|url\(bad\)/)
  assert.equal(spotStyle({ seconds: -1 }).seconds, 0)
  assert.equal(spotStyle({ seconds: 30 }).seconds, 30)
})
