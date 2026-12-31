import test from 'node:test'
import assert from 'node:assert/strict'
import { summarizeViewers, viewerStrip } from '../public/audience.js'
test('viewer row groups all channels and preserves exact totals', () => {
  const channels = [
    { platform: 'Twitch', viewers: 1234 },
    { platform: 'YouTube', viewers: 20 },
    { platform: 'Kick', viewers: 0 },
    { platform: 'Rumble', viewers: 5 },
    { platform: 'Twitch', viewers: 2 },
  ]
  assert.deepEqual(summarizeViewers(channels), {
    total: 1261,
    missing: 0,
    parts: [
      { platform: 'Twitch', count: 1236, missing: 0 },
      { platform: 'YouTube', count: 20, missing: 0 },
      { platform: 'Kick', count: 0, missing: 0 },
      { platform: 'Rumble', count: 5, missing: 0 },
    ],
  })
  const html = viewerStrip(channels)
  assert.match(html, /1,261 viewers/)
  assert.match(html, /Twitch · 1,236 viewers/)
  assert.equal(html.match(/class="viewer-platform"/g).length, 4)
})
test('unknown counts are distinct from zero and never replaced with chatters', () => {
  assert.equal(viewerStrip([]), '')
  assert.equal(summarizeViewers([{ platform: 'Kick', viewers: 0 }]).total, 0)
  assert.equal(summarizeViewers([{ platform: 'Twitch', viewers: null }]).total, null)
  const html = viewerStrip([
    { platform: 'Kick', viewers: 1 },
    { platform: 'Rumble', viewers: null },
  ])
  assert.match(html, /1 viewer · 1 channel unavailable/)
  assert.match(html, /Rumble · Viewer count unavailable/)
  assert.match(html, /<strong>—<\/strong>/)
})
