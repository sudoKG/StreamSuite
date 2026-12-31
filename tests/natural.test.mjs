import test from 'node:test'
import assert from 'node:assert/strict'
import { readText } from '../public/speech.js'
import { stopSpeech } from '../public/natural.js'

test('Natural playback uses the local endpoint, respects mute, and cancels queued speech', async (t) => {
  const requests = []
  const starts = []
  let gain,
    stopped = false
  const originalFetch = globalThis.fetch
  t.after(() => {
    globalThis.fetch = originalFetch
    delete globalThis.AudioContext
    delete globalThis.window
  })
  globalThis.window = {}
  globalThis.fetch = async (url, options) => {
    requests.push({ url, ...JSON.parse(options.body) })
    return new Response(new Float32Array([0.2, 0.4]))
  }
  globalThis.AudioContext = class {
    createBuffer(channels, count, rate) {
      return { channels, count, rate, copyToChannel() {} }
    }
    createGain() {
      gain = {}
      return { gain, connect() {} }
    }
    createBufferSource() {
      return {
        connect: (node) => node,
        start() {
          starts.push(this.buffer)
        },
        stop() {
          stopped = true
        },
      }
    }
  }
  const prefs = { speechVoice: 'kokoro:af_heart', speechSpeed: 1.2, speechVolume: 40 }
  await readText('Muted', { ...prefs, speechVolume: 0 })
  await readText('Hello', prefs)
  await readText('Waiting', prefs)
  await readText('Extra', prefs)
  stopSpeech()
  assert.deepEqual(requests, [{ url: '/speech', voice: 'af_heart', speed: 1.2, text: 'Hello' }])
  assert.equal(starts.length, 1)
  assert.equal(starts[0].rate, 24000)
  assert.equal(gain.value, 0.4)
  assert.equal(stopped, true)
})
