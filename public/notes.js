import { esc, icon, logo, btn, ib } from './ui.js'

const normalize = (value) =>
  String(value ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/^@/, '')
    .replace(/\s+/gu, ' ')
    .toLowerCase()
export function noteUser(m, c) {
  const name = String(m.name).trim()
  const uid = String(m.uid ?? '').trim()
  const key = JSON.stringify([
    c.platform,
    normalize(c.name),
    uid ? 'id' : 'name',
    uid || normalize(name),
  ])
  return { name, key, platform: c.platform, channel: c.name }
}
export function possibleMatches(user, entries) {
  const name = normalize(user.name)
  return entries.filter(
    (other) =>
      name &&
      other.key !== user.key &&
      normalize(other.name) === name &&
      (other.platform !== user.platform || normalize(other.channel) !== normalize(user.channel)),
  )
}
export function noteStore(storage, demo) {
  const prefix = 'streamsuite.notes.' + (demo ? 'demo' : 'live') + '.'
  function get(key) {
    const value = storage.getItem(prefix + key)
    if (!value) return null
    try {
      const record = JSON.parse(value)
      return record?.key === key && typeof record.text === 'string' ? record : null
    } catch {
      return null
    }
  }
  function list() {
    const rows = []
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)
      if (!key?.startsWith(prefix)) continue
      const item = get(key.slice(prefix.length))
      if (item) rows.push(item)
    }
    return rows.sort((a, b) => b.time - a.time)
  }
  return {
    get,
    list,
    save(user, text) {
      if (!text.trim() || text.length > 3000) throw Error('Enter a note up to 3,000 characters.')
      storage.setItem(
        prefix + user.key,
        JSON.stringify({ ...user, text: text.trim(), time: Date.now() }),
      )
    },
    delete(key) {
      storage.removeItem(prefix + key)
    },
  }
}

export function notesTools({ preview, dialog, refresh }) {
  const store = () => noteStore(localStorage, preview())
  const context = (u) => esc(u.platform) + ' · ' + esc(u.channel)
  function editor(host, user, focus = false) {
    const data = store()
    const own = data.get(user.key)
    const possible = possibleMatches(user, data.list())
    host.innerHTML = `<div class="note-box">
   <div class="row"><strong class="grow">${icon('Pencil')} Private note</strong><small class="muted">This browser only</small></div>
   <textarea rows="3" maxlength="3000" placeholder="Add a note about this user…" aria-label="Private note"></textarea>
   <div class="row"><small class="grow muted" role="status">${own ? 'Saved ' + esc(new Date(own.time).toLocaleDateString()) : 'Hidden from chat and OBS'}</small>
    ${own ? ib('Trash2', 'deletenote', 'Delete note', 'danger') : ''}
    ${btn('Check', 'savenote', 'Save note', 'primary')}</div></div>
   ${
     possible.length
       ? `<section class="note-matches"><strong>${possible.length === 1 ? 'Possible match' : 'Possible matches'}</strong>
   <small>Same name on another channel. These accounts may belong to different people.</small>
   ${possible
     .map(
       (other) => `<div class="note-match">
    <div class="row">${logo(esc(other.platform))}<span>Could be <b>${esc(other.name)}</b> on <b>${esc(other.platform)}</b></span></div>
    <small>Note from ${esc(other.channel)} · ${esc(new Date(other.time).toLocaleDateString())}</small>
    <p dir="auto">${esc(other.text)}</p></div>`,
     )
     .join('')}</section>`
       : ''
   }`
    const area = host.querySelector('textarea'),
      save = host.querySelector('[data-a=savenote]'),
      remove = host.querySelector('[data-a=deletenote]'),
      status = host.querySelector('[role=status]')
    area.value = own?.text || ''
    save.disabled = true
    if (focus) area.focus()
    area.oninput = () => {
      save.disabled = !area.value.trim() || area.value.trim() === own?.text
      status.textContent = save.disabled ? 'Private · This browser only' : 'Unsaved changes'
    }
    save.onclick = () => {
      try {
        if (data.get(user.key)?.time !== own?.time)
          throw Error('Note changed elsewhere. Reopen this profile.')
        data.save(user, area.value)
        editor(host, user)
        host.querySelector('[role=status]').textContent = 'Note saved'
        refresh()
      } catch (e) {
        status.textContent = e.message
      }
    }
    if (remove)
      remove.onclick = () => {
        if (data.get(user.key)?.time !== own.time) {
          status.textContent = 'Reopen this profile to see the latest note.'
          return
        }
        if (!confirm('Delete this private note for ' + user.name + ' on ' + user.platform + '?')) return
        data.delete(user.key)
        editor(host, user)
        host.querySelector('[role=status]').textContent = 'Note deleted'
        refresh()
      }
  }
  function list() {
    dialog(
      'User notes',
      `<div class="stack"><input id="noteSearch" type="search" autofocus placeholder="Search names, channels or notes" aria-label="Search notes">
  <small class="muted">${preview() ? 'Demo notes · ' : ''}Private to this browser. Click a name in chat to add a note.</small><div id="notesList"></div></div>`,
      'notes',
    )
    const field = document.querySelector('#noteSearch'),
      output = document.querySelector('#notesList')
    field.oninput = () => {
      const q = normalize(field.value)
      const users = store()
        .list()
        .filter((u) => normalize([u.name, u.platform, u.channel, u.text].join(' ')).includes(q))
      output.innerHTML =
        users
          .map(
            (u) =>
              `<button class="note-user">${logo(esc(u.platform))}<span class="grow cut"><strong>${esc(u.name)}</strong> · ${context(u)}<small class="cut">${esc(u.text)}</small></span>${icon('ChevronRight')}</button>`,
          )
          .join('') || '<p>No notes found.</p>'
      output.querySelectorAll('button').forEach(
        (b, i) =>
          (b.onclick = () => {
            const user = users[i]
            dialog(
              user.name,
              `<div class="stack"><div class="row">${logo(esc(user.platform))}${context(user)}</div><div id="noteHost"></div>${btn('UsersRound', 'notes', 'All user notes')}</div>`,
              'note',
            )
            editor(document.querySelector('#noteHost'), user)
          }),
      )
    }
    field.oninput()
  }
  return {
    list,
    profile: (m, c, focus) => editor(document.querySelector('#noteHost'), noteUser(m, c), focus),
    has: (m, c) => !!c && !!store().get(noteUser(m, c).key),
  }
}
