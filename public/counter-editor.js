import { $, esc, icon, logo, num } from './ui.js'
import { defaults, themes, ranges, choices } from './appearance.mjs'
import { render } from './counter.js'
import './counter-scene.js'

let rows = [],
  saved,
  draft,
  excluded = new Set(),
  sample = false,
  noticeTimer,
  loading = false,
  saving = false,
  online = false
const route = new URLSearchParams(location.search)
const chatURL = new URL('http://127.0.0.1:4788/chat')
if (route.has('live') || route.has('sample') || route.has('dock'))
  chatURL.search = (route.has('sample') ? 'sample' : 'live') + (route.has('dock') ? '&dock' : '')
for (const link of document.querySelectorAll('.brandlink,.chat')) link.href = chatURL.href

const draftKey = 'streamsuite.counterDraft'
function storeEditor() {
  if (!draft) return
  const state = { sample, scene: $('.stage').dataset.scene, scroll: window.scrollY }
  if (dirty()) {
    state.style = draft
    state.excluded = [...excluded]
  }
  sessionStorage.setItem(draftKey, JSON.stringify(state))
}
function restoreEditor() {
  const value = sessionStorage.getItem(draftKey)
  if (!value) return
  sessionStorage.removeItem(draftKey)
  const state = JSON.parse(value)
  if (state.style) {
    draft = state.style
    excluded = new Set(state.excluded)
  }
  sample = state.sample
  const scene = [...document.querySelectorAll('button[data-scene]')].find(
    (b) => b.dataset.scene === state.scene,
  )
  if (scene) scene.click()
  requestAnimationFrame(() => window.scrollTo(0, state.scroll))
}
const source = location.origin + '/overlay'
$('#url').value = source
$('#open').href = source
document.querySelectorAll('[data-icon]').forEach((i) => (i.innerHTML = icon(i.dataset.icon)))
function notify(text) {
  clearTimeout(noticeTimer)
  $('#toast').textContent = text
  $('#toast').hidden = false
  noticeTimer = setTimeout(() => ($('#toast').hidden = true), 3000)
}
async function post(name, body = {}) {
  const r = await fetch('/api/' + name, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  })
  if (!r.ok) throw Error((await r.json()).error || 'Request failed')
}
function dirty() {
  return (
    saved &&
    (JSON.stringify(saved.style) !== JSON.stringify(draft) ||
      JSON.stringify([...excluded].sort()) !== JSON.stringify(saved.excluded.slice().sort()))
  )
}
const select = (key, label) =>
  `<label class="field" data-field="${key}"><span>${label}</span><select name="${key}">${Object.entries(
    choices[key],
  )
    .map(([id, v]) => `<option value="${id}">${v}</option>`)
    .join('')}</select></label>`
const segments = (key, label) =>
  `<div class="field" data-field="${key}"><span>${label}</span><div class="seg" role="group" aria-label="${label}">${Object.entries(
    choices[key],
  )
    .map(([id, v]) => `<button data-opt="${key}" value="${id}">${v}</button>`)
    .join('')}</div></div>`
const color = (key, label) =>
  `<div class="field" data-field="${key}"><span>${label}</span><div class="colorbox"><input aria-label="${label} color" type="color" name="${key}"><input aria-label="${label} hex" type="text" maxlength="7" data-hex="${key}" pattern="#[a-fA-F0-9]{6}" required spellcheck="false"></div></div>`
const range = (key, label) =>
  `<label class="line setting" data-field="${key}"><span>${label}</span><input name="${key}" type="range" min="${ranges[key][0]}" max="${ranges[key][1]}"><output></output></label>`
const toggle = (key, label) =>
  `<label class="line setting"><span>${label}</span><input name="${key}" type="checkbox" role="switch"></label>`
const pair = (a, b) => '<div class="pair">' + a + b + '</div>'
const colors = (...fields) => '<div class="colors">' + fields.join('') + '</div>'
const presetIcons = ['Eye', 'Radio', 'UsersRound', 'Heart', 'Eye']
$('#themes').innerHTML = Object.keys(themes)
  .map(
    (n, i) =>
      `<button class="preset" data-preset="${n}"><span class="swatch"><b>${icon(presetIcons[i])}42</b></span>${n}</button>`,
  )
  .join('')
$('#layout').innerHTML =
  segments('layout', 'Show') +
  segments('direction', 'Platform layout') +
  segments('format', 'Total format') +
  toggle('hideZero', 'Hide zero counts')
$('#type').innerHTML =
  '<h3>Text & icon</h3>' +
  pair(
    select('icon', 'Icon'),
    '<label class="field" data-field="label"><span>Label</span><input type="text" name="label" maxlength="24" placeholder="VIEWERS"></label>',
  ) +
  pair(select('font', 'Typeface'), select('digits', 'Numbers')) +
  colors(color('color', 'Icon'), color('text', 'Number'), color('caption', 'Label')) +
  range('size', 'Size')
