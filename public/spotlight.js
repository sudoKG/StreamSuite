import { esc, logo, logos, api } from './ui.js'

export const durations = [0, 10, 15, 30, 60, 120]
export function spotStyle(value = {}) {
  return {
    theme: ['Midnight', 'Paper', 'Glass'].includes(value?.theme) ? value.theme : 'Midnight',
    accent: /^#[\da-f]{6}$/i.test(value?.accent) ? value.accent : '#b4f66d',
    seconds: durations.includes(value?.seconds) ? value.seconds : 0,
    platform: value?.platform !== false,
  }
}
export function activePin(pin, started, now = Date.now()) {
  return pin && pin.started === started && pin.id && pin.c && (pin.until === 0 || pin.until > now)
    ? pin
    : null
}
export function spotMessage(pin, message, channels) {
  const platform = channels.find((c) => c.id === pin?.c)?.platform
  if (
    !pin ||
    !message?.text ||
    message.removed ||
    message.id !== pin.id ||
    message.c !== pin.c ||
    !Object.hasOwn(logos, platform)
  )
    return null
  return { ...pin, platform, name: message.name, text: message.text }
}

// Resolve the ID against current chat so removed messages cannot return on refresh.
export async function resolvePin(state, extra) {
  const pin = activePin(state.prefs.spotlight, state.started)
  if (!pin) return null
  let m = state.messages.find((x) => x.id === pin.id) || (extra?.id === pin.id ? extra : null)
  if (!m && state.viewerCounts) m = await api('spotlightMessage', { id: pin.id })
  if (!m && !state.viewerCounts) {
    // Older running servers support channel history but not individual lookups.
    const rows = await api('search', { id: pin.c, saved: !!pin.saved })
    m = rows.find((x) => x.id === pin.id)
  }
  return spotMessage(pin, m, state.channels)
}

export function cardMarkup(m, settings) {
  const style = spotStyle(settings)
  return `<article class="spot-card" data-theme="${style.theme}" style="--spot-accent:${style.accent}">
 <div class="spot-by">${style.platform && Object.hasOwn(logos, m.platform) ? logo(m.platform) : ''}<strong dir="auto">${esc(m.name)}</strong>
 <svg class="spot-quote" viewBox="0 0 32 22" aria-hidden="true"><path fill="currentColor" d="M0 22V12C0 5 4 1 13 0v5c-5 1-6 3-6 6h6v11zm18 0V12c0-7 4-11 13-12v5c-5 1-6 3-6 6h6v11z"/></svg></div>
 <div class="spot-words" dir="auto">${esc(m.text)}</div></article>`
}
export function fitSpotlight(el) {
  const card = el.firstElementChild
  if (!card || !el.clientHeight) return
  let lo = 5,
    hi = 30
  while (lo < hi) {
    const size = Math.ceil((lo + hi) / 2)
    card.style.fontSize = size + 'px'
    if (card.scrollHeight > el.clientHeight || card.scrollWidth > el.clientWidth) hi = size - 1
    else lo = size
  }
  card.style.fontSize = lo + 'px'
}
