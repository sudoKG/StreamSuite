import { spawn } from 'node:child_process'
const base = 'http://127.0.0.1:4788'
const health = () =>
  fetch(base + '/health', { signal: AbortSignal.timeout(1800) })
    .then((r) => r.json())
    .catch(() => null)
const running = await health()
if (!['StreamSuite', 'Relay'].includes(running?.service)) {
  await import('./server.mjs')
  if ((await health())?.pid !== process.pid) throw Error('Cannot start StreamSuite on port 4788')
  console.log('Keep this window open during your stream. Press Ctrl+C here to stop StreamSuite.')
}
if (!process.argv.includes('--no-browser'))
  spawn('explorer.exe', [base + '/chat'], { windowsHide: true, detached: true, stdio: 'ignore' }).unref()
