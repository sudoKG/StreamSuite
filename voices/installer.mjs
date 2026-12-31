import { fork } from 'node:child_process'
import { naturalVoices } from './service.mjs'

function launch() {
  return fork(new URL('./install.mjs', import.meta.url), [], {
    windowsHide: true,
    execArgv: [],
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  })
}

// One fixed installer per server, shared by every tab and OBS dock.
export function voiceInstaller(notify, start = launch, list = naturalVoices) {
  let child,
    status = { phase: 'idle' }
  function update(next) {
    status = next
    notify(status)
  }
  function install() {
    if (child) return status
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
  return {
    install,
    current: () => status,
  }
}
