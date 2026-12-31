import { fork } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pack } from './pack.mjs'

export function naturalVoices() {
  try {
    return JSON.parse(readFileSync(join(pack, 'ready.json'), 'utf8')).filter(
      (id) => typeof id === 'string' && /^[ab][fm]_[a-z]+$/.test(id),
    )
  } catch {
    return []
  }
}

let child, idle, active

// Windows keeps native runtime files locked until the speech process exits.
export async function releaseEngine() {
  clearTimeout(idle)
  const worker = child
  if (!worker) return
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Voice engine is still running.')), 5000)
    worker.once('exit', () => {
      clearTimeout(timer)
      resolve()
    })
    worker.kill()
  })
  clearTimeout(idle)
}

// Keep inference off the chat event loop. Never store chat text or generated audio.
export async function synthesize({ text, voice, speed }) {
  if (!naturalVoices().includes(voice))
    throw Error('Natural voice unavailable. Check the voice pack.')
  if (typeof text !== 'string' || !text.trim() || text.length > 320)
    throw Error('Invalid speech text')
  if (!Number.isFinite(speed) || speed < 0.5 || speed > 2) throw Error('Invalid speech speed')
  if (active) throw Error('Voice is busy. Try again in a moment.')
  clearTimeout(idle)
  if (!child) {
    const worker = fork(new URL('./worker.mjs', import.meta.url), [], {
      windowsHide: true,
      serialization: 'advanced',
      execArgv: [],
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    })
    child = worker
    const stopped = () => {
      if (child !== worker) return
      child = null
      active?.(null)
    }
    worker.on('error', stopped)
    worker.on('exit', stopped)
    worker.on('message', (audio) => {
      if (child === worker) active?.(audio)
    })
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child?.kill()
      child = null
      active(null)
    }, 45000)
    active = (audio) => {
      clearTimeout(timer)
      active = null
      idle = setTimeout(() => {
        child?.kill()
        child = null
      }, 180000)
      idle.unref()
      if (audio instanceof Float32Array && audio.length) {
        resolve(Buffer.from(audio.buffer, audio.byteOffset, audio.byteLength))
      } else reject(Error('Natural speech failed. Try another voice or reinstall the pack.'))
    }
    child.send({ text, voice, speed })
  })
}
