import test from 'node:test'
import assert from 'node:assert/strict'
import { clearDisplay, earlier, splitFeed } from '../public/chat-display.js'

const first = { id: 'one', c: 'a', t: 100, text: 'hello', saved: true }
const other = { id: 'two', c: 'b', t: 110, text: 'hi' }
const latest = { id: 'three', c: 'a', t: 120, text: 'new' }
const rows = [first, other, latest]

test('A channel clear keeps other chats visible and leaves the original rows alone', () => {
  const state = clearDisplay(undefined, 'a', 110)
  assert.deepEqual(splitFeed(rows, state), { history: [first], current: [other, latest] })
  assert.deepEqual(splitFeed(rows), { history: [], current: rows })
  assert.equal(first.saved, true)
  assert.deepEqual(state, { a: 110 })
})

test('A global clear survives reload and also hides delayed events from the overlay', () => {
  const clear = clearDisplay({ a: 100 }, null, 110)
  const saved = JSON.parse(JSON.stringify(clear))
  const delayed = { id: 'late', c: 'b', t: 105, event: 'Gift' }
  assert.deepEqual(splitFeed([...rows, delayed], saved), {
    history: [first, other, delayed],
    current: [latest],
  })
  assert.equal(earlier(delayed, saved), true)
  assert.equal(earlier({ ...delayed, t: 111 }, saved), false)
  assert.deepEqual(saved, { all: 110 })
})

test('Clearing again advances the boundary without reviving previous messages', () => {
  const all = clearDisplay(null, null, 110)
  const channel = clearDisplay(all, 'a', 125)
  assert.deepEqual(splitFeed(rows, channel), { history: rows, current: [] })
  assert.equal(earlier({ ...other, t: 121 }, channel), false)
  assert.equal(earlier(latest, all), false)
  assert.equal(earlier({ ...first, t: 126 }, channel), false)
})
