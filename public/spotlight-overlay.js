import { activePin, resolvePin, cardMarkup, fitSpotlight, spotStyle } from './spotlight.js'
const frame = document.querySelector('.spot-frame')
let timer,
  revision = 0,
  last = '',
  pin
function clear() {
  clearTimeout(timer)
  revision++
  last = ''
  pin = null
  frame.replaceChildren()
}
async function refresh() {
  const request = ++revision
  try {
    const response = await fetch('/state', { cache: 'no-store', signal: AbortSignal.timeout(4000) })
    if (!response.ok) throw Error()
    const state = await response.json()
    const next = await resolvePin(state)
    if (request !== revision) return
    if (!activePin(next, state.started)) return clear()
    const style = spotStyle(state.prefs.spotStyle)
    const key = JSON.stringify([next, style])
    if (key === last) return
    clearTimeout(timer)
    pin = next
    last = key
    frame.innerHTML = cardMarkup(next, style)
    fitSpotlight(frame)
    if (next.until) timer = setTimeout(clear, Math.max(0, next.until - Date.now()))
  } catch {
    if (request === revision) clear()
  }
}
const events = new EventSource('/events')
events.onopen = refresh
events.onerror = clear
events.onmessage = (e) => {
  const { type, payload } = JSON.parse(e.data)
  if (type === 'shutdown') {
    clear()
    return
  }
  if (type === 'prefs') {
    if (!payload.spotlight) return clear()
    if (pin?.id !== payload.spotlight.id) clear()
    refresh()
  }
  if (type === 'removed' || (type === 'change' && payload.removed)) {
    if (type === 'removed' ? pin?.c === payload : pin?.id === payload.id) clear()
    else if (!pin) refresh()
  }
}
new ResizeObserver(() => fitSpotlight(frame)).observe(frame)
document.fonts.ready.then(() => fitSpotlight(frame))
