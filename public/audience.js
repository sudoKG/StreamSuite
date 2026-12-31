import { esc, icon, logo, num } from './ui.js'

// The dashboard includes every StreamSuite channel regardless of OBS display preferences.
export function summarizeViewers(channels) {
  const platforms = new Map()
  let total = null,
    missing = 0
  for (const { platform, viewers } of channels) {
    if (!platforms.has(platform)) platforms.set(platform, { platform, count: null, missing: 0 })
    const group = platforms.get(platform)
    if (!Number.isSafeInteger(viewers) || viewers < 0) {
      group.missing++
      missing++
      continue
    }
    total = (total ?? 0) + viewers
    group.count = (group.count ?? 0) + viewers
  }
  return { total, missing, parts: [...platforms.values()] }
}

const countText = (count) => (count == null ? '—' : num(count))
function description(count, missing) {
  if (count === null) return 'Viewer count unavailable'
  const suffix = missing
    ? ' · ' + num(missing) + ' channel' + (missing === 1 ? '' : 's') + ' unavailable'
    : ''
  return num(count) + (count === 1 ? ' viewer' : ' viewers') + suffix
}
export function viewerStrip(channels) {
  if (!channels.length) return ''
  const { total, missing, parts } = summarizeViewers(channels)
  const label = description(total, missing)
  return `<div class="viewer-total" title="${label}" aria-label="${label}">
 ${icon('Eye')}<strong>${countText(total)}</strong><span>${total === 1 ? 'viewer' : 'viewers'}</span></div>
 <div class="viewer-platforms">${parts
   .map(({ platform, count, missing }) => {
     const label = esc(platform) + ' · ' + description(count, missing)
     return `<div class="viewer-platform" title="${label}" aria-label="${label}">${logo(esc(platform))}<span>${esc(platform)}</span><strong>${countText(count)}</strong></div>`
   })
   .join('')}</div>`
}
