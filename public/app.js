import {
  $,
  esc,
  icon,
  ib,
  btn,
  logos,
  logo,
  num,
  clock,
  age,
  tick,
  options,
  empty,
  row,
  events,
  colors,
  hash,
  imageUrl,
  api,
} from './ui.js'
import { demo } from './demo.js'
import { spotlightTools } from './spotlight-tools.js'
import { notesTools } from './notes.js'
import { viewerStrip } from './audience.js'
import { clearDisplay, earlier, splitFeed } from './chat-display.js'
import { supportsChat, canSend, senderPanel, browserPicker, firefoxShortcuts } from './senders.js'
import { enableAudio, isNatural, stopNatural, stopSpeech } from './natural.js'
import { populateVoices, readText, speechRate, volumePercent } from './speech.js'
const path = location.pathname,
  params = new URLSearchParams(location.search),
  overlay = path === '/overlay',
  dock = params.has('dock'),
  activityOnly = path === '/activity'
const body = document.body,
  modal = $('#modal'),
  menu = $('#menu'),
  feed = $('#feed')
if (overlay) body.classList.add('overlay')
if (dock) body.classList.add('dock')
if (activityOnly) body.classList.add('activity')
const start =
  Date.now() - Number(localStorage.demoStart) < 3600000 ? Number(localStorage.demoStart) : Date.now()
localStorage.demoStart = start
const sample = demo(start),
  demoState = JSON.parse(localStorage.demoState || '{}')
Object.assign(sample, demoState)
let live = await fetch('/state').then((r) => r.json()),
  preview =
    !overlay &&
    !params.has('live') &&
    (params.has('sample') || (localStorage.mode ? localStorage.mode === 'demo' : !live.channels.length))
let prefs = live.prefs,
  view = 'all',
  paused = false,
  backlog = 0,
  reply = null,
  targets = [],
  manualTargets = false,
  search = false,
  results = null,
  searchSeq = 0,
  selected,
  person,
  found = [],
  revealed = new Set(),
  rates,
  toastTimer,
  speechOn = false,
  settingsTab = '',
  filterText = '',
  detailPage = '',
  closed = false
const data = () => (preview ? sample : live),
  chans = () => data().channels,
  channel = (id) => chans().find((c) => c.id === id)
const current = () => channel(view)
const messages = () => data().messages
const cleared = () => preview ? sample.chatCleared : prefs.chatCleared
const chatView = () => !search && (view === 'all' || !!current())
let companionCounts = new Map()
const withViewers = () =>
  preview || !companionCounts.size
    ? chans()
    : chans().map((c) => ({ ...c, viewers: companionCounts.get(c.id) ?? c.viewers }))
function updateAudience() {
  if (overlay || activityOnly) return
  const el = $('#audience')
  el.innerHTML = viewerStrip(withViewers())
  el.hidden = !chans().length
}
// During an upgrade the previous server can still be hosting an active broadcast.
// Its temporary Tally companion publishes only counts for that session.
let companionTimer
async function followCompanion(initial = false) {
  clearTimeout(companionTimer)
  if (overlay || activityOnly || live.viewerCounts || closed) return
  let counts = []
  try {
    const result = await fetch('/viewers-' + live.started + '.js', {
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    })
    if (!result.ok) throw Error('Counter offline')
    const [updated, rows] = await result.json()
    if (Date.now() - updated < 15000) counts = rows
  } catch {}
  if (live.viewerCounts || closed) return
  if (JSON.stringify(counts) !== JSON.stringify([...companionCounts])) {
    companionCounts = new Map(counts)
    if (!initial && !preview) {
      updateAudience()
      left()
    }
  }
  companionTimer = setTimeout(followCompanion, 3000)
}
const lookup = (id) =>
  [...messages(), ...data().activity, ...(results || []), ...found].find((m) => m.id === id)
const name = () => prefs.name || (preview ? 'pixelnova' : chans()[0]?.name || 'Streamer')
const isMention = (m) =>
  [name(), ...chans().map((c) => c.name)].some(
    (n) => n && m.text?.toLowerCase().includes('@' + n.toLowerCase()),
  )
