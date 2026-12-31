import { btn, esc, logo, icon } from './ui.js'

export const supportsChat = (c) => ['Twitch', 'Kick', 'YouTube'].includes(c.platform)
export const canSend = (c) => supportsChat(c) && !!(c.account || c.sender === 'Ready')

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

export function senderPanel(c, compact = false) {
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
    if (!compact)
      body = `<p>Sign in directly on ${platform} in a separate browser window. No client ID or extension needed.</p>`
    body += button('openSender', 'Connect with ' + platform, 'ExternalLink', 'primary')
  } else if (sender !== 'Opening') {
    const detail = login
      ? `Sign in on ${platform} and check which account is active. Come back here to open chat for ${esc(c.name)}.`
      : ready
        ? 'Keep the window open or minimized. Messages use the account signed in there.'
        : sender === 'Checking chat'
          ? 'Looking for the message box…'
          : 'Check sign-in, chat rules and availability in the window. Reopen chat after signing in.'
    body = `<p>${detail}</p>
      ${login ? button('confirmSender', 'I’m signed in · Open chat', 'Check', 'primary') : ''}
      <div class="row sender-actions">
        ${button('showSender', 'Show window', 'Monitor')}
        ${!ready && !login ? button('confirmSender', 'Reopen chat', 'RefreshCw') : ''}
        ${!login ? button('signInSender', 'Account', 'LogOut') : ''}
        ${button('disconnectSender', 'Disconnect', 'X')}
      </div>`
  }
  return `<section class="sender-panel panel stack" data-channel="${esc(id)}" data-status="${esc(sender)}" data-account="${esc(c.account)}" aria-live="polite">
    <div class="row">${title}${status ? `<small class="row">${ready ? icon('Check') : ''}${esc(status)}</small>` : ''}</div>
    ${body}
  </section>`
}
