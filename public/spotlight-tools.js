import { $, esc, btn, ib, icon, api, tick, options } from './ui.js'
import {
  activePin,
  cardMarkup,
  durations,
  fitSpotlight,
  resolvePin,
  spotMessage,
  spotStyle,
} from './spotlight.js'

const demoExample = {
  platform: 'Twitch',
  name: 'Nova',
  text: 'What was your favorite moment of the stream so far?',
}
export function spotlightTools({ state, preview, lookup, dialog, close, toast, bottom, paused }) {
  const bar = $('#spotBar')
  const source = location.origin + '/spotlight.html'
  let active,
    sample,
    demoStyle,
    timer,
    revision = 0,
    observer,
    pending = false
  const config = () =>
    spotStyle(preview() ? demoStyle || state().prefs.spotStyle : state().prefs.spotStyle)
  function paint(next) {
    clearTimeout(timer)
    active = next
    bar.hidden = !active
    bar.innerHTML = active
      ? `${icon('Pin')}<button class="spot-summary" data-a="spot" title="Spotlight settings">
   <span class="accent">${preview() ? 'Spotlight preview' : 'Spotlight'} · ${esc(active.platform)}</span>
   <span class="cut"><strong>${esc(active.name)}</strong> ${esc(active.text)}</span></button>
   ${active.until ? '<small data-until="' + active.until + '"></small>' : ''}
   ${btn('PinOff', 'unpin', 'Clear')}`
      : ''
    for (const button of document.querySelectorAll('#feed [data-a^="pin:"]')) {
      const selected = button.dataset.a === 'pin:' + active?.id
      button.closest('article').classList.toggle('spot-active', selected)
      button.title = selected ? 'Clear Spotlight' : 'Spotlight message'
      button.setAttribute('aria-label', button.title)
      button.innerHTML = icon(selected ? 'PinOff' : 'Pin')
    }
    if (active?.until)
      timer = setTimeout(
        () => {
          if (preview()) sample = null
          paint(null)
        },
        Math.max(0, active.until - Date.now()),
      )
    if (!paused()) bottom()
  }
  async function sync() {
    if (!bar?.isConnected) return
    const rev = ++revision
    if (preview()) {
      const m = sample && lookup(sample.id)
      return paint(m && !m.removed && (!sample.until || sample.until > Date.now()) ? sample : null)
    }
    const s = state()
    const pin = activePin(s.prefs.spotlight, s.started)
    if (!pin) return paint(null)
    const next = await resolvePin(s, lookup(pin.id) || active).catch(() => null)
    if (rev === revision) paint(activePin(next, s.started))
  }
  async function publish(m, style) {
    if (pending) return
    if (m && (!m.text || m.removed)) throw Error('This message is no longer available.')
    const s = state()
    const seconds = (style || config()).seconds
    const pin = m
      ? {
          id: m.id,
          c: m.c,
          started: s.started,
          until: seconds ? Date.now() + seconds * 1000 : 0,
          saved: !!m.saved,
        }
      : null
    if (m && !spotMessage(pin, m, s.channels)) throw Error('Channel unavailable.')
    pending = true
    try {
      if (preview()) {
        if (style) demoStyle = style
        sample = spotMessage(pin, m, s.channels)
        paint(sample)
      } else {
        if (m && !s.viewerCounts && !s.messages.some((x) => x.id === m.id)) {
          const rows = await api('search', { id: m.c, saved: !!m.saved })
          if (!rows.some((x) => x.id === m.id && !x.removed))
            throw Error('Save the message first, then try again.')
        }
        await api('prefs', { values: { spotlight: pin, ...(style ? { spotStyle: style } : {}) } })
      }
      close()
    } finally {
      pending = false
    }
  }
  function toggle(id) {
    if (active?.id === id) return publish(null)
    const m = lookup(id)
    if (!m) throw Error('Message unavailable.')
    return publish(m)
  }
  function pinButton(m) {
    if (m.removed || !m.text) return ''
    const selected = m.id === active?.id
    return ib(
      selected ? 'PinOff' : 'Pin',
      'pin:' + m.id,
      selected ? 'Clear Spotlight' : 'Spotlight message',
    )
  }
  function open(id) {
    const chosen = id ? lookup(id) : active
    if (id && (!chosen?.text || chosen.removed)) throw Error('Message unavailable.')
    const m = chosen
      ? { ...chosen, platform: state().channels.find((c) => c.id === chosen.c)?.platform }
      : demoExample
    const style = config()
    const show = id && id !== active?.id
    dialog(
      'Spotlight',
      `<form id="spotForm">
    <div class="row spot-caption"><span class="grow">${chosen ? (show || preview() ? 'Preview' : 'Currently featured') : 'Sample preview'}</span>800 × 240 px</div>
    <div class="spot-stage"><div class="spot-frame"></div></div>
    <div class="spot-note">${preview() ? 'Demo only. Nothing here goes to OBS.' : chosen ? 'Select another message to replace this one.' : 'Click the pin on a message to feature it in OBS.'}</div>
    <div class="row"><label class="grow">Theme<select name="theme">${options(['Midnight', 'Paper', 'Glass'], style.theme)}</select></label><label>Accent<input name="accent" type="color" value="${style.accent}"></label></div>
    <label>Hide after<select name="seconds">${durations.map((n) => '<option value="' + n + '" ' + (style.seconds === n ? 'selected' : '') + '>' + (n ? n + ' seconds' : 'Until cleared') + '</option>').join('')}</select></label>
    ${tick('platform', 'Show platform icon', style.platform)}
    <div class="row spot-buttons">${active ? btn('PinOff', 'unpin', 'Clear') : ''}<button class="btn primary">${icon(show ? 'Pin' : 'Check')}${show ? (preview() ? 'Preview in chat' : 'Spotlight message') : 'Save settings'}</button></div>
    <div class="spot-setup stack"><strong>OBS browser source</strong><div class="row"><input class="grow" id="spotURL" aria-label="Spotlight source URL" readonly value="${source}">${ib('Copy', 'spotcopy', 'Copy Spotlight URL')}</div></div>
    </form>`,
      'spotlight',
    )
    const form = $('#spotForm'),
      frame = form.querySelector('.spot-frame')
    const get = () =>
      spotStyle({
        theme: form.elements.theme.value,
        accent: form.elements.accent.value,
        seconds: +form.elements.seconds.value,
        platform: form.elements.platform.checked,
      })
    const resize = () => {
      frame.style.setProperty('--scale', frame.parentNode.clientWidth / 800)
      fitSpotlight(frame)
    }
    function render() {
      frame.innerHTML = cardMarkup(m, get())
      resize()
    }
    observer?.disconnect()
    observer = new ResizeObserver(resize)
    observer.observe(frame.parentNode)
    form.oninput = render
    render()
    form.onsubmit = async (e) => {
      e.preventDefault()
      e.stopPropagation()
      const b = form.querySelector('button.primary')
      b.disabled = true
      try {
        if (show) {
          const msg = lookup(id)
          if (!msg || msg.removed) throw Error('Message unavailable.')
          await publish(msg, get())
        } else {
          if (preview()) demoStyle = get()
          else await api('prefs', { values: { spotStyle: get() } })
          close()
          toast('Spotlight settings saved')
        }
      } catch (error) {
        toast(error.message)
      } finally {
        b.disabled = false
      }
    }
  }
  return {
    sync,
    toggle,
    open,
    pinButton,
    clear: () => publish(null),
    selected: (id) => active?.id === id,
    copy: async () => {
      try {
        await navigator.clipboard.writeText(source)
        toast('Spotlight URL copied')
      } catch {
        $('#spotURL').select()
        toast('Use Ctrl+C to copy the selected URL.')
      }
    },
  }
}
