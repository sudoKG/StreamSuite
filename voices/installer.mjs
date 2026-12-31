import { fork } from 'node:child_process'
import { lstat, readdir, rm, rmdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { pack, packRoot } from './pack.mjs'
import { naturalVoices, releaseEngine } from './service.mjs'

async function removePack() {
  // Never accept paths from the dashboard or follow a redirected pack directory.
  for (const dir of [packRoot, pack]) {
    const stat = await lstat(dir)
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('Unexpected voice directory')
  }
  const entries = await readdir(pack, { withFileTypes: true })
  for (const entry of entries) {
    if (entry.name === 'ready.json' && entry.isFile()) continue
    if (['model', 'node_modules'].includes(entry.name) && entry.isDirectory()) continue
    throw Error('Unexpected voice pack contents')
  }
  if (!naturalVoices().length) throw Error('Missing voice pack manifest')
  await releaseEngine()
  // Leave the manifest until both directories are gone so a locked file can be retried.
  for (const dir of ['node_modules', 'model']) {
    await rm(join(pack, dir), { recursive: true, force: true, maxRetries: 3 })
  }
  await unlink(join(pack, 'ready.json'))
  await rmdir(pack)
}

function launch() {
  return fork(new URL('./install.mjs', import.meta.url), [], {
    windowsHide: true,
    execArgv: [],
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  })
}

// One fixed installer per server, shared by every tab and OBS dock.
export function voiceInstaller(notify, start = launch, list = naturalVoices, remove = removePack) {
  let child,
    status = { phase: 'idle' }
  function update(next) {
    status = next
    notify(status)
  }
  function install() {
    if (child || status.phase === 'removing') return status
    const voices = list()
    if (voices.length) return { phase: 'ready', voices }
    const worker = start()
    child = worker
    update({ phase: 'runtime' })
    worker.on('message', (progress) => {
      if (child === worker) update(progress)
    })
    function finish() {
      if (child !== worker) return
      child = null
      const voices = list()
      if (voices.length) update({ phase: 'ready', voices })
      else update({ phase: 'failed', step: status.phase })
    }
    worker.once('error', finish)
    worker.once('close', finish)
    return status
  }
  async function uninstall() {
    if (child || status.phase === 'removing') throw Error('Voice setup is already in progress.')
    if (!list().length) throw Error('No installed voice pack found.')
    update({ phase: 'removing' })
    try {
      await remove()
    } catch {
      update({ phase: 'removeFailed' })
      throw Error(
        'Could not uninstall the voice pack. Check the pack folder and close other StreamSuite servers before retrying.',
      )
    }
    update({ phase: 'removed', voices: [] })
    return status
  }
  return {
    install,
    uninstall,
    current() {
      // A standalone install may have completed since the last in-app removal.
      if (status.phase === 'removed' && list().length) status = { phase: 'idle' }
      return status
    },
  }
}