const eligible = () => chans().filter((c) => c.account && supportsChat(c))
const destinations = () => chans().filter(canSend)
function defaultTargets() {
  manualTargets = false
  targets = destinations()
    .filter((c) => !current() || view === c.id)
    .map((c) => c.id)
}
function persist() {
  if (preview) {
    if (sample.messages.length > 800) sample.messages = sample.messages.slice(-800)
    localStorage.demoState = JSON.stringify(sample)
  }
}
function toast(t) {
  const el = modal.open ? $('#err') : $('#toast')
  if (!el) return
  el.textContent = t
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    el.textContent = ''
  }, 5200)
}
function fail(e) {
  toast(e.message || String(e))
}
function dialog(title, html, kind = '') {
  detailPage = kind
  modal.innerHTML = `<div class="row"><h2 class="grow">${esc(title)}</h2>${ib('X', 'close', 'Close')}</div>${html}<p id="err" class="danger" style="white-space:pre-line;margin-top:10px" role="status"></p>`
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
  modal.querySelector('[autofocus]')?.focus()
}
function close() {
  modal.close()
  detailPage = ''
}
function popup(anchor, html) {
  menu.innerHTML = html
  menu.hidden = false
  const r = anchor.getBoundingClientRect(),
    w = menu.offsetWidth,
    h = menu.offsetHeight
  menu.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left)) + 'px'
  menu.style.top = Math.max(6, r.bottom + h + 10 > innerHeight ? r.top - h - 5 : r.bottom + 5) + 'px'
}
function hide() {
  menu.hidden = true
  body.classList.remove('openLeft', 'openRight')
}
function nav(i, t, v, count = '') {
  return `<button class="nav ${v === view ? 'active' : ''}" data-a="view:${v}">${icon(i)}<span class="grow cut">${t}</span>${count ? '<span class="num">' + count + '</span>' : ''}</button>`
}
function switchToCounter() {
  const route = (preview ? 'sample' : 'live') + (dock ? '&dock' : '')
  const field = $('#draft')
  if (field?.disabled) return toast('Wait for your message to finish sending.')
  const state = {
    started: live.started,
    preview,
    view,
    text: field?.value || '',
    targets,
    replyId: reply?.id,
    paused,
    scroll: feed.scrollTop,
    focus: body.classList.contains('focus'),
  }
  sessionStorage.setItem('streamsuite.chatReturn', JSON.stringify(state))
  location.assign('http://127.0.0.1:4789/?' + route)
}
function resumeChat() {
  if (overlay || activityOnly) return
  const saved = sessionStorage.getItem('streamsuite.chatReturn')
  if (!saved) return
  sessionStorage.removeItem('streamsuite.chatReturn')
  const state = JSON.parse(saved)
  if (state.started !== live.started || state.preview !== preview) return
  if (channel(state.view) || ['all', 'mentions', 'saved'].includes(state.view)) view = state.view
  targets = state.targets.filter((id) => destinations().some((c) => c.id === id))
  manualTargets = true
  reply = state.replyId ? lookup(state.replyId) : null
  paused = state.paused
  body.classList.toggle('focus', state.focus)
  return state
}
function top() {
  $('#top').innerHTML =
    `${ib('Menu', 'left', 'Channels', 'mobile')}<div class="row word" title="StreamSuite"><img src="/mark.svg" alt=""><span>StreamSuite</span></div><div class="divider"></div>
 <nav class="workspace-switch" aria-label="Workspace">
   <span aria-current="page">${icon('MessagesSquare')}Chat</span>
   <button data-a="counter" aria-label="Viewer counter" title="Viewer counter">${icon('Eye')}<span class="long-label">Viewer counter</span><span class="short-label">Counter</span></button>
 </nav>
 <button class="mode" data-a="mode" aria-label="${preview ? 'Demo mode' : 'Local session'}">${preview ? icon('FlaskConical') : '<i class="dot"></i>'}<span>${preview ? 'Demo mode' : 'Local session'}</span>${icon('ChevronDown')}</button>
 <div class="grow"></div>${btn('Pencil', 'stream', 'Stream info')}${btn('Monitor', 'overlay', 'Overlay')}<div class="divider"></div>${ib('Settings', 'settings', 'Settings')}
 <button data-a="account" title="Profile and accounts"><img class="profile" src="/avatars/${prefs.avatar ?? 14}.svg" alt="Profile"></button>`
}
const spot = spotlightTools({
  state: data,
  preview: () => preview,
  lookup,
  dialog,
  close,
  toast,
  bottom,
  paused: () => paused,
})
const notes = notesTools({
  preview: () => preview,
  dialog,
  refresh: () => {
    if (!overlay) drawFeed()
  },
})
window.addEventListener('storage', (e) => {
  if (!overlay && e.key?.startsWith('streamsuite.notes.')) drawFeed()
})
function left() {
  const channels = withViewers()
  $('#left').innerHTML =
    `<div class="row mobile drawer-brand"><img src="/mark.svg" width="25" alt="">StreamSuite</div><div class="section row"><span class="grow">Channels</span>${ib('Plus', 'add', 'Add channel')}</div>
 ${nav('Layers', 'All chats', 'all')}
 ${channels
   .map(
     (c) =>
       `<button class="nav ${view === c.id ? 'active' : ''}" data-a="view:${c.id}" title="${esc(c.platform + ' · ' + c.status)}">${logo(c.platform)}<span class="grow cut">${esc(c.name)}</span><small>${c.viewers != null ? num(c.viewers) : c.status === 'Connected' ? '<i class="dot"></i>' : c.status === 'Connecting' ? '…' : c.status === 'Pair tab' ? 'Pair' : c.status === 'Waiting' ? 'Waiting' : c.status === 'Sign in' ? 'Sign in' : 'Retry'}</small></button>`,
   )
   .join('')}
 <button class="nav add" data-a="add">${icon('Plus')} Add channel</button>
 <hr><div class="section row">Tools</div>
 ${nav('AtSign', 'Mentions', 'mentions', messages().filter(isMention).length)}
 ${nav('Bookmark', 'Saved', 'saved')}
 <button class="nav" data-a="spot">${icon('Pin')}Spotlight</button>
 <button class="nav" data-a="notes">${icon('Pencil')}User notes</button>
 <button class="nav" data-a="chatters">${icon('UsersRound')}Chatters</button>
 <button class="nav" data-a="poll">${icon('ChartColumnBig')}Polls${data().poll && !data().poll.ended ? '<i class="dot"></i>' : ''}</button>`
}
function bar() {
  updateAudience()
  const c = current()
  $('#bar').innerHTML =
    `${dock ? ib('Menu', 'dockmenu', 'Channels and settings') : ''}${c ? logo(c.platform) : ''}<h1 class="cut">${esc(c?.name || { all: 'All chats', mentions: 'Mentions', saved: 'Saved' }[view])}</h1>
 ${c ? ib('Settings', 'manage:' + c.id, 'Manage channel') : ''}
 ${!c && view === 'all' ? ib('UsersRound', 'chatters', 'Chatters', 'people') : ''}
 <div class="grow"></div>
 ${chatView() && chans().length ? `<button class="ib clear-chat" data-a="clearChat" aria-label="Clear chat" title="Clear ${c ? 'this channel' : 'all chats'} from the display and OBS. Scroll up for history.">${icon('Eraser')}<span>Clear chat</span></button>` : ''}
 ${ib('Search', 'search', 'Search 30 days of chat', search ? 'on' : '')}
 ${ib(paused ? 'Play' : 'Pause', 'pause', paused ? 'Resume chat' : 'Pause chat', paused ? 'on' : '')}
 <div class="speech-tools">
   ${ib(speechOn ? 'Volume2' : 'VolumeX', 'voice', speechOn ? 'Stop reading aloud' : 'Read aloud', speechOn ? 'on' : '')}
   ${ib('ChevronDown', 'speechSettings', 'TTS settings', 'speech-arrow')}
 </div>
 <div class="divider"></div>${ib('ExternalLink', 'pop', 'Pop out chat', 'wide')}${ib(body.classList.contains('focus') ? 'Minimize' : 'Maximize', 'focus', 'Focus chat', 'wide')}${!dock ? ib('Activity', 'right', 'Activity', 'narrow') : ''}${ib('Ellipsis', 'more', 'More tools', 'mobile')}`
  $('#activityBar').innerHTML =
    `${icon('Activity')}<h2 class="grow">Activity</h2>${ib('ListFilter', 'filter', 'Filter activity', prefs.hidden?.length || prefs.byPlatform?.length || prefs.hidePlatforms?.length ? 'on' : '')}${activityOnly ? '' : ib('ExternalLink', 'popactivity', 'Pop out activity')}${activityOnly ? '' : ib('X', 'closeSide', 'Close activity', 'narrow')}`
}
function extras() {
  const c = current(),
    p = data().poll
  $('#extras').innerHTML = search
    ? `<div class="row"><input id="search" type="search" value="${esc(filterText)}" placeholder="Search messages or names · 30 days" autocomplete="off">${ib('X', 'search', 'Close search')}</div>`
    : c && !preview
      ? `<div class="row"><span class="grow muted">${esc(c.status)} · ${esc(c.note || c.account || 'Read only')}</span>${btn('Settings', 'manage:' + c.id, 'Manage')}</div>`
      : p && !p.ended
        ? `<button class="row" data-a="poll">${icon('ChartColumnBig')} ${esc(p.title)} · View poll</button>`
        : ''
}
function avatar(m) {
  return `<button class="avatar" data-a="profile:${m.id}" title="${esc(m.name)}"><img src="${imageUrl(m.avatar) || '/avatars/' + (m.av ?? hash(m.name) % 40) + '.svg'}" referrerpolicy="no-referrer" alt="">${logo(channel(m.c)?.platform)}</button>`
}
function rich(m) {
  const c = channel(m.c)
  return String(m.text || '')
    .split(/(\s+)/)
    .map((w) => {
      const im = imageUrl(m.images?.[w] || c?.emotes?.[w])
      if (im || w === ':gg:')
        return `<img class="emo" src="${im || '/gg.svg'}" alt="${esc(w)}" title="${esc(w)}" referrerpolicy="no-referrer">`
      if (w.startsWith('@')) return '<b>' + esc(w) + '</b>'
      if (/^https?:\/\//i.test(w))
        return `<a target="_blank" href="${esc(w)}" rel="noreferrer">${esc(w)}</a>`
      return esc(w)
    })
    .join('')
}
function message(m, simple = false) {
  const color = /^#[a-f0-9]{6}$/i.test(m.color || '')
    ? m.color
    : colors[(m.av ?? hash(m.name)) % colors.length]
  const role = { Mod: 'ShieldCheck', Sub: 'Star', VIP: 'Gem', Host: 'Crown' }[m.role]
  const gone = m.removed && !revealed.has(m.id)
  return `<article class="message ${!simple && spot.selected(m.id) ? 'spot-active ' : ''}${isMention(m) ? 'mention' : ''}" data-mid="${m.id}">
 ${avatar(m)}<div class="grow">
 ${m.reply ? '<div class="row replyline">' + icon('Reply') + esc(m.reply) + '</div>' : ''}
 <div class="row by"><button class="cut" style="color:${prefs.theme === 'Light' && !overlay ? 'color-mix(in srgb,' + color + ' 53%,black)' : color}" data-a="profile:${m.id}">${esc(m.name)}</button>
 ${role ? '<span class="badge ' + m.role + '" title="' + m.role + '">' + icon(role) + '</span>' : ''}
 <time title="${new Date(m.t).toLocaleString()}">${new Date(m.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}</time>${m.saved && !overlay ? icon('BookmarkCheck') : ''}${!simple && !overlay ? '<span class="spot-marker">' + icon('Pin') + '</span>' + (notes.has(m, channel(m.c)) ? ib('Pencil', 'note:' + m.id, 'View private note', 'note-flag') : '') : ''}</div>
 ${m.removed ? '<small class="danger">' + esc(m.removed.kind + ' by ' + m.removed.by) + ' ' + (m.removed.until ? '<span data-until="' + m.removed.until + '"></span>' : '') + ' · Double-click to toggle</small>' : ''}
 ${gone ? '' : '<div class="body">' + rich(m) + '</div>'}</div>
 ${simple ? '' : `<div class="actions">${spot.pinButton(m)}${ib('Reply', 'reply:' + m.id, 'Reply')}${ib(m.saved ? 'BookmarkCheck' : 'Bookmark', 'save:' + m.id, m.saved ? 'Unsave' : 'Save')}${ib('Ellipsis', 'actions:' + m.id, 'Message options')}</div>`}</article>`
}
function filtered() {
  return (results || messages()).filter(
    (m) =>
      m.text &&
      channel(m.c) &&
      (!current() || m.c === view) &&
      (view !== 'mentions' || isMention(m)) &&
      (view !== 'saved' || m.saved),
  )
}
function bottom() {
  feed.scrollTop = feed.scrollHeight
}
function resetScrollback(before, after) {
  if (!chatView()) return
  const changed = current()
    ? before?.all !== after?.all || before?.[view] !== after?.[view]
    : JSON.stringify(before) !== JSON.stringify(after)
  if (!changed) return
  paused = false
  backlog = 0
  if (reply && earlier(reply, after)) reply = null
}
async function clearChat() {
  if (!chatView()) return
  const id = current()?.id
  const chatCleared = clearDisplay(cleared(), id)
  if (preview) {
    resetScrollback(cleared(), chatCleared)
    sample.chatCleared = chatCleared
    persist()
    draw()
  } else {
    await api('prefs', { values: { chatCleared } })
  }
  toast((id ? 'Channel display cleared' : 'Chat display cleared') + ' · Scroll up for history')
}
function showHistory() {
  if (!feed.querySelector('.earlier-chat')) return
  pause(true)
  feed.scrollTop = Math.max(0, feed.scrollHeight - feed.clientHeight * 1.8)
}
let batch = false
function drawFeed(force = true) {
  if (overlay) return drawOverlay()
  if (paused && !force) return
  const pos = feed.scrollTop
  const arr = filtered()
  const { history, current: fresh } = splitFeed(arr, chatView() ? cleared() : null)
  if (history.length) {
    const hint = `<button class="chat-history-hint" data-a="showHistory">${icon('ArrowUp')}Scroll up for earlier messages</button>`
    feed.innerHTML =
      `<div class="earlier-chat">${history.map(m => message(m)).join('')}<div class="chat-boundary">Earlier messages</div></div>` +
      `<div class="current-chat">${fresh.length ? fresh.map(m => message(m)).join('') : hint}</div>`
  } else feed.innerHTML =
    arr.map((m) => message(m)).join('') ||
    (!chans().length
      ? empty(
          'MessagesSquare',
          'Connect your first channel',
          'Add a live channel to bring its messages into StreamSuite.',
          btn('Plus', 'add', 'Add channel', 'primary') + btn('FlaskConical', 'demo', 'Try demo'),
        )
      : search
        ? empty('Search', 'No matching messages', 'Try a different search.')
        : view === 'saved'
          ? empty('Bookmark', 'No saved messages', 'Use the bookmark on a message to save it here.')
          : view === 'mentions'
            ? empty(
                'AtSign',
                'No mentions yet',
                'Messages that mention @' + name() + ' will show up here.',
              )
            : empty(
                'Radio',
                'Waiting for chat',
                current()?.note || 'Messages will appear when a connected channel receives chat.',
                btn('Settings', 'account', 'Manage channels'),
              ))
  if (paused) feed.scrollTop = pos
  else bottom()
}
function append() {
  if (batch) return
  batch = true
  requestAnimationFrame(() => {
    batch = false
    if (overlay) return drawOverlay()
    if (paused || results) return
    const target = feed.querySelector('.current-chat') || feed
    const arr = filtered(),
      last = target.lastElementChild?.dataset.mid
    const index = arr.findLastIndex((m) => m.id === last)
    if (index < 0) return drawFeed()
    const incoming = arr.slice(index + 1)
    if (chatView() && incoming.some(m => earlier(m, cleared()))) return drawFeed()
    target.insertAdjacentHTML('beforeend', incoming.map(m => message(m)).join(''))
    const history = feed.querySelector('.earlier-chat')
    if (history && target.children.length + history.children.length - 1 > arr.length) {
      const kept = new Set(arr.map(m => m.id))
      for (const row of feed.querySelectorAll('[data-mid]'))
        if (!kept.has(row.dataset.mid)) row.remove()
      if (!history.querySelector('[data-mid]')) return drawFeed()
    }
    while (target.children.length > 800) target.firstElementChild.remove()
    bottom()
  })
}
function eventVisible(m) {
  const platform = channel(m.c)?.platform
  return (
    platform &&
    !prefs.hidden?.includes(m.event) &&
    !prefs.hidePlatforms?.includes(platform) &&
    !prefs.byPlatform?.includes(platform + '/' + m.event)
  )
}
function activity() {
  if (overlay) return
  const list = data().activity.filter((m) => eventVisible(m) && (!current() || m.c === view))
  $('#activity').innerHTML =
    list
      .reverse()
      .map((m) => {
        const [ic, col] = events[m.event] || events.Follow
        const curr = prefs.currency,
          rate = (s) => (s === 'USD' ? 1 : rates?.rates?.[s])
        const amount =
          curr && m.amount && curr !== m.currency && rate(curr) && rate(m.currency)
            ? ' · ≈ ' +
              new Intl.NumberFormat(undefined, { style: 'currency', currency: curr }).format(
                (m.amount * rate(curr)) / rate(m.currency),
              )
            : ''
        return `<div class="row event"><div class="tile" style="color:${col}" title="${m.event}">${icon(ic)}</div>
 <div class="grow"><div class="row"><button class="evname" data-a="profile:${m.id}">${esc(m.name)}</button>${logo(channel(m.c).platform)}<span class="grow"></span><time data-time="${m.t}">${age(m.t)}</time></div>
 <div class="detail">${esc(m.detail || m.event)}${amount}</div>${m.text && !m.removed ? '<div class="quote">' + esc(m.text) + '</div>' : ''}</div></div>`
      })
      .join('') ||
    empty('Activity', 'No activity yet', 'Supporter events from your channels appear here.')
}
function destinationLabel() {
  return (!preview && !destinations().length
    ? icon('Cable') + 'Connect to send'
    : 'Send to ' + (targets.map((id) => logo(channel(id)?.platform)).join('') || 'Select')
  ) + icon('ChevronDown')
}
function composer() {
  const draft = $('#draft')?.value || ''
  $('#compose').innerHTML =
    `<div class="compose">${reply ? '<div class="row"><span class="grow cut muted">Replying to ' + esc(reply.name) + '</span>' + ib('X', 'cancelreply', 'Cancel reply') + '</div>' : ''}
 <textarea id="draft" rows="1" maxlength="500" placeholder="${preview ? 'Send a message…' : 'Type a message…'}" aria-label="Message">${esc(draft)}</textarea>
 <div class="row"><button class="targets" data-a="targets">${destinationLabel()}</button>
 <div class="grow"></div>${ib('Smile', 'emoji', 'Emotes and emoji')}<button class="send primary" title="Send message" aria-label="Send message" data-a="send">${icon('Send')}</button></div></div>`
}
function times() {
  document.querySelectorAll('[data-time]').forEach((e) => (e.textContent = age(+e.dataset.time)))
  document
    .querySelectorAll('[data-until]')
    .forEach((e) => (e.textContent = clock(Math.max(0, (+e.dataset.until - Date.now()) / 1000))))
  const p = data().poll
  if (preview && p && !p.ended && Date.now() > p.until) {
    p.ended = true
    persist()
    if (detailPage === 'poll') pollBox()
    extras()
    left()
  }
}
function applyPrefs() {
  for (const [cls, yes] of Object.entries({
    light: prefs.theme === 'Light' && !overlay,
    purple: prefs.theme === 'Twitch',
    compact: !overlay && prefs.compact,
    noav: !overlay && prefs.avatars === false,
    notime: overlay || prefs.time === false,
    nobadge: overlay ? prefs.overlayBadges === false : prefs.badges === false,
  }))
    body.classList.toggle(cls, !!yes)
  body.style.setProperty('--chat', (overlay ? prefs.overlaySize || 24 : prefs.size || 16) + 'px')
  body.style.setProperty('--weight', overlay ? prefs.overlayWeight || 500 : prefs.weight || 430)
  if (overlay) {
    body.dataset.layout = prefs.layout || 'Classic'
    body.style.setProperty('--emotes', (prefs.emoteSize || 150) / 100 + 'em')
    body.style.setProperty('--shadow', prefs.shadow === false ? 'none' : '0 1px 4px #000')
    body.style.setProperty('--outline', prefs.outline ? '3px #000' : '0 transparent')
  }
  body.style.setProperty('--f', fontFamily(overlay ? prefs.overlayFont : prefs.font))
  body.style.setProperty('--opacity', (prefs.opacity ?? 55) / 100)
  if (!overlay && prefs.currency && !rates)
    api('rates')
      .then((r) => {
        rates = r
        activity()
      })
      .catch(() => toast('Exchange rates unavailable. Showing original amounts.'))
}
function fontFamily(font) {
  return font === 'Mono'
    ? 'Consolas,monospace'
    : font === 'System'
      ? 'system-ui'
      : 'Inter,Arial,sans-serif'
}
function onAir(m) {
  const only = params.get('channel')
  return (
    channel(m.c) && !earlier(m, prefs.chatCleared) &&
    (only ? m.c === only : !prefs.overlayHidden?.includes(m.c)) &&
    (!prefs.fade || Date.now() - m.t < prefs.fade * 1000)
  )
}
function drawOverlay() {
  const merged = new Map()
  for (const m of live.messages) {
    if (!onAir(m)) continue
    if (m.removed) {
      if (prefs.overlayMod)
        merged.set(m.id, {
          ...m,
          text: m.removed.kind + ' by ' + m.removed.by,
          removed: null,
          reply: null,
        })
    } else if (m.text) merged.set(m.id, m)
  }
  if (prefs.overlayActivity !== false)
    for (const m of live.activity) {
      if (!onAir(m) || m.removed || !eventVisible(m)) continue
      merged.set(m.id, { ...m, text: '✦ ' + (m.detail || m.event) + (m.text ? ' · ' + m.text : '') })
    }
  const arr = [...merged.values()].sort((a, b) => a.t - b.t).slice(-(prefs.lines || 8))
  const app = $('#app')
  const visible = new Set(arr.map((m) => m.id))
  for (const child of [...app.children]) if (!visible.has(child.dataset.mid)) child.remove()
  for (const m of arr)
    if (!app.querySelector('[data-mid="' + m.id + '"]'))
      app.insertAdjacentHTML('beforeend', message(m, true))
  for (const el of app.querySelectorAll('.message:not(.fading)'))
    if (prefs.fade) {
      el.classList.add('fading')
      el.animate([{ opacity: 1 }, { opacity: 0 }], {
        delay: Math.max(0, millis(el) - 750),
        duration: 750,
        fill: 'forwards',
      })
    }
  function millis(el) {
    return merged.get(el.dataset.mid).t + prefs.fade * 1000 - Date.now()
  }
  if (prefs.platforms === false) document.querySelectorAll('.brand').forEach((x) => x.remove())
  if (prefs.overlayAv === false)
    document.querySelectorAll('.avatar').forEach((x) => {
      x.classList.add('icononly')
      x.querySelector('img')?.remove()
      if (prefs.platforms === false) x.remove()
    })
}
function draw() {
  applyPrefs()
  if (overlay) return drawOverlay()
  top()
  left()
  bar()
  extras()
  drawFeed()
  if (!activityOnly) spot.sync()
  activity()
  composer()
  jump()
}
function jump() {
  $('#jump').innerHTML = paused
    ? btn('ArrowDown', 'pause', backlog ? backlog + ' new · Resume' : 'Resume chat')
    : ''
}
function pause(v) {
  paused = v
  backlog = 0
  bar()
  jump()
  if (!v) drawFeed()
}
async function select(v) {
  view = v
  paused = false
  reply = null
  search = false
  results = null
  filterText = ''
  searchSeq++
  defaultTargets()
  draw()
  if (['saved', 'mentions'].includes(view)) await runSearch('')
}
async function runSearch(q) {
  filterText = q
  const n = ++searchSeq
  let arr = preview
    ? messages().filter((m) => (m.name + ' ' + m.text).toLowerCase().includes(q.toLowerCase()))
    : await api('search', {
        q,
        id: current()?.id,
        saved: view === 'saved',
        terms:
          view === 'mentions' ? [name(), ...chans().map((c) => c.name)].map((s) => '@' + s) : undefined,
      })
  if (n === searchSeq) {
    results = arr
    drawFeed()
  }
}
function mode(value) {
  if (dock) {
    location.href = path + '?dock&' + (value ? 'sample' : 'live')
    return
  }
  preview = value
  if (!preview) importSavedChats()
  localStorage.mode = value ? 'demo' : 'live'
  $('#draft').value = ''
  close()
  select('all')
}
function showMode(a) {
  popup(
    a,
    row('Radio', 'live', 'Local session', preview ? '' : 'accent') +
      row('FlaskConical', 'demo', 'Demo mode', preview ? 'accent' : '') +
      '<hr>' +
      row('Plus', 'add', 'Add live channel') +
      row('LogOut', 'stop', 'Stop local server'),
  )
}
function chooseIds(list, checked = list.map((c) => c.id)) {
  return list
    .map((c) =>
      tick('dest', logo(c.platform) + esc(c.name), checked.includes(c.id)).replace(
        'name="dest"',
        'name="dest" value="' + c.id + '"',
      ),
    )
    .join('')
}
function picked(form) {
  return [...form.querySelectorAll('[name=dest]:checked')].map((x) => x.value)
}
function switchDialog() {
  dialog(
    'Add a channel',
    `<form id="addForm">
 ${preview ? '<p>You’re in demo mode. Adding a channel opens your local session and leaves the samples behind.</p>' : ''}
 <label>Platform<select name="platform" id="platform">${options(Object.keys(logos), 'Twitch')}</select></label>
 <label>Channel or stream URL<input name="name" placeholder="Channel handle" required autocomplete="off" autofocus></label>
 <p id="hint"></p><button class="btn primary">Add channel</button></form>`,
  )
  hint()
}
function hint() {
  const p = $('#platform').value
  if (['TikTok', 'X'].includes(p) && !live.builtInReaders) {
    $('#hint').textContent = 'Restart StreamSuite between broadcasts to enable the built-in reader. This session still needs the extension.'
    return
  }
  $('#hint').textContent =
    {
      YouTube:
        'Enter @handle for automatic discovery, or paste a specific YouTube watch URL. Add separate URLs for simultaneous streams.',
      Twitch: 'Use a public Twitch login. Connect your account later for posting and moderation.',
      Kick: 'Use a channel slug. If the public connection is blocked, pair an open chat tab.',
      TikTok: 'Enter @handle or a TikTok LIVE link. The built-in Windows reader opens a muted page in the background. First use downloads about 10 MB from Microsoft via NuGet. No extension required.',
      X: 'Paste the x.com/i/broadcasts/… link for best results, or enter @handle to check the profile. The muted Windows reader may need sign-in. First use downloads about 10 MB from Microsoft via NuGet.',
      Rumble:
        'Enter a Rumble name or paste a public channel or live video URL. Chat connects automatically, with no account or extension.',
    }[p] ||
    'Enter a handle, then pair a live chat tab using the included extension. Experimental and read-only.'
}
function account() {
  dialog(
    'Profile & channels',
    `<div class="stack"><form id="profileForm"><label>Display name for mentions<input name="name" value="${esc(prefs.name || '')}" placeholder="${esc(name())}" maxlength="40"></label>
 <div class="row" style="flex-wrap:wrap">${[14, 0, 1, 2, 3, 4, 5, 6].map((i) => `<label><input type="radio" name="avatar" value="${i}" ${(prefs.avatar ?? 14) == i ? 'checked' : ''}><img class="profile" src="/avatars/${i}.svg" alt="Avatar ${i}"></label>`).join('')}</div>
 <button class="btn">Save profile</button></form><hr><h3>Local channels</h3>
 ${live.channels.map((c) => `<button class="row panel" data-a="manage:${c.id}">${logo(c.platform)}<span class="grow cut">${esc(c.name)}</span><small>${esc(c.account || c.status)}</small>${icon('ChevronRight')}</button>`).join('') || '<p>No channels connected yet.</p>'}
 ${btn('Plus', 'add', 'Add channel', 'primary')}${preview ? btn('Radio', 'live', 'Leave demo mode') : ''}</div>`,
  )
}
const firefox = firefoxShortcuts(localStorage, api)
function importSavedChats() {
  if (!overlay && !activityOnly && !dock && !preview)
    firefox.importSaved(live).catch(fail)
}
const liveChannel = (id) => live.channels.find(c => c.id === id)
function signInBrowser() {
  return $('#senderBrowser')?.value ?? (live.senderBrowsers?.includes(localStorage.senderBrowser)
    ? localStorage.senderBrowser : live.preferredBrowser)
}
function connectionPanel(c, compact) {
  return senderPanel(c, compact, signInBrowser() === 'Firefox' && firefox.saved(c.id))
}
function reconnectButton() {
  const n = firefox.available(live.channels).length
  return signInBrowser() === 'Firefox' && n > 1
    ? btn('RefreshCw', 'resumeFirefox', 'Reconnect ' + n + ' Firefox chats', 'primary') : ''
}
async function resumeFirefox() {
  if (signInBrowser() !== 'Firefox') return
  const errors = []
  for (const c of firefox.available(live.channels)) {
    try {
      await firefox.open(liveChannel(c.id), 'Firefox')
    } catch (e) {
      errors.push(c.platform + ' · ' + e.message)
    }
  }
  if (errors.length) toast(errors.join('\n'))
}
function connectBox() {
  if (!live.browserSending || preview) return account()
  const list = live.channels.filter(supportsChat)
  dialog('Connect to send', `<div class="stack">
    ${browserPicker(live, localStorage.senderBrowser)}
    ${tick('autoReconnectChats', 'Reconnect confirmed chats at startup', prefs.autoReconnectChats !== false)}
    <p>Sign in once in the separate browser window. Disconnect a channel to stop it from reopening.</p>
    <div id="resumeFirefox" class="stack">${reconnectButton()}</div>
    ${list.length ? list.map((c) => connectionPanel(c, true)).join('') : '<p>Add a Twitch, YouTube or Kick channel to start sending.</p>' + btn('Plus', 'add', 'Add channel', 'primary')}
    <small>Experimental · This browser can remember your sign-in on this PC. Disconnect closes the chat window. Sign out on the site to forget the account.</small>
    <div class="row">${btn('Settings', 'account', 'Manage channels', 'grow')}${btn('Check', 'close', 'Done', 'primary grow')}</div>
  </div>`, 'senders')
}
function readerPanel(c) {
  const message = c.bridge
    ? 'Extension pairing is active. Choose Use built-in reader to switch back.'
    : c.note || 'Waiting for live chat.'
  return `<div id="readerPanel" data-id="${esc(c.id)}" data-state="${esc(c.status)}" data-note="${esc(c.note || '')}" data-bridge="${!!c.bridge}" class="stack">
    <div class="row">${logo(c.platform)} ${c.platform}<div class="grow"></div><strong>${esc(c.status)}</strong></div>
    <p role="status">${esc(message)}</p>
    ${c.bridge ? '' : btn('Monitor', 'showReader:' + c.id, 'Open reader window', 'primary')}
    ${btn('RefreshCw', 'retry:' + c.id, c.bridge ? 'Use built-in reader' : 'Retry connection')}
    <small>Experimental · Read-only. Hiding the reader keeps it running. Sign in only on the platform page. StreamSuite uses a separate local browser profile.</small>
  </div>`
}
function youtubeStatus(c) {
  const video = c.video || c.liveId
  const mode = c.bridge ? 'Paired tab' : c.video ? 'Pinned stream' : 'Auto-detect'
  const link = video && !c.bridge
    ? ` · <a href="https://www.youtube.com/watch?v=${esc(video)}" target="_blank" rel="noreferrer">${esc(video)} ↗</a>`
    : ''
  return `<div class="row">${logo('YouTube')} YouTube<div class="grow"></div>${esc(c.status)}</div>
    <p>${mode}${link}${c.note ? ' · ' + esc(c.note) : ''}</p>`
}
function youtubePanel(c) {
  const directOnly = c.video && c.name === c.video
  return `<div id="youtubeStatus">${youtubeStatus(c)}</div>
    <form id="youtubeForm" class="stack panel" data-id="${esc(c.id)}">
      <label for="youtubeUrl"><b>YouTube stream URL</b></label>
      <input id="youtubeUrl" name="url" required placeholder="https://www.youtube.com/watch?v=…" value="${c.video ? 'https://www.youtube.com/watch?v=' + esc(c.video) : ''}">
      <small>Paste a scheduled or live link to keep chat and viewer count on that video.${directOnly ? ' Replace it for the next stream.' : ' Auto-detect follows your channel when it goes live.'}${c.bridge ? ' This replaces the paired tab.' : ''}</small>
      <div class="row"><button class="btn primary">Use this stream</button>
        ${c.video && !directOnly ? btn('RefreshCw', 'youtubeAuto:' + c.id, 'Auto-detect') : ''}</div>
    </form>`
}
async function changeYouTube(id, url) {
  await api('youtubeTarget', { id, url })
  close()
  toast(url ? 'Connecting to the selected YouTube stream…' : 'Following the YouTube channel…')
}
function manage(id) {
  const c = live.channels.find((c) => c.id === id)
  if (!c) return account()
  const p = c.platform
  const help = {
    Twitch:
      'Use a Twitch user access token. Enable chat:read, chat:edit, user:write:chat, moderator:read:chatters, moderator:manage:chat_messages, moderator:manage:banned_users, channel:manage:broadcast and channel:manage:polls as needed.',
    YouTube:
      'Use a Google OAuth access token with YouTube scope (youtube.force-ssl). Enable YouTube Data API v3 in your project.',
    Kick: 'Use a Kick user access token with user:read, channel:read, chat:write, channel:write, moderation:ban and moderation:chat_message:manage as needed.',
    Rumble:
      'Public chat works automatically. Only use a private Rumble API URL if you want your own account’s extra alerts instead.',
  }[p]
  dialog(
    c.name,
    `<div class="stack">${p === 'YouTube' ? youtubePanel(c) : live.builtInReaders && ['TikTok','X'].includes(p) ? readerPanel(c) : `<div class="row">${logo(p)} ${p}<div class="grow"></div>${esc(c.status)}</div>
 <p>${esc(c.note || c.title || 'Listening for messages')}</p>`}
 ${
   c.account
     ? `<div class="row">Connected as ${esc(c.account)} ${btn('LogOut', 'logout:' + id, 'Disconnect')}</div>`
     : help
       ? `<div class="stack">${
           p === 'Rumble'
             ? ''
             : `${live.browserSending ? browserPicker(live, localStorage.senderBrowser) + connectionPanel(c, false) : '<small>Browser sending requires the latest StreamSuite server and Firefox, Chrome or Edge on Windows.</small>'}
 <details><summary>Advanced · Connect with ${p} API</summary><form id="oauthForm" data-id="${id}"><p>For moderation, stream edits and supported polls, register a web app in the <a target="_blank" rel="noreferrer" href="${{ Twitch: 'https://dev.twitch.tv/console/apps', YouTube: 'https://console.cloud.google.com/apis/credentials', Kick: 'https://kick.com/settings/developer' }[p]}">${p} developer console</a>. ${p === 'YouTube' ? 'Enable YouTube Data API v3. ' : ''}Use this redirect URL.</p><input readonly value="http://localhost:${location.port}/oauth">
 <input name="client" placeholder="Client ID" required autocomplete="off"><input name="secret" type="password" placeholder="Client secret" required autocomplete="off">
 <p>Account credentials are held in memory for this session.</p><button class="btn primary">Prepare sign-in</button></form></details>`
         }
 <details><summary>${p === 'Rumble' ? 'Optional creator alerts' : 'Use an existing access token'}</summary><form id="authForm" data-id="${id}"><p>${help} Credentials stay in memory until the local server stops.</p>
 ${p === 'Twitch' ? '<input name="client" placeholder="Client ID" required>' : ''}<input name="token" type="password" autocomplete="off" placeholder="${p === 'Rumble' ? 'Private HTTPS URL' : 'User access token'}" required><button class="btn primary">Connect</button></form></details></div>`
       : ''
 }
 ${
   p === 'Rumble'
     ? ''
     : `<details ${c.status === 'Pair tab' ? 'open' : ''}><summary>Optional extension pairing</summary>
 <div class="stack"><p>Experimental. In Chrome or Edge, open Extensions, enable Developer mode and choose Load unpacked. Select StreamSuite’s <b>extension</b> folder. In Firefox, open about:debugging#/runtime/this-firefox and load extension/manifest.json as a temporary add-on. Open the stream tab, click the StreamSuite extension and paste a pairing code. Keep the tab open.</p>
 <p>Pairing replaces this channel’s automatic reader. The code works until you reconnect or restart StreamSuite.</p>${btn('Cable', 'pair:' + id, 'Create pairing code')}<div id="code"></div></div></details>`
 }
 ${help ? btn('RefreshCw', 'retry:' + id, 'Retry automatic connection') : ''}
 ${btn('Trash2', 'remove:' + id, 'Remove channel', 'danger')}</div>`,
    'manage',
  )
}

function voicePackControls(confirmRemoval = false) {
  const { naturalVoices, voiceInstall } = live
  if (voiceInstall?.phase === 'removing') {
    return '<div class="voice-pack">Removing natural voices…<progress aria-label="Removing voices"></progress></div>'
  }
  if (naturalVoices?.length) {
    if (confirmRemoval) {
      return `<div class="voice-pack">
        <strong>Uninstall all ${naturalVoices.length} natural voices?</strong>
        <small>This removes the offline pack from this PC and frees about 178 MB. Any selected natural voice will switch to Browser default. You can reinstall the pack later.</small>
        <div class="row">${btn('', 'cancelRemoval', 'Cancel', 'grow')}${btn('Trash2', 'uninstallVoices', 'Uninstall', 'danger grow')}</div>
      </div>`
    }
    return `<div class="voice-pack">
      <small class="row installed-voices">${icon('Check')} ${naturalVoices.length} natural voices installed · Offline</small>
      ${voiceInstall?.phase === 'removeFailed' ? '<small class="danger">Removal failed. Close any other StreamSuite servers and check the voice pack folder before retrying.</small>' : ''}
      ${btn('Trash2', 'askRemoval', 'Uninstall natural voices', 'remove-voices')}
    </div>`
  }
  if (!voiceInstall) return '<small>Restart StreamSuite after your session to enable the voice installer.</small>'
  const { phase, percent, step } = voiceInstall
  const stages = {
    runtime: 'Downloading speech software…',
    prepare: 'Preparing local files…',
    download: 'Downloading the voice model…',
    verify: 'Checking the voices offline…',
  }
  if (stages[phase]) {
    const measured = Number.isFinite(percent)
    const label = stages[phase] + (measured ? ' ' + percent + '%' : '')
    return `<div class="voice-pack"><span>${label}</span>
      <progress aria-label="Voice installation" max="100" ${measured ? 'value="' + percent + '"' : ''}></progress>
      <small>You can close settings while StreamSuite installs the voices.</small></div>`
  }
  const error = {
    runtime: 'Could not download the speech software. Check your connection and that npm is installed.',
    prepare: 'Could not prepare the files. Check your free space and folder permissions.',
    download: 'Could not download or verify the voice model. Check your internet connection.',
    verify: 'The offline voice test failed. Check your Node.js installation and free space.',
  }
  const retry = phase === 'failed'
  return `<div class="voice-pack">
    <strong>28 offline voices · US and UK English</strong>
    <small>Free, optional download. Uses about 178 MB after installation. Allow 1 GB during setup.</small>
    ${retry ? '<small class="danger">' + (error[step] || 'Installation failed. Please try again.') + '</small>' : ''}
    ${btn(retry ? 'RefreshCw' : 'Download', 'installVoices', retry ? 'Retry installation' : 'Install natural voices')}
  </div>`
}
function updateVoicePack(status) {
  live.voiceInstall = status
  if (status.phase === 'removing') stopNatural()
  if (status.voices) live.naturalVoices = status.voices
  const hint = $('#speechHint')
  if (!modal.open || !hint) return
  hint.innerHTML = voicePackControls()
  if (status.voices) {
    const select = $('#speechVoice')
    const reset = status.phase === 'removed' && isNatural(select.value)
    populateVoices(select, reset ? '' : select.value, status.voices)
  }
}
function showRemovalPrompt(open) {
  $('#speechHint').innerHTML = voicePackControls(open)
  $('#speechHint button')?.focus()
}
async function uninstallVoices() {
  updateVoicePack({ phase: 'removing' })
  try {
    const result = await api('uninstallVoices', { confirm: true })
    if (live.voiceInstall.phase === 'removing') updateVoicePack(result)
  } catch (error) {
    if (live.voiceInstall.phase === 'removing') updateVoicePack({ phase: 'removeFailed' })
    throw error
  }
}
async function installVoices() {
  updateVoicePack({ phase: 'runtime' })
  try {
    const status = await api('installVoices')
    if (status.phase === 'ready' || live.voiceInstall.phase === 'runtime') updateVoicePack(status)
  } catch (error) {
    updateVoicePack({ phase: 'failed' })
    throw error
  }
}
function speechControls() {
  const volume = volumePercent(prefs.speechVolume)
  const speed = speechRate(prefs.speechSpeed).toFixed(1)
  return `<div class="stack speech-controls">
    <label>Read aloud<select name="speak">${options(['Chat', 'Activity', 'Both'], prefs.speak)}</select></label>
    <div class="voice-select">
      <label>Voice<select id="speechVoice" name="speechVoice"></select></label>
      <div id="speechHint" role="status">${voicePackControls()}</div>
    </div>
    <div>
      <div class="row"><label class="grow" for="speechVolume">TTS volume</label><output for="speechVolume">${volume}%</output></div>
      <input type="range" id="speechVolume" name="speechVolume" min="0" max="100" value="${volume}" aria-valuetext="${volume}%">
    </div>
    <div>
      <div class="row"><label class="grow" for="speechSpeed">Speed</label><output for="speechSpeed">${speed}×</output></div>
      <input type="range" id="speechSpeed" name="speechSpeed" min="0.5" max="2" step="0.1" value="${speed}" aria-valuetext="${speed}×">
    </div>
    ${btn('Volume2', 'testVoice', 'Test voice')}
  </div>`
}
function speechSettings() {
  dialog('TTS settings', `<form id="speechForm">${speechControls()}<button class="btn primary">Save settings</button></form>`)
  populateVoices($('#speechVoice'), prefs.speechVoice, live.naturalVoices)
}
if (!overlay && window.speechSynthesis) {
  window.speechSynthesis.addEventListener('voiceschanged', () => {
    const select = $('#speechVoice')
    if (modal.open && select) populateVoices(select, select.value, live.naturalVoices)
  })
  if (prefs.speechVoice) window.speechSynthesis.getVoices()
}
function settings() {
  dialog(
    'Settings',
    `<form id="settingsForm">
 <div class="row"><label class="grow">Theme<select name="theme">${options(['Dark', 'Light', 'Twitch'], prefs.theme)}</select></label><label class="grow">Font<select name="font">${options(['Inter', 'System', 'Mono'], prefs.font)}</select></label></div>
 <div class="row"><label class="grow">Text size<select name="size">${options([14, 15, 16, 17, 18, 20, 22, 24, 28, 32], prefs.size || 16)}</select></label><label class="grow">Weight<select name="weight">${options([400, 430, 500, 600, 700], prefs.weight || 430)}</select></label></div>
 ${tick('compact', 'Compact messages', prefs.compact)}
 ${tick('avatars', 'Show avatars', prefs.avatars !== false)}
 ${tick('badges', 'Show badges', prefs.badges !== false)}
 ${tick('time', 'Show timestamps', prefs.time !== false)}
 <hr><h3>Text to speech</h3>${speechControls()}<hr>
 <label>Supporter currency<select name="currency">${options(['Original', 'USD', 'CAD', 'EUR', 'GBP', 'AUD', 'JPY', 'INR', 'BRL', 'MXN', 'CHF', 'KRW'], prefs.currency)}</select></label>
 <p>Conversions use approximate daily rates from Frankfurter. History is stored on this computer for 30 days.</p><button class="btn primary">Save settings</button></form>`,
  )
  populateVoices($('#speechVoice'), prefs.speechVoice, live.naturalVoices)
}
function filter() {
  dialog(
    'Filter activity',
    `<form id="filterForm"><h3>Event types</h3>${Object.entries(events)
      .map(([e, [i]]) =>
        tick('event', icon(i) + e, !prefs.hidden?.includes(e)).replace(
          'name="event"',
          'name="event" value="' + e + '"',
        ),
      )
      .join('')}<hr><h3>Platforms</h3><div class="row" style="flex-wrap:wrap">${Object.keys(logos)
      .map((p) =>
        tick('plat', logo(p) + p, !prefs.hidePlatforms?.includes(p)).replace(
          'name="plat"',
          'name="plat" value="' + p + '"',
        ),
      )
      .join('')}</div><details><summary>Events per platform</summary><div class="stack">${Object.keys(
      logos,
    )
      .map(
        (p) =>
          `<details><summary>${logo(p)} ${p}</summary><div class="stack">${Object.keys(events)
            .map((e) =>
              tick('specific', e, !prefs.byPlatform?.includes(p + '/' + e)).replace(
                'name="specific"',
                'name="specific" value="' + p + '/' + e + '"',
              ),
            )
            .join('')}</div></details>`,
      )
      .join('')}</div></details><button class="btn primary">Apply filters</button></form>`,
  )
}
function overlayBox() {
  dialog(
    'Stream overlay',
    `<form id="overlayForm">${btn('Pin', 'spot', 'Spotlight messages')}${btn('Eye', 'counter', 'Customize viewer counter')}<p>Add this URL as an OBS browser source on this computer. Only real chat appears. Keep the local server running.</p>
 <div class="row"><input class="grow" readonly value="${location.origin}/overlay">${ib('Copy', 'copy', 'Copy overlay link')}</div>
 <div id="preview" style="background:repeating-conic-gradient(#36383e 0 25%,#2b2d31 0 50%) 0 / 20px 20px;padding:12px;border-radius:10px"></div>
 <div class="row"><label class="grow">Layout<select name="layout">${options(['Classic', 'Row', 'Clean', 'Outline', 'Box'], prefs.layout)}</select></label><label class="grow">Font<select name="overlayFont">${options(['Inter', 'System', 'Mono'], prefs.overlayFont)}</select></label></div>
 <div class="row"><label class="grow">Size<select name="overlaySize">${options([14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40, 48], prefs.overlaySize || 24)}</select></label>
 <label class="grow">Messages<input type="number" name="lines" min="1" max="100" required value="${prefs.lines || 8}"></label>
 <label class="grow">Fade (sec)<input type="number" name="fade" min="0" max="3600" required value="${prefs.fade || 0}"></label></div>
 <div class="row"><label class="grow">Weight<select name="overlayWeight">${options([400, 500, 600, 700, 800], prefs.overlayWeight || 500)}</select></label>
 <label class="grow">Emote size (%)<select name="emoteSize">${options([100, 125, 150, 175, 200, 250], prefs.emoteSize || 150)}</select></label></div>
 <label>Background opacity<input name="opacity" type="range" value="${prefs.opacity ?? 55}"></label>
 ${tick('shadow', 'Text shadow', prefs.shadow !== false)}${tick('outline', 'Text outline', prefs.outline)}
 ${tick('overlayActivity', 'Include activity, subs and gifts', prefs.overlayActivity !== false)}${tick('overlayMod', 'Include moderation notices', prefs.overlayMod)}${tick('overlayBadges', 'Show badges', prefs.overlayBadges !== false)}
 ${tick('platforms', 'Show platform icons', prefs.platforms !== false)}${tick('overlayAv', 'Show avatars', prefs.overlayAv !== false)}
 ${live.channels.length ? '<h3>Channels</h3>' + live.channels.map((c) => '<div class="row">' + chooseIds([c], prefs.overlayHidden?.includes(c.id) ? [] : [c.id]) + '<div class="grow"></div>' + ib('Copy', 'copy:' + c.id, 'Copy this channel’s overlay URL') + '</div>').join('') : ''}
 <details><summary>OBS browser dock URLs</summary><div class="stack">${['chat', 'activity'].map((page) => '<div class="row"><input readonly value="' + location.origin + '/' + page + '?live&dock">' + ib('Copy', 'dockurl:' + page, 'Copy ' + page + ' dock URL') + '</div>').join('')}</div></details>
 <small>Use 0 seconds to keep messages visible.</small><button class="btn primary">Save overlay</button></form>`,
  )
  previewOverlay()
}
function previewOverlay() {
  const f = $('#overlayForm').elements
  const preview = $('#preview')
  preview.style.fontWeight = f.overlayWeight.value
  preview.style.fontFamily = fontFamily(f.overlayFont.value)
  preview.style.textShadow = f.shadow.checked ? '0 1px 4px #000' : 'none'
  preview.style.webkitTextStroke = f.outline.checked || f.layout.value === 'Outline' ? '3px #000' : '0'
  preview.style.paintOrder = 'stroke fill'
  $('#preview').innerHTML =
    `<div class="panel row" style="color:white;background:rgba(10,11,14,${['Clean', 'Outline'].includes(f.layout.value) ? 0 : f.opacity.value / 100});font-size:${f.overlaySize.value}px">${f.overlayAv.checked ? '<img class="profile" src="/avatars/2.svg" alt="">' : ''}<div class="grow">${f.platforms.checked ? logo('Twitch') : ''} <b style="color:#bba1ff">NeonFox</b>${['Clean', 'Row'].includes(f.layout.value) ? ' ' : '<br>'}Great play! <img class="emo" src="/gg.svg" style="height:${f.emoteSize.value / 100}em" alt="GG"></div></div>`
}
function streamBox() {
  const list = eligible()
  dialog(
    'Stream info',
    list.length
      ? `<form id="streamForm">${preview ? '<p>Demo edits stay in this workspace.</p>' : ''}
 <label>Stream title<input name="title" maxlength="100" required value="${esc((current() || list[0]).title)}"></label>
 <label>Category · Twitch & Kick<input name="category" placeholder="Leave unchanged" maxlength="100"></label>
 <h3>Update channels</h3>${chooseIds(list)}
 <button class="btn primary">${preview ? 'Update demo streams' : 'Publish changes'}</button></form>`
      : authNeeded(),
  )
}
function authNeeded() {
  return empty(
    'Cable',
    'Connect an account',
    'Open Manage channels and choose Advanced API access for this action. Browser sign-in only sends chat.',
    btn('Settings', 'account', 'Manage channels'),
  )
}
function pollBox() {
  const p = data().poll,
    list = eligible().filter((c) => c.platform !== 'Kick')
  if (!p)
    return dialog(
      'New poll',
      list.length
        ? `<form id="pollForm">${preview ? '<p>Demo poll · Click a choice after starting to simulate votes.</p>' : ''}
 <label>Question<input autofocus name="title" maxlength="60" required placeholder="What should we play next?"></label>
 ${[1, 2, 3, 4].map((n) => '<input name="choice" maxlength="25" placeholder="Choice ' + n + (n > 2 ? ' (optional)' : '') + '" ' + (n < 3 ? 'required' : '') + '>').join('')}
 <label>Duration in seconds<select name="duration">${options([30, 60, 120, 180, 300, 600], 120)}</select></label>
 ${chooseIds(list)}<button class="btn primary">Start poll</button></form>`
        : authNeeded(),
    )
  const votes = p.options.map((_, i) => Object.values(p.votes).reduce((n, v) => n + (v[i] || 0), 0)),
    total = votes.reduce((a, b) => a + b, 0)
  dialog(
    p.ended ? 'Poll results' : 'Live poll',
    `<div class="stack"><h3>${esc(p.title)}</h3><p>${num(total)} ${total === 1 ? 'vote' : 'votes'} · ${p.ended ? 'Ended' : '<span data-until="' + p.until + '"></span>'}</p>
 ${p.options.map((o, i) => `<button class="pollopt" style="--v:${(votes[i] * 100) / (total || 1)}%" ${preview && !p.ended ? 'data-a="vote:' + i + '"' : 'disabled'}><span class="grow">${esc(o)}</span>${votes[i]}</button>`).join('')}
 <p>${esc(p.errors?.join(' · '))}</p>
 ${!p.ended ? btn('Check', 'end', 'End poll', 'primary') : ''}${btn('X', 'dismiss', p.ended ? 'Close results' : 'Dismiss locally')}</div>`,
    'poll',
  )
  times()
}
let roster = []
function chatters(q = '') {
  const map = new Map()
  for (const m of [...roster, ...messages()])
    if (channel(m.c) && (!current() || view === m.c) && m.name.toLowerCase().includes(q.toLowerCase()))
      map.set(m.name + '-' + m.c, m)
  $('#chatterList').innerHTML =
    [...map.values()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(
        (m) =>
          `<button class="nav" data-a="profile:${m.id}">${logo(channel(m.c).platform)}<span class="grow cut">${esc(m.name)}</span><small>${esc(m.role || '')}</small></button>`,
      )
      .join('') || '<p>No chatters found.</p>'
}
async function chatterBox() {
  roster = []
  dialog(
    'Chatters',
    `<div class="stack"><input id="findUser" autofocus placeholder="Search chatters"><p id="rosterInfo">Recent chatters across selected channels.</p><div id="chatterList"></div></div>`,
    'chatters',
  )
  chatters()
  if (preview) return
  for (const c of eligible().filter((c) => c.platform === 'Twitch')) {
    try {
      const list = await api('viewers', { id: c.id })
      if (detailPage !== 'chatters') return
      roster.push(...list.map((name) => ({ id: crypto.randomUUID(), name, c: c.id, role: 'In chat' })))
      $('#rosterInfo').textContent =
        'Includes connected Twitch chatters where authorized (up to 1,000 per channel).'
      chatters($('#findUser').value)
    } catch {}
  }
}
async function history(q) {
  const m = person
  const items = preview
    ? messages().filter(
        (x) => x.c === m.c && x.name === m.name && x.text.toLowerCase().includes(q.toLowerCase()),
      )
    : await api('search', { name: m.name, id: m.c, q })
  if (person !== m || !$('#history') || $('#findHistory').value !== q) return
  found = items
  $('#history').innerHTML =
    items
      .slice()
      .reverse()
      .map((x) => message(x, true))
      .join('') || '<p>No messages found.</p>'
}
async function profile(id, focusNote = false) {
  const m = (person = lookup(id) || roster.find((m) => m.id === id)),
    c = channel(m.c)
  dialog(
    m.name,
    `<div class="stack"><div class="row">${avatar(m)}<div>${esc(c.platform + ' · ' + c.name)}<p id="bio">${preview ? num(50 + hash(m.name)) + ' followers · Joined 2022' : esc(m.role || '')}</p></div></div>
 ${m.text ? `<div class="row">${btn('Reply', 'reply:' + id, 'Reply')}${btn('Bookmark', 'save:' + id, m.saved ? 'Unsave' : 'Save')}${btn('Shield', 'mod:' + id, 'Moderate')}</div>` : ''}
 <div id="noteHost"></div>
 <input type="search" placeholder="Search last 30 days" id="findHistory"><div id="history"></div></div>`,
    'profile',
  )
  notes.profile(m, c, focusNote)
  history('').catch(fail)
  if (!preview && m.uid && c.account)
    try {
      const r = await api('profile', { id: c.id, target: m.uid })
      if ($('#bio') && person === m)
        $('#bio').textContent =
          (r.followers != null ? num(r.followers) + ' followers · ' : '') +
          'Joined ' +
          new Date(r.created).toLocaleDateString()
    } catch {}
}
function moderate(id) {
  const m = lookup(id),
    c = channel(m.c)
  dialog(
    'Moderate ' + m.name,
    preview || (c.account && m.uid)
      ? `<div class="stack">${message(m, true)}<p>${preview ? 'Demo actions only affect local samples.' : 'Actions apply to ' + esc(c.platform + ' · ' + c.name) + '.'}</p>
 ${btn('Trash2', 'do:delete:' + id, 'Delete message')}${btn('Timer', 'do:timeout:' + id, 'Time out for 10 min')}${btn('Ban', 'do:ban:' + id, 'Ban user', 'danger')}</div>`
      : authNeeded(),
  )
}
function confirmAction(t, p, a) {
  dialog(
    t,
    '<div class="stack"><p>' +
      esc(p) +
      '</p>' +
      btn('Check', a, 'Confirm', 'primary') +
      btn('X', 'close', 'Cancel') +
      '</div>',
  )
}
function resultsText(rows) {
  return rows.map((r) => r.name + ' · ' + (r.error || (r.value === 'Submitted in browser' ? r.value : 'Success'))).join('\n')
}
async function send() {
  const field = $('#draft'),
    text = field.value.trim()
  if (!text) return field.focus()
  if (!targets.length)
    return targetBox($('.targets'))
  if (field.disabled) return
  field.disabled = true
  try {
    if (preview) {
      for (const c of targets)
        messages().push({
          id: crypto.randomUUID(),
          name: name(),
          role: 'Host',
          av: prefs.avatar ?? 14,
          c,
          text,
          t: Date.now(),
          reply: reply?.name,
        })
      persist()
    } else {
      const rows = await api('send', { text, ids: targets, reply: reply?.id })
      toast(resultsText(rows))
      if (rows.some((x) => x.error)) {
        targets = rows.filter((x) => x.error).map((x) => x.id)
        manualTargets = true
        composer()
        return
      }
    }
    field.value = ''
    reply = null
    composer()
    pause(false)
    $('#draft').focus()
  } finally {
    field.disabled = false
  }
}
function speak(m) {
  if (
    !speechOn ||
    (m.event && !eventVisible(m)) ||
    m.removed ||
    (m.event && (!prefs.speak || prefs.speak === 'Chat')) ||
    (!m.event && prefs.speak === 'Activity')
  )
    return
  readText(m.name + ' ' + (m.event ? m.detail + ' ' : '') + (m.text || ''), prefs, toast)
}
function speechValues(form) {
  const fields = form.elements
  return {
    speak: fields.speak.value,
    speechVolume: volumePercent(fields.speechVolume.valueAsNumber),
    speechSpeed: speechRate(fields.speechSpeed.valueAsNumber),
    speechVoice: fields.speechVoice.value,
  }
}
async function testVoice() {
  const values = speechValues($('#speechVoice').form)
  if (!values.speechVolume) return toast('TTS is muted. Raise the volume to test the voice.')
  const button = $('[data-a="testVoice"]')
  const label = button.querySelector('span')
  stopSpeech()
  if (isNatural(values.speechVoice)) {
    button.disabled = true
    label.textContent = 'Generating preview…'
  }
  try {
    await readText('Welcome to StreamSuite. This is how your chat will sound.', values, toast)
  } finally {
    button.disabled = false
    label.textContent = 'Test voice'
  }
}
function voice() {
  if (!speechOn) {
    if (isNatural(prefs.speechVoice)) enableAudio()
    else if (!window.speechSynthesis) return toast('Read aloud is unavailable in this browser')
  }
  speechOn = !speechOn
  bar()
  if (!speechOn) stopSpeech()
  else {
    toast(
      volumePercent(prefs.speechVolume)
        ? 'Read aloud on · ' + (prefs.speak || 'Chat')
        : 'TTS is muted in Settings',
    )
    if (preview) speak(prefs.speak === 'Activity' ? sample.activity.at(-1) : messages().at(-1))
  }
}
function emoji(a) {
  const extra = [...new Set(chans().flatMap((c) => Object.keys(c.emotes || {})))].slice(0, 150)
  popup(
    a,
    '<div class="emojis">' +
      (
        '😀 😂 🤣 😅 😎 😍 🤯 🥹 👀 🥳 🤔 🥶 😭 🫡 💀 🔥 💜 ❤️ 💚 💯 🙌 👏 👍 🙏 🎉 🚀 ✨ 🐸 🌸 ' +
        (preview ? ':gg:' : '😆')
      )
        .split(' ')
        .concat(extra)
        .map(
          (w) =>
            '<button data-em="' +
            esc(w) +
            '" title="' +
            esc(w) +
            '">' +
            rich({ c: chans().find((c) => c.emotes?.[w])?.id, text: w }) +
            '</button>',
        )
        .join('') +
      '</div>',
  )
}
function targetBox(a) {
  const list = destinations()
  if (!list.length && !preview) return connectBox()
  popup(
    a,
    list.length
      ? chooseIds(list, targets) + '<hr>' + row('Settings', 'connectBox', 'Manage connections')
      : row('Cable', 'account', 'Connect an account'),
  )
}
function openWindow(activity) {
  window.open(
    (activity ? '/activity' : '/chat') + '?dock&' + (preview ? 'sample' : 'live'),
    'streamsuite' + (activity ? 'Activity' : 'Messages'),
    'popup,width=450,height=760',
  )
}
async function click(a) {
  const [op, id, mid] = a.dataset.a.split(':')
  const m = lookup(id)
  const actions = {
    close,
    stop: () =>
      confirmAction(
        'Stop StreamSuite?',
        'This disconnects all channels and your OBS overlay. Launch Start StreamSuite.cmd to reconnect.',
        'shutdown',
      ),
    shutdown: async () => {
      await api('shutdown')
      close()
    },
    mode: () => showMode(a),
    live: () => mode(false),
    demo: () => mode(true),
    add: switchDialog,
    account,
    connectBox,
    resumeFirefox,
    openSender: () => {
      const browser = signInBrowser()
      if (browser === '') return toast('Select a sign-in browser first.')
      return firefox.open(liveChannel(id), browser)
    },
    reviewSender: () => firefox.open(liveChannel(id), 'Firefox', true),
    confirmSender: () => firefox.confirm(liveChannel(id)),
    signInSender: async () => {
      const c = liveChannel(id)
      await api('signInSender', { id })
      if (c?.senderBrowser === 'Firefox') firefox.forget(id)
    },
    disconnectSender: () => api('disconnectSender', { id }),
    showSender: () => api('showSender', { id }),
    settings,
    counter: switchToCounter,
    spot: () => spot.open(id),
    pin: () => spot.toggle(id),
    unpin: () => spot.clear(),
    spotcopy: spot.copy,
    note: () => profile(id, true),
    notes: notes.list,
    overlay: overlayBox,
    stream: streamBox,
    view: () => select(id),
    manage: () => (preview && channel(id) ? account() : manage(id)),
    profile: () => profile(id),
    chatters: chatterBox,
    filter,
    poll: pollBox,
    dockmenu: () =>
      popup(
        a,
        row('Layers', 'view:all', 'All chats') +
          chans()
            .map(
              (c) =>
                '<button data-a="view:' + c.id + '">' + logo(c.platform) + esc(c.name) + '</button>',
            )
            .join('') +
          '<hr>' +
          row('AtSign', 'view:mentions', 'Mentions') +
          row('Bookmark', 'view:saved', 'Saved') +
          row('ChartColumn', 'poll', 'Polls') +
          row('Pin', 'spot', 'Spotlight') +
          row('Pencil', 'notes', 'User notes') +
          row('Eye', 'counter', 'Viewer counter') +
          row('Plus', 'add', 'Add channel') +
          row('Settings', 'settings', 'Settings'),
      ),
    left: () => body.classList.add('openLeft'),
    right: () => body.classList.add('openRight'),
    closeSide: hide,
    more: () =>
      popup(
        a,
        row('Settings', 'settings', 'Settings') +
          row('UsersRound', 'chatters', 'Chatters') +
          row('ExternalLink', 'pop', 'Pop out') +
          row('Monitor', 'overlay', 'Overlay') +
          row('Pin', 'spot', 'Spotlight') +
          row('Pencil', 'notes', 'User notes') +
          row('Eye', 'counter', 'Viewer counter') +
          row('FlaskConical', 'mode', 'Session'),
      ),
    voice,
    speechSettings,
    installVoices,
    askRemoval: () => showRemovalPrompt(true),
    cancelRemoval: () => showRemovalPrompt(false),
    uninstallVoices,
    testVoice,
    clearChat,
    showHistory,
    pause: () => pause(!paused),
    focus: () => {
      body.classList.toggle('focus')
      bar()
      bottom()
    },
    pop: () => openWindow(false),
    popactivity: () => openWindow(true),
    search: () => {
      search = !search
      filterText = ''
      results = null
      searchSeq++
      bar()
      extras()
      drawFeed()
      $('#search')?.focus()
      if (!search && ['saved', 'mentions'].includes(view)) runSearch('')
    },
    targets: () => targetBox(a),
    emoji: () => emoji(a),
    send,
    reply: () => {
      close()
      reply = m
      targets = destinations()
        .filter((c) => c.id === m.c)
        .map((x) => x.id)
      composer()
      $('#draft').focus()
    },
    cancelreply: () => {
      reply = null
      defaultTargets()
      composer()
    },
    save: async () => {
      close()
      if (preview) {
        m.saved = !m.saved
        persist()
        drawFeed()
      } else await api('save', { id })
      if (view === 'saved') await runSearch(filterText)
      toast(m.saved ? 'Message saved' : 'Bookmark updated')
    },
    actions: () =>
      popup(
        a,
        row('UserRound', 'profile:' + id, 'View profile') +
          row('Pencil', 'note:' + id, 'Private note') +
          (!m?.removed && m?.text ? row('Pin', 'spot:' + id, 'Preview Spotlight') : '') +
          row('Copy', 'text:' + id, 'Copy message') +
          row('Shield', 'mod:' + id, 'Moderate'),
      ),
    text: async () => {
      await navigator.clipboard.writeText(m.text)
      toast('Message copied')
    },
    mod: () => moderate(id),
    do: () =>
      confirmAction(
        { delete: 'Delete message?', timeout: 'Time out for 10 minutes?', ban: 'Ban user?' }[id],
        lookup(mid).name + ' · ' + channel(lookup(mid).c).platform,
        'confirm:' + id + ':' + mid,
      ),
    confirm: async () => {
      const msg = lookup(mid)
      if (preview) {
        for (const x of messages())
          if (x.id === mid || (id !== 'delete' && x.name === msg.name && x.c === msg.c))
            x.removed = {
              kind: { delete: 'Deleted', timeout: 'Timed out', ban: 'Banned' }[id],
              by: name(),
              until: id === 'timeout' ? Date.now() + 600000 : null,
            }
        persist()
        drawFeed()
        spot.sync()
      } else await api('mod', { id: msg.c, kind: id, mid })
      close()
      toast('Moderation action applied')
    },
    dockurl: async () => {
      await navigator.clipboard.writeText(location.origin + '/' + id + '?live&dock')
      toast('Dock URL copied')
    },
    copy: async () => {
      await navigator.clipboard.writeText(location.origin + '/overlay' + (id ? '?channel=' + id : ''))
      toast('Overlay URL copied')
    },
    showReader: async () => {
      await api('showReader', { id })
    },
    pair: async () => {
      const key = await api('pair', { id })
      $('#code').innerHTML = '<input readonly value="' + key + '">'
      $('#code input').select()
      await navigator.clipboard.writeText(key)
      toast('Pairing code copied')
    },
    youtubeAuto: () => changeYouTube(id, ''),
    retry: async () => {
      await api('retry', { id })
      if ($('#readerPanel')) return
      close()
      toast('Reconnecting…')
    },
    logout: async () => {
      await api('logout', { id })
      close()
      toast('Account disconnected')
    },
    remove: () =>
      confirmAction(
        'Remove channel?',
        'This deletes this channel and its stored messages from this computer.',
        'forget:' + id,
      ),
    forget: async () => {
      await api('remove', { id })
      firefox.forget(id)
      close()
      if (!preview) select('all')
    },
    vote: () => {
      data().poll.votes.demo[+id]++
      persist()
      pollBox()
    },
    end: async () => {
      if (preview) {
        sample.poll.ended = true
        persist()
        pollBox()
        draw()
      } else await api('end')
    },
    dismiss: async () => {
      if (!data().poll.ended)
        return confirmAction(
          'Dismiss poll?',
          'Remote polls may remain active. Stop tracking results locally?',
          'clearPoll',
        )
      await actions.clearPoll()
    },
    clearPoll: async () => {
      if (preview) {
        sample.poll = null
        persist()
        draw()
      } else await api('dismiss')
      close()
    },
  }
  await actions[op]?.()
}

async function submit(f) {
  const v = new FormData(f),
    o = Object.fromEntries(v),
    ids = picked(f)
  const check = (k) => !!o[k]
  let values = {}
  switch (f.id) {
    case 'profileForm':
      values = { name: o.name.trim(), avatar: Number(o.avatar) }
      break
    case 'speechForm':
      values = speechValues(f)
      break
    case 'settingsForm':
      values = {
        theme: o.theme,
        font: o.font,
        size: +o.size,
        weight: +o.weight,
        ...speechValues(f),
        currency: o.currency === 'Original' ? '' : o.currency,
        ...Object.fromEntries(['compact', 'avatars', 'badges', 'time'].map((k) => [k, check(k)])),
      }
      break
    case 'filterForm':
      values = {
        byPlatform: [...f.querySelectorAll('[name=specific]:not(:checked)')].map((x) => x.value),
        hidden: Object.keys(events).filter((e) => !v.getAll('event').includes(e)),
        hidePlatforms: Object.keys(logos).filter((p) => !v.getAll('plat').includes(p)),
      }
      break
    case 'overlayForm':
      values = {
        overlayWeight: +o.overlayWeight,
        layout: o.layout,
        emoteSize: +o.emoteSize,
        overlayFont: o.overlayFont,
        shadow: check('shadow'),
        outline: check('outline'),
        overlayActivity: check('overlayActivity'),
        overlayMod: check('overlayMod'),
        overlayBadges: check('overlayBadges'),
        overlaySize: +o.overlaySize,
        lines: +o.lines,
        opacity: +o.opacity,
        fade: +o.fade,
        platforms: check('platforms'),
        overlayAv: check('overlayAv'),
        overlayHidden: live.channels.filter((c) => !ids.includes(c.id)).map((c) => c.id),
      }
      break
    case 'addForm': {
      const id = await api('add', o)
      live = await fetch('/state').then((r) => r.json())
      if (preview) mode(false)
      await select(id)
      if (['TikTok', 'X'].includes(o.platform)) manage(id)
      return
    }
    case 'youtubeForm':
      if (!o.url.trim()) throw Error('Paste a YouTube stream URL')
      return changeYouTube(f.dataset.id, o.url.trim())
    case 'oauthForm': {
      const url = await api('oauth', { ...o, id: f.dataset.id })
      dialog(
        'Account authorization',
        '<div class="stack"><p>Continue to the provider to approve access. Return here after sign-in.</p><a class="btn primary" href="' +
          esc(url) +
          '" target="_blank" rel="noreferrer">Continue to sign-in</a>' +
          btn('Check', 'account', 'Check connection') +
          '</div>',
        'signin',
      )
      return
    }
    case 'authForm':
      await api('auth', { ...o, id: f.dataset.id })
      close()
      defaultTargets()
      composer()
      toast('Account connected')
      return
    case 'streamForm': {
      if (!ids.length) throw Error('Select channels to update')
      if (preview) {
        for (const id of ids)
          Object.assign(channel(id), { title: o.title, category: o.category || channel(id).category })
        persist()
        close()
        toast('Demo updated')
        return
      }
      const rows = await api('stream', { ids, title: o.title, category: o.category })
      if (!rows.some((r) => r.error)) close()
      toast(resultsText(rows))
      return
    }
    case 'pollForm': {
      const choices = v
        .getAll('choice')
        .map((x) => x.trim())
        .filter(Boolean)
      if (!ids.length || choices.length < 2 || new Set(choices).size !== choices.length)
        throw Error('Select a destination and enter distinct choices')
      if (preview) {
        sample.poll = {
          title: o.title,
          options: choices,
          until: Date.now() + o.duration * 1000,
          votes: { demo: choices.map(() => 0) },
        }
        persist()
        draw()
        pollBox()
      } else {
        const r = await api('poll', { ids, options: choices, title: o.title, duration: +o.duration })
        if (r.some((x) => x.value)) pollBox()
        toast(resultsText(r))
      }
      return
    }
  }
  if (speechOn && isNatural(values.speechVoice)) enableAudio()
  await api('prefs', { values })
  Object.assign(prefs, values)
  close()
  draw()
  toast('Saved')
}
document.addEventListener(
  'error',
  (e) => {
    if (
      e.target instanceof HTMLImageElement &&
      e.target.closest('.avatar') &&
      !e.target.src.startsWith(location.origin)
    )
      e.target.src = '/avatars/0.svg'
  },
  true,
)
document.addEventListener('submit', async (e) => {
  e.preventDefault()
  const b = e.target.querySelector('button:not([type=button])')
  if (b) b.disabled = true
  try {
    await submit(e.target)
  } catch (err) {
    fail(err)
  } finally {
    if (b) b.disabled = false
  }
})
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-a]')
  if (!menu.contains(e.target) || a) menu.hidden = true
  if (e.target === $('#shade') || (a && a.closest('#left'))) hide()
  if (e.target === modal && e.clientX < modal.getBoundingClientRect().left) close()
  const em = e.target.closest('[data-em]')
  if (em) {
    const f = $('#draft')
    f.setRangeText(em.dataset.em + ' ', f.selectionStart, f.selectionEnd, 'end')
    menu.hidden = true
    f.focus()
  }
  if (a && !overlay) click(a).catch(fail)
})
document.addEventListener('change', (e) => {
  if (e.target.name === 'autoReconnectChats') {
    const input = e.target
    input.disabled = true
    api('prefs', { values: { autoReconnectChats: input.checked } })
      .catch((error) => {
        input.checked = !input.checked
        fail(error)
      })
      .finally(() => { input.disabled = false })
  }
  if (e.target.id === 'senderBrowser') {
    localStorage.senderBrowser = e.target.value
    if ($('#resumeFirefox')) $('#resumeFirefox').innerHTML = reconnectButton()
    for (const panel of modal.querySelectorAll('.sender-panel')) {
      const c = liveChannel(panel.dataset.channel)
      if (c) panel.outerHTML = connectionPanel(c, detailPage === 'senders')
    }
  }
  if (e.target.id === 'platform') hint()
  if (menu.contains(e.target) && e.target.name === 'dest') {
    targets = picked(menu)
    manualTargets = true
    composer()
  }
})
document.addEventListener('input', (e) => {
  const f = e.target
  if (f.id === 'speechVolume' || f.id === 'speechSpeed') {
    const label = f.id === 'speechVolume' ? f.value + '%' : f.valueAsNumber.toFixed(1) + '×'
    $('output[for="' + f.id + '"]').value = label
    f.setAttribute('aria-valuetext', label)
    $('#err').textContent = ''
  }
  if (f.id === 'draft') {
    f.style.height = 'auto'
    f.style.height = f.scrollHeight + 'px'
  }
  if (f.id === 'search') runSearch(f.value).catch(fail)
  if (f.id === 'findUser') chatters(f.value)
  if (f.id === 'findHistory') history(f.value).catch(fail)
  if (f.closest('#overlayForm')) previewOverlay()
})
document.addEventListener('dblclick', (e) => {
  const id = e.target.closest('[data-mid]')?.dataset.mid
  if (!lookup(id)?.removed) return
  if (revealed.has(id)) revealed.delete(id)
  else revealed.add(id)
  drawFeed()
})
document.addEventListener('keydown', (e) => {
  if (overlay) return
  if (e.key === 'Escape') {
    hide()
    if (!modal.open && body.classList.contains('focus')) {
      body.classList.remove('focus')
      bar()
    }
  }
  if (e.target.id === 'draft' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    send().catch(fail)
  }
  if ((e.ctrlKey || e.metaKey) && e.key === 'k' && !modal.open) {
    e.preventDefault()
    click($('[data-a="search"]'))
  }
})
feed.addEventListener(
  'wheel',
  (e) => {
    if (e.deltaY < 0 && !paused && feed.scrollHeight > feed.clientHeight) pause(true)
  },
  { passive: true },
)
feed.addEventListener(
  'touchmove',
  () => {
    if (!paused) pause(true)
  },
  { passive: true },
)
if (!overlay && !activityOnly) {
  // Keep earlier messages out of view when the composer or chat dock resizes.
  new ResizeObserver(() => {
    if (!paused && feed.querySelector('.current-chat')) bottom()
  }).observe(feed)
  feed.addEventListener('scroll', () => {
    if (!paused && feed.querySelector('.earlier-chat') &&
        feed.scrollTop + feed.clientHeight < feed.scrollHeight - 2) pause(true)
  }, { passive: true })
}
window.addEventListener('storage', (e) => {
  if (preview && e.key === 'demoState') {
    const next = JSON.parse(e.newValue)
    resetScrollback(cleared(), next?.chatCleared)
    Object.assign(sample, next)
    draw()
  }
})
window.addEventListener('resize', () => {
  menu.hidden = true
  if (!paused) bottom()
})
const source = new EventSource('/events')
source.onerror = () => {
  closed = true
  if (!overlay) {
    $('#toast').textContent = 'Server disconnected. Reconnecting…'
  } else $('#app').replaceChildren()
}
source.onopen = async () => {
  if (closed) {
    live = await fetch('/state').then((r) => r.json())
    prefs = live.prefs
    if (live.voiceInstall) updateVoicePack({ ...live.voiceInstall, voices: live.naturalVoices })
    closed = false
    companionCounts.clear()
    followCompanion()
    defaultTargets()
    draw()
    if (!overlay) toast('Connected')
  }
  importSavedChats()
}
source.onmessage = (e) => {
  const { type, payload: p } = JSON.parse(e.data)
  if (type === 'voiceInstall') return updateVoicePack(p)
  if (type === 'shutdown') {
    source.close()
    $('#app').innerHTML = ''
    if (!overlay)
      dialog('Server stopped', '<p>Open Start StreamSuite.cmd to resume, then reload this tab.</p>')
    return
  }
  if (type === 'prefs') {
    const regular = ({ spotlight, spotStyle, ...rest }) => JSON.stringify(rest)
    const spotOnly = regular(prefs) === regular(p)
    if (!overlay && !spotOnly && (p.speechVolume === 0 || p.speechVoice !== prefs.speechVoice)) stopSpeech()
    if (!preview && !overlay && !activityOnly) resetScrollback(prefs.chatCleared, p.chatCleared)
    prefs = live.prefs = p
    const auto = modal.querySelector('[name=autoReconnectChats]')
    if (auto) auto.checked = p.autoReconnectChats !== false
    if (spotOnly) {
      if (!overlay && !activityOnly && !preview) spot.sync()
      return
    }
    if (overlay) $('#app').replaceChildren()
    draw()
    return
  }
  if (type === 'channels') {
    const authorized = p.filter((c) => c.account && !live.channels.find((d) => d.id === c.id)?.account)
    const ready = p.filter((c) => c.sender === 'Ready' && live.channels.find((d) => d.id === c.id)?.sender !== 'Ready')
    live.channels = p
    if (modal.open && $('#resumeFirefox')) $('#resumeFirefox').innerHTML = reconnectButton()
    if (modal.open) for (const el of modal.querySelectorAll('.sender-panel')) {
      const c = p.find((d) => d.id === el.dataset.channel)
      if (!c) el.remove()
      else if (el.dataset.status !== (c.sender || '') || el.dataset.account !== (c.account || '') ||
               el.dataset.error !== (c.senderError || ''))
        el.outerHTML = connectionPanel(c, detailPage === 'senders')
    }
    const ytForm = modal.open && $('#youtubeForm')
    if (ytForm) {
      const yt = p.find(c => c.id === ytForm.dataset.id)
      if (yt) $('#youtubeStatus').innerHTML = youtubeStatus(yt)
    }
    const panel = modal.open && $('#readerPanel')
    if (panel) {
      const reader = p.find((c) => c.id === panel.dataset.id)
      if (reader) {
        if (panel.dataset.state !== reader.status || panel.dataset.note !== (reader.note || '') ||
            panel.dataset.bridge !== String(!!reader.bridge)) panel.outerHTML = readerPanel(reader)
      }
    }
    if (authorized.length && detailPage === 'signin') {
      close()
      toast('Connected ' + authorized[0].platform)
    }
    if (authorized.length && $('#draft') && !$('#draft').value) defaultTargets()
    if (preview || overlay) return
    if (!current() && !['all', 'mentions', 'saved'].includes(view)) view = 'all'
    targets = targets.filter((id) => destinations().some((c) => c.id === id))
    if (!manualTargets && !reply && ready.length && !$('#draft')?.value &&
        (!targets.length || ready.some(c => c.startupBrowser === c.senderBrowser))) defaultTargets()
    left()
    bar()
    if (!search) extras()
    if ($('.targets')) $('.targets').innerHTML = destinationLabel()
    return
  }
  if (type === 'poll') {
    live.poll = p
    if (!preview && !overlay) {
      if (detailPage === 'poll' && p) pollBox()
      extras()
      left()
    }
    return
  }
  if (type === 'removed') {
    live.messages = live.messages.filter((x) => x.c !== p)
    live.activity = live.activity.filter((x) => x.c !== p)
    if (!preview) draw()
    return
  }
  if (type === 'change') {
    if (overlay) $('#app').replaceChildren()
    for (const a of [live.messages, live.activity, ...(!preview ? [results || [], found] : [])])
      for (const m of a) if (m.id === p.id) Object.assign(m, p)
    if (!preview) {
      drawFeed()
      if (!overlay && !activityOnly && p.removed && prefs.spotlight?.id === p.id) spot.sync()
      activity()
    }
    return
  }
  if (type === 'message') {
    const old = earlier(p, prefs.chatCleared)
    if (p.text) {
      live.messages.push(p)
      if (live.messages.length > 800) live.messages.shift()
    }
    if (p.event) {
      live.activity.push(p)
      if (live.activity.length > 150) live.activity.shift()
    }
    if (preview) return
    if (!overlay) {
      if (!old) speak(p)
      if (p.event) activity()
      if (isMention(p)) {
        left()
        if (view === 'mentions' && results && !filterText) results.push(p)
      }
      if (paused && p.text && !old) {
        backlog++
        jump()
      }
    }
    append()
  }
}
defaultTargets()
const returning = resumeChat()
await followCompanion(true)
draw()
if (returning) {
  const field = $('#draft')
  field.value = returning.text
  field.dispatchEvent(new Event('input', { bubbles: true }))
  if (paused) feed.scrollTop = returning.scroll
  if (['saved', 'mentions'].includes(view)) runSearch('').catch(fail)
}
window.addEventListener('pageshow', (e) => {
  if (e.persisted && !overlay && !activityOnly) sessionStorage.removeItem('streamsuite.chatReturn')
})
window.addEventListener('load', () => {
  if (!paused && !overlay) bottom()
})
document.fonts.ready.then(() => {
  if (!paused && !overlay) bottom()
})
setInterval(() => {
  if (overlay) {
    if (prefs.fade) drawOverlay()
  } else times()
}, 1000)
