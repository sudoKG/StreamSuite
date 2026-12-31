import { btn, esc, logo, icon } from './ui.js'

export const supportsChat = (c) => ['Twitch', 'Kick', 'YouTube'].includes(c.platform)
export const canSend = (c) => supportsChat(c) && !!(c.account || c.sender === 'Ready')

// Firefox owns the site session. The only thing remembered here is which
// channels the user has already confirmed in StreamSuite's Firefox window.
export function firefoxShortcuts(storage, request) {
  const key = (id) => 'streamsuite.firefox.confirmed.' + id
  const saved = (id) => storage.getItem(key(id)) === '1'
  const forget = (id) => storage.removeItem(key(id))
  const pending = new Set()
  async function confirm(c) {
    await request('confirmSender', { id: c.id })
    if (c.senderBrowser === 'Firefox' && c.sender === 'Sign in') storage.setItem(key(c.id), '1')
  }
  async function open(c, browser, review = false) {
    if (!c || c.sender || c.account || !supportsChat(c) || pending.has(c.id)) return
    pending.add(c.id)
    try {
      const resume = browser === 'Firefox' && !review && saved(c.id)
      await request('openSender', { id: c.id, browser })
      if (resume) await request('confirmSender', { id: c.id })
    } finally {
      pending.delete(c.id)
    }
  }
  const available = (channels) =>
    channels.filter((c) => supportsChat(c) && !c.account && !c.sender && saved(c.id))
  async function importSaved(live) {
    if (!live.startupSending || !live.senderBrowsers?.includes('Firefox')) return
    const ids = available(live.channels)
      .filter((c) => c.startupBrowser === undefined)
      .map((c) => c.id)
    if (ids.length) await request('importFirefoxChats', { ids })
  }
  return { open, confirm, saved, forget, available, importSaved }
}

export function browserPicker({ senderBrowsers, preferredBrowser }, choice) {
  if (!senderBrowsers?.length) return ''
  const selected = senderBrowsers.includes(choice) ? choice : preferredBrowser
  const missing = !senderBrowsers.includes(selected)
  return `<label>Sign-in browser
    <select id="senderBrowser">
      ${missing ? '<option value="" disabled selected>Choose an installed browser</option>' : ''}
      ${senderBrowsers.map((name) => `<option value="${esc(name)}" ${name === selected ? 'selected' : ''}>${esc(name)}</option>`).join('')}
    </select>
    ${missing ? '<small>StreamSuite couldn’t find Firefox. Choose a browser for this window.</small>' : ''}
  </label>`
}

export function senderPanel(c, compact = false, reconnect = false) {
  const { id, platform, sender } = c
  const title = compact
    ? `${logo(platform)} <span class="grow cut">${esc(c.name)}</span>`
    : '<strong class="grow">Send messages</strong>'
  const button = (op, text, glyph, style = '') => btn(glyph, op + ':' + id, text, style)
  const login = sender === 'Sign in'
  const ready = sender === 'Ready'
  const status = [c.senderBrowser, ready ? 'Chat ready' : sender].filter(Boolean).join(' · ')
  let body = ''
  if (c.account) body = '<small>Connected as ' + esc(c.account) + '</small>'
  else if (!sender) {
    if (reconnect) {
      body =
        button('openSender', 'Reconnect ' + platform, 'RefreshCw', 'primary') +
        button('reviewSender', 'Check or change account', 'ExternalLink')
    } else {
      if (!compact)
        body = `<p>Sign in directly on ${platform} in a separate browser window. No client ID or extension needed.</p>`
      body += button('openSender', 'Connect with ' + platform, 'ExternalLink', 'primary')
    }
  } else if (sender === 'Waiting for YouTube LIVE') {
    body =
      '<p>Chat will reopen when the live broadcast starts.</p>' +
      button('disconnectSender', 'Disconnect', 'X')
  } else if (sender !== 'Opening') {
    const detail = login
      ? `Sign in on ${platform} and check which account is active. Come back here to open chat for ${esc(c.name)}.`
      : ready
        ? 'Keep the window open or minimized. Messages use the account signed in there.'
        : sender === 'Checking chat'
          ? 'Looking for the message box…'
          : 'Check sign-in, chat rules and availability in the window. Reopen chat after signing in.'
    body = `<p>${detail}</p>
      ${login && c.senderBrowser === 'Firefox' ? '<small>Confirm once to reconnect directly next time. If the site offers “Stay signed in”, choose it in Firefox.</small>' : ''}
      ${login ? button('confirmSender', 'I’m signed in · Open chat', 'Check', 'primary') : ''}
      <div class="row sender-actions">
        ${button('showSender', 'Show window', 'Monitor')}
        ${!ready && !login ? button('confirmSender', 'Reopen chat', 'RefreshCw') : ''}
        ${!login ? button('signInSender', 'Account', 'LogOut') : ''}
        ${button('disconnectSender', 'Disconnect', 'X')}
      </div>`
  }
  return `<section class="sender-panel panel stack" data-channel="${esc(id)}" data-status="${esc(sender)}" data-account="${esc(c.account)}" data-error="${esc(c.senderError)}" aria-live="polite">
    <div class="row">${title}${status ? `<small class="row">${ready ? icon('Check') : ''}${esc(status)}</small>` : ''}</div>
    ${c.senderError ? `<small class="danger">${esc(c.senderError)}</small>` : ''}
    ${body}
  </section>`
}
