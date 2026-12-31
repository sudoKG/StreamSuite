export const $ = (s) => document.querySelector(s)
export const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x],
  )
export const icon = (n) => `<svg class="icon" aria-hidden="true"><use href="/icons.svg#${n}"/></svg>`
export const ib = (n, a, label, cl = '') =>
  `<button type="button" class="ib ${cl}" data-a="${a}" title="${esc(label)}" aria-label="${esc(label)}">${icon(n)}</button>`
export const btn = (n, a, text, cl = '') =>
  `<button type="button" class="btn ${cl}" data-a="${a}" aria-label="${esc(text)}" title="${esc(text)}">${n ? icon(n) : ''}<span>${esc(text)}</span></button>`
export const logos = {
  Twitch:
    '<path fill="#a875ff" d="M4 1h19v14l-6 6h-5l-4 3v-3H2V6z"/><path fill="#17131e" d="M6 3h15v11l-4 4h-5l-3 3v-3H6z"/><path stroke="#bc92ff" stroke-width="2.4" d="M12 7v6m5-6v6"/>',
  YouTube:
    '<rect fill="#ff343d" x=".3" y="3.7" width="23.4" height="16.6" rx="5"/><path fill="white" d="M10 8v8l7-4z"/>',
  Kick: '<path fill="#55ea21" d="M2 2h7v7h3V6h3V2h7v7h-3v3h-3v1h3v3h3v6h-7v-3h-3v-3H9v6H2z"/>',
  TikTok:
    '<defs><path id="t" d="M13 2h4q0 5 5 5v4q-3 0-5-2v7a7 7 0 1 1-8-7v4a3 3 0 1 0 4 3z"/></defs><use href="#t" fill="#00f2ea" x="-1.5" y="-1"/><use href="#t" fill="#ff0050" x="1.4" y="1"/><use href="#t" fill="currentColor"/>',
  X: '<path fill="currentColor" d="M1 2h7l5 7 6-7h3l-8 9 9 11h-7l-6-8-7 8H0l9-10zm4 2 12 16h2L7 4z"/>',
  Rumble:
    '<path fill="#81de40" fill-rule="evenodd" d="M4 1Q1 11 4 23Q15 21 23 12Q16 3 4 1M9 8l7 4-7 4z"/>',
}
export const logo = (p) =>
  `<svg viewBox="0 0 24 24" class="brand" aria-label="${p}" role="img"><title>${p}</title>${logos[p] || ''}</svg>`
export const num = (n) => Number(n).toLocaleString('en-US')
export const clock = (n) =>
  [Math.floor(n / 3600), Math.floor((n / 60) % 60), Math.floor(n % 60)]
    .map((i) => String(i).padStart(2, '0'))
    .join(':')
export const age = (t) => {
  const s = Math.max(0, Math.floor((Date.now() - t) / 1000))
  return s < 60
    ? s + 's'
    : s < 3600
      ? Math.floor(s / 60) + 'm'
      : s < 86400
        ? Math.floor(s / 3600) + 'h'
        : Math.floor(s / 86400) + 'd'
}
export const tick = (n, l, v) =>
  `<label class="tick"><input type="checkbox" name="${n}" ${v ? 'checked' : ''}>${l}</label>`
export const options = (opts, value) =>
  opts.map((o) => `<option ${o == value ? 'selected' : ''}>${esc(o)}</option>`).join('')
export const empty = (i, t, p = '', b = '') =>
  `<div class="empty">${icon(i)}<h2>${esc(t)}</h2><p>${esc(p)}</p>${b}</div>`
export const row = (i, a, t, cl = '') =>
  `<button class="${cl}" data-a="${a}">${icon(i)}${esc(t)}</button>`
export const events = {
  Subscription: ['Star', '#b18afe'],
  'Super Chat': ['CircleDollarSign', '#55dea1'],
  Follow: ['Heart', '#ff83b2'],
  Gift: ['Gift', '#f0b267'],
  Raid: ['Rocket', '#77acff'],
  Cheer: ['Gem', '#d692ff'],
  Reward: ['Zap', '#59d5e2'],
  Tip: ['Coins', '#fbd963'],
}
export const colors = [
  '#c199ff',
  '#67caff',
  '#6be7b3',
  '#ffad79',
  '#f294c3',
  '#edca67',
  '#93b1ff',
  '#62dada',
  '#ff908a',
  '#c2e588',
  '#ee92ed',
  '#84cdff',
  '#b497fa',
  '#ffbd79',
]
export const hash = (s) => [...s].reduce((h, l) => (h * 31 + l.charCodeAt(0)) % 14000, 0)
export const imageUrl = (s) => (/^https:\/\//i.test(s) ? esc(s) : '')
export async function api(op, values = {}) {
  const r = await fetch('/api', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, ...values }),
  })
  const data = await r.json()
  if (!r.ok) throw Error(data.error)
  return data
}
