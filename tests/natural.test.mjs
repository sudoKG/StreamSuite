import test from 'node:test'
import assert from 'node:assert/strict'
import { readText } from '../public/speech.js'
import { stopSpeech } from '../public/natural.js'
import { EventEmitter } from 'node:events'
import { voiceInstaller } from '../voices/installer.mjs'

test('Voice installation shares progress, retries cleanly and skips installed packs', () => {
  const workers = []
  const updates = []
  let voices = []
  const installer = voiceInstaller(
    (event) => updates.push(event),
    () => {
      const worker = new EventEmitter()
      workers.push(worker)
      return worker
    },
    () => voices,
  )
  assert.equal(installer.current().phase, 'idle')
  assert.equal(installer.install().phase, 'runtime')
  workers[0].emit('message', { phase: 'download', percent: 42 })
  assert.deepEqual(installer.install(), { phase: 'download', percent: 42 })
  assert.equal(workers.length, 1)
  workers[0].emit('error', new Error('Download interrupted'))
  assert.deepEqual(installer.current(), { phase: 'failed', step: 'download' })
  installer.install()
  workers[0].emit('close', 1)
  assert.equal(installer.current().phase, 'runtime')
  workers[1].emit('message', { phase: 'verify' })
  voices = ['af_heart']
  workers[1].emit('close', 0)
  assert.deepEqual(updates.at(-1), { phase: 'ready', voices })
  assert.deepEqual(installer.install(), { phase: 'ready', voices })
  assert.equal(workers.length, 2)
})

test('Voice pack removal blocks concurrent changes and allows retry and reinstall', async () => {
  const worker = new EventEmitter()
  let voices = ['af_heart']
  let locked = true
  const manager = voiceInstaller(
    () => {},
    () => worker,
    () => voices,
    async () => {
      if (locked) throw Error('File in use')
      voices = []
    },
  )
  await assert.rejects(manager.uninstall(), /Could not uninstall/)
  assert.equal(manager.current().phase, 'removeFailed')
  locked = false
  const removing = manager.uninstall()
  assert.equal(manager.install().phase, 'removing')
  await assert.rejects(manager.uninstall(), /in progress/)
  assert.deepEqual(await removing, { phase: 'removed', voices: [] })
  await assert.rejects(manager.uninstall(), /No installed/)
  assert.equal(manager.install().phase, 'runtime')
  await assert.rejects(manager.uninstall(), /in progress/)
  voices = ['af_heart']
  worker.emit('close', 0)
  assert.equal(manager.current().phase, 'ready')
})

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
