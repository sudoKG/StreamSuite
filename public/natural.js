// Natural voices run on the local server. Unlock playback from a user gesture.
export const isNatural = (voice) => voice?.startsWith('kokoro:')
let context, current, queued

export function enableAudio() {
  context ??= new AudioContext()
  if (context.state === 'suspended') context.resume()
}

export function stopSpeech() {
  window.speechSynthesis?.cancel()
  stopNatural()
}

export function stopNatural() {
  queued = null
  current?.controller.abort()
  current?.source?.stop()
  current = null
}

export function readNatural(request, report) {
  if (current) {
    queued ??= { request, report }
    return
  }
  const job = { controller: new AbortController() }
  current = job
  const finish = () => {
    if (current !== job) return
    current = null
    if (queued) {
      const next = queued
      queued = null
      readNatural(next.request, next.report)
    }
  }
  return play(job, request, finish).catch((error) => {
    if (current !== job) return
    queued = null
    finish()
    report(error.message)
  })
}

async function play(job, { text, voice, speed, volume }, finish) {
  enableAudio()
  const response = await fetch('/speech', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: text.slice(0, 320), voice: voice.slice(7), speed }),
    signal: job.controller.signal,
  })
  if (!response.ok) {
    const result = await response.json().catch(() => ({}))
    throw Error(result.error || 'Natural voices need a StreamSuite restart.')
  }
  const samples = new Float32Array(await response.arrayBuffer())
  if (current !== job) return
  const buffer = context.createBuffer(1, samples.length, 24000)
  buffer.copyToChannel(samples, 0)
  const gain = context.createGain()
  gain.gain.value = volume
  const source = context.createBufferSource()
  source.buffer = buffer
  source.connect(gain).connect(context.destination)
  job.source = source
  source.onended = finish
  source.start()
}
