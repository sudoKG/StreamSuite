import { defaults } from './appearance.mjs'
import { logo } from './ui.js'
const symbols = {
  eye: '<path d="M2 16Q7 6.5 16 6.5T30 16Q25 25.5 16 25.5T2 16Z" stroke-linejoin="round"/><circle cx="16" cy="16" r="4.6" fill="currentColor" stroke="none"/>',
  people:
    '<circle cx="12" cy="10" r="5"/><path d="M2 27v-2a10 7 0 0 1 20 0v2M22 5a5 5 0 0 1 0 10m2 4q6 1 6 8" stroke-linecap="round"/>',
  signal:
    '<circle cx="16" cy="16" r="8" fill="currentColor" stroke="none"/><circle cx="16" cy="16" r="13" opacity=".35" stroke-width="2"/>',
  heart:
    '<path fill="currentColor" stroke="none" d="M16 29C13 26 1 19 1 11 1 2 12 1 16 8 20 1 31 2 31 11 31 19 19 26 16 29Z"/>',
  none: '',
}
const formats = {
  grouped: new Intl.NumberFormat('en-US'),
  plain: new Intl.NumberFormat('en-US', { useGrouping: false }),
  short: new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }),
}
const fonts = {
  classic: 'Arial',
  modern: '"Segoe UI"',
  impact: 'Impact',
  mono: 'Consolas',
  serif: 'Georgia',
}
export function render(display, total, options, parts = []) {
  const style = { ...defaults, ...options }
  if (!display.firstElementChild)
    display.innerHTML =
      '<div class="badge"><div class="overall"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.9" aria-hidden="true"></svg><strong></strong><span></span></div><div class="split"></div></div>'
  const badge = display.firstElementChild
  if (badge.dataset.icon !== style.icon) badge.querySelector('svg').innerHTML = symbols[style.icon]
  const backdrop = style.backdrop && style.opacity > 0
  Object.assign(badge.dataset, {
    format: style.format,
    icon: style.icon,
    shadow: style.shadow,
    font: style.font,
  })
  badge.classList.toggle('transparent', !backdrop)
  badge.style.setProperty('--accent', style.color)
  badge.style.setProperty('--face', fonts[style.font])
  badge.style.setProperty('--caption', style.caption)
  badge.style.color = style.text
  badge.style.borderRadius = style.radius + 'px'
  badge.style.backgroundColor = backdrop
    ? style.fill +
      Math.round(style.opacity * 2.55)
        .toString(16)
        .padStart(2, '0')
    : 'transparent'
  badge.style.border = style.border + 'px solid ' + style.stroke
  badge.querySelector('strong').textContent = total == null ? '—' : formats[style.digits].format(total)
  const split = badge.querySelector('.split')
  const shown = parts.filter((p) => !style.hideZero || p.count !== 0)
  badge.dataset.layout = shown.length ? style.layout : 'total'
  badge.dataset.direction = style.direction
  const content = shown
    .map(
      (p) =>
        '<div class="part">' +
        logo(p.platform) +
        '<b>' +
        (p.count === null ? '—' : formats[style.digits].format(p.count)) +
        '</b></div>',
    )
    .join('')
  if (split.dataset.previous !== content) {
    split.innerHTML = content
    split.dataset.previous = content
  }
  display.style.visibility = style.hideZero && total === 0 ? 'hidden' : 'visible'
  badge.querySelector('span').textContent = style.label.trim() || (total === 1 ? 'VIEWER' : 'VIEWERS')
  const scale = Math.min(
    style.size / 100,
    (display.clientWidth - 12) / badge.offsetWidth,
    (display.clientHeight - 14) / badge.offsetHeight,
  )
  badge.style.transform = 'scale(' + Math.max(0, scale) + ')'
}
if (document.body.classList.contains('overlay')) {
  const panel = document.querySelector('.display')
  let style = defaults,
    current = { total: null, parts: [] }
  const paint = () => render(panel, current.total, style, current.parts)
  window.addEventListener('resize', paint)
  async function tick() {
    try {
      const result = await fetch('/api/overlay', { signal: AbortSignal.timeout(4000) })
      if (!result.ok) throw Error()
      const data = await result.json()
      style = data.style
      current = data
      paint()
    } catch {
      current = { total: null, parts: [] }
      paint()
    }
    setTimeout(tick, 2000)
  }
  tick()
}
