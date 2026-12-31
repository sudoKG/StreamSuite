export const defaults = {
  layout: 'total',
  direction: 'row',
  hideZero: false,
  format: 'full',
  color: '#ff765e',
  backdrop: true,
  icon: 'eye',
  font: 'classic',
  text: '#ffffff',
  caption: '#ececf2',
  label: '',
  fill: '#0d0e14',
  opacity: 94,
  radius: 21,
  border: 0,
  stroke: '#ff765e',
  size: 100,
  shadow: 'soft',
  digits: 'grouped',
}
export const choices = {
  layout: { total: 'Total', platforms: 'Platforms', both: 'Both' },
  direction: { row: 'Row', column: 'Stack' },
  format: { full: 'Full', compact: 'Compact', number: 'Number only' },
  font: { classic: 'Classic', modern: 'Segoe UI', impact: 'Impact', mono: 'Consolas', serif: 'Georgia' },
  icon: { eye: 'Eye', people: 'Audience', signal: 'Live dot', heart: 'Heart', none: 'None' },
  digits: { grouped: '1,284', plain: '1284', short: '1.3K' },
  shadow: { soft: 'Soft', none: 'None', glow: 'Glow', outline: 'Outline' },
}
export const ranges = { size: [50, 130], radius: [0, 48], opacity: [0, 100], border: [0, 6] }
export const themes = {
  Classic: {},
  Neon: {
    color: '#53f9c5',
    icon: 'signal',
    font: 'mono',
    caption: '#53f9c5',
    fill: '#0b1724',
    radius: 9,
    stroke: '#53f9c5',
    border: 2,
    shadow: 'glow',
  },
  Frost: {
    color: '#2846be',
    text: '#102152',
    caption: '#344779',
    fill: '#edf6ff',
    opacity: 96,
    radius: 45,
    font: 'modern',
    icon: 'people',
  },
  Arcade: {
    color: '#ffcc40',
    text: '#ffcc40',
    caption: '#ffffff',
    fill: '#321451',
    font: 'impact',
    border: 3,
    stroke: '#ef76fd',
    radius: 5,
    icon: 'heart',
  },
  Minimal: {
    format: 'compact',
    backdrop: false,
    font: 'modern',
    color: '#ffffff',
    icon: 'eye',
    shadow: 'outline',
  },
}
export function validateStyle(input) {
  const result = {}
  for (const [key, fallback] of Object.entries(defaults)) {
    if (!Object.hasOwn(input, key)) continue
    const value = input[key]
    let valid
    if (choices[key]) valid = typeof value === 'string' && Object.hasOwn(choices[key], value)
    else if (ranges[key])
      valid = Number.isInteger(value) && value >= ranges[key][0] && value <= ranges[key][1]
    else if (key === 'label')
      valid = typeof value === 'string' && value.length <= 24 && !/[\u0000-\u001f]/.test(value)
    else if (typeof fallback === 'boolean') valid = typeof value === 'boolean'
    else valid = typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
    if (!valid) throw new Error('Invalid ' + key)
    result[key] = value
  }
  for (const key of ['format', 'color', 'backdrop'])
    if (!Object.hasOwn(result, key)) throw new Error('Missing ' + key)
  return result
}