$('#effect').innerHTML =
  toggle('backdrop', 'Background') +
  colors(color('fill', 'Fill'), color('stroke', 'Border'), select('shadow', 'Effect')) +
  range('opacity', 'Opacity') +
  range('radius', 'Corners') +
  range('border', 'Border')
function controls() {
  for (const f of document.querySelectorAll('.controls [name]')) {
    if (f.type === 'checkbox') f.checked = draft[f.name]
    else f.value = draft[f.name]
  }
  for (const f of document.querySelectorAll('[data-hex]')) f.value = draft[f.dataset.hex]
  update()
}
function update() {
  if (!saved) return
  for (const f of document.querySelectorAll('[data-opt]'))
    f.setAttribute('aria-pressed', draft[f.dataset.opt] === f.value)
  for (const f of document.querySelectorAll('input[type=range]'))
    f.nextElementSibling.textContent = f.value + (['size', 'opacity'].includes(f.name) ? '%' : ' px')
  for (const p of document.querySelectorAll('[data-preset]')) {
    const style = { ...defaults, ...themes[p.dataset.preset] }
    const keys = [
      'font',
      'icon',
      'text',
      'color',
      'fill',
      'shadow',
      'radius',
      'stroke',
      'backdrop',
      'border',
      'caption',
      'opacity',
    ]
    p.setAttribute(
      'aria-pressed',
      keys.every((k) => style[k] === draft[k]),
    )
  }
  const totalMode = draft.layout !== 'platforms'
  const hasLabel = totalMode && draft.format === 'full'
  $('[data-field=direction]').hidden = draft.layout === 'total'
  $('[data-field=format]').hidden = !totalMode
  for (const key of ['icon', 'label', 'caption', 'color', 'opacity', 'fill']) {
    const disabled = ['icon', 'color'].includes(key)
      ? !totalMode || draft.format === 'number'
      : ['caption', 'label'].includes(key)
        ? !hasLabel
        : !draft.backdrop
    const group = $('[data-field=' + key + ']')
    group.style.opacity = disabled ? 0.45 : 1
    for (const child of group.querySelectorAll('input,select')) child.disabled = disabled
  }
  $('#apply').disabled = saving || !online || !dirty() || !!$('.controls input:invalid')
  $('#undo').disabled = !dirty() || saving
  $('#sample').setAttribute('aria-pressed', sample)
  paint()
}
function totalFor(list) {
  return list.reduce((n, v) => (v.count === null ? n : (n ?? 0) + v.count), null)
}
function paint() {
  if (!draft) return
  const active = rows.filter((c) => !excluded.has(c.id))
  const total = totalFor(active)
  const unknown = active.filter((c) => c.count === null).length
  const platforms = [...new Set(active.map((c) => c.platform))]
  const parts = platforms.map((platform) => ({
    platform,
    count: totalFor(active.filter((c) => c.platform === platform)),
  }))
  const demo = (platforms.length ? platforms : ['Twitch', 'YouTube', 'Kick', 'Rumble']).map(
    (platform, i) => ({ platform, count: [825, 318, 94, 47, 32, 12][i] }),
  )
  const sampleCount = totalFor(demo)
  const shown = sample ? sampleCount : total
  $('#total').textContent = total === null ? '' : num(total) + (total === 1 ? ' viewer' : ' viewers')
  $('#summary').textContent = !online
    ? 'Counter disconnected. Reconnecting…'
    : !rows.length
      ? 'Add a channel in StreamSuite to start.'
      : !active.length
        ? 'Select at least one channel.'
        : unknown
          ? unknown + ' of ' + active.length + ' counts unavailable'
          : active.length + ' of ' + rows.length + ' channels included'
  if (!active.length && rows.length) $('#apply').disabled = true
  $('#hidden').hidden = !(shown === 0 && draft.hideZero)
  const stacked = draft.direction === 'column' && draft.layout !== 'total'
  const height = stacked ? 320 : draft.layout === 'both' ? 180 : 120
  $('#dimensions').textContent = '480 × ' + height + ' px'
  $('#preview').style.maxWidth = '480px'
  $('#preview').style.maxHeight = height + 'px'
  $('#preview').style.margin = 'auto'
  render($('#preview'), shown, draft, sample ? demo : parts)
}
function list() {
  const key = rows.map((x) => x.id).join(',')
  if ($('#sources').dataset.ids !== key) {
    $('#sources').dataset.ids = key
    $('#sources').innerHTML = rows
      .map(
        (r) =>
          `<label class="channel">${logo(r.platform)}<strong>${esc(r.platform)}</strong><span class="name dim">${esc(r.name)}</span><span class="state"></span><b></b><input type="checkbox" role="switch" aria-label="Include ${esc(r.platform + ' ' + r.name)}" data-id="${r.id}"></label>`,
      )
      .join('')
  }
  for (const [i, el] of [...document.querySelectorAll('.channel')].entries()) {
    const r = rows[i],
      s = el.querySelector('.state')
    s.textContent = r.checking && r.count === null ? 'Checking…' : r.status
    s.title = s.textContent
    s.className =
      'state ' +
      (r.count === null && !r.checking
        ? 'error'
        : ['Live', 'StreamSuite'].includes(r.status)
          ? 'live'
          : '')
    el.querySelector('b').textContent = r.count === null ? '—' : num(r.count)
    el.querySelector('input').checked = !excluded.has(r.id)
  }
}
async function poll() {
  if (loading || saving) return
  loading = true
  try {
    const res = await fetch('/api/status', { signal: AbortSignal.timeout(4000) })
    if (!res.ok) throw Error()
    const data = await res.json()
    if (saving) return
    online = true
    rows = data.rows
    if (
      !saved ||
      (!dirty() &&
        JSON.stringify(saved) !== JSON.stringify({ style: data.style, excluded: data.excluded }))
    ) {
      const firstLoad = !saved
      saved = { style: data.style, excluded: data.excluded }
      draft = { ...saved.style }
      excluded = new Set(saved.excluded)
      if (firstLoad) restoreEditor()
      controls()
    }
    list()
    update()
  } catch {
    online = false
    rows = rows.map((r) => ({ ...r, count: null, status: 'Unavailable', checking: false }))
    list()
    update()
  } finally {
    loading = false
  }
}
document.addEventListener('input', (e) => {
  const el = e.target
  if (!draft) return
  if (el.dataset.id) {
    if (el.checked) excluded.delete(el.dataset.id)
    else excluded.add(el.dataset.id)
  } else if (el.dataset.hex) {
    if (el.validity.valid) {
      draft[el.dataset.hex] = el.value
      $('[name=' + el.dataset.hex + ']').value = el.value
    }
  } else if (el.name) {
    draft[el.name] =
      el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value
    if (el.type === 'color') $('[data-hex=' + el.name + ']').value = el.value
  }
  update()
})
document.addEventListener('click', (e) => {
  const b = e.target.closest('button')
  if (!draft || !b) return
  if (b.dataset.scene) {
    $('.stage').dataset.scene = b.dataset.scene
    for (const button of document.querySelectorAll('button[data-scene]'))
      button.setAttribute('aria-pressed', button === b)
  }
  if (b.dataset.opt) {
    draft[b.dataset.opt] = b.value
    update()
  }
  if (b.dataset.preset) {
    const { layout, direction, hideZero, label, size, digits } = draft
    draft = {
      ...defaults,
      ...themes[b.dataset.preset],
      layout,
      direction,
      hideZero,
      label,
      size,
      digits,
    }
    controls()
  }
})
$('#sample').onclick = () => {
  sample = !sample
  update()
}
$('#reset').onclick = () => {
  draft = { ...defaults }
  controls()
}
$('#undo').onclick = () => {
  draft = { ...saved.style }
  excluded = new Set(saved.excluded)
  list()
  controls()
}
$('#apply').onclick = async () => {
  const next = { style: { ...draft }, excluded: [...excluded] }
  saving = true
  update()
  try {
    await post('save', next)
    saved = next
    notify('Saved. OBS updates automatically.')
  } catch (e) {
    notify(e.message)
  } finally {
    saving = false
    update()
  }
}
$('#copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(source)
    notify('OBS source URL copied')
  } catch {
    $('#url').select()
    notify('Use Ctrl+C to copy the selected URL.')
  }
}
$('#refresh').onclick = async () => {
  $('#refresh').disabled = true
  try {
    await post('refresh')
    await poll()
    notify('Checking viewer counts…')
  } catch {
    notify('Could not reach the counter.')
  } finally {
    setTimeout(() => ($('#refresh').disabled = false), 5000)
  }
}
let switching = false
document.addEventListener('click', (e) => {
  const link = e.target.closest('a')
  if (!link || link.origin !== chatURL.origin || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
  if (saving) {
    e.preventDefault()
    notify('Finishing your save…')
    return
  }
  storeEditor()
  switching = true
})
window.addEventListener('beforeunload', (e) => {
  if (!switching && dirty()) {
    e.preventDefault()
    e.returnValue = ''
  }
})
window.addEventListener('pageshow', (e) => {
  if (e.persisted) {
    switching = false
    sessionStorage.removeItem(draftKey)
    poll()
  }
})
new ResizeObserver(paint).observe($('#preview'))
poll()
setInterval(poll, 2000)
