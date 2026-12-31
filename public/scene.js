// A tiny landscape drawn on a pixel grid.
export function landscape(canvas) {
  const g = canvas.getContext('2d'),
    W = canvas.width,
    H = canvas.height
  let s = 843
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647
  function rect(x, y, w, h, c) {
    g.fillStyle = c
    g.fillRect(Math.floor(x), Math.floor(y), Math.ceil(w), Math.ceil(h))
  }
  function gradient(y, h, colors) {
    const t = g.createLinearGradient(0, y, 0, y + h)
    colors.forEach((c, i) => t.addColorStop(i / (colors.length - 1), c))
    rect(0, y, W, h, t)
  }
  gradient(0, 63, ['#382c7f', '#8752c7', '#ee7cb1', '#ffac7e', '#ffde91'])
  for (let i = 0; i < 88; i++) {
    let x = r() * W,
      y = r() * 34
    rect(x, y, 1, 1, '#ffeddd9c')
    if (i % 16 === 0) {
      rect(x - 1, y, 3, 1, '#fff8dc')
      rect(x, y - 1, 1, 3, '#fff8dc')
    }
  }
  for (let i = 0; i < 12; i++) {
    let x = r() * W,
      y = 10 + r() * 39
    for (let j = 0; j < 10; j++) rect(x + r() * 22, y + r() * 4, 2 + r() * 21, 1, '#ffabba66')
  }
  for (let y = -13; y <= 13; y++) {
    const a = Math.sqrt(180 - y * y)
    if (![4, 8, 11].includes(y)) rect(130 - a, 40 + y, a * 2, 1, y < 3 ? '#ffefbd' : '#ffce8a')
  }
  function ridge(y, amp, c, d) {
    let n = 0
    for (let x = 0; x < W; x++) {
      n = n * 0.91 + (r() - 0.5) * 2.6
      let h =
        n +
        y +
        amp * Math.sin(x * 0.052 + d) +
        amp * 0.45 * Math.cos(x * 0.136 + d) -
        Math.abs(x - 120) * 0.095
      rect(x, h, 1, 84 - h, c)
    }
  }
  ridge(56, 7, '#a25295', 1)
  ridge(62, 6, '#673d89', 2)
  ridge(67, 5, '#432e72', 2.4)
  gradient(67, H - 67, ['#ef8d99', '#9756b1', '#3a3179', '#1c1940'])
  for (let i = 0; i < 210; i++) {
    let y = r() * 38
    rect(130 + (r() - 0.5) * (16 + y * 1.6), y + 67, r() * 11, 1, '#ffd09377')
  }
  function pine(x, y, h, c) {
    rect(x, y - h, 1, h, c)
    for (let i = 0; i < h * 0.84; i++) {
      let w = Math.floor(i * 0.22 * (0.5 + r() * 0.6))
      rect(x - w, y - h + i, 1 + w * 2, 1, c)
    }
  }
  for (let l = 0; l < 3; l++) {
    const c = ['#382561', '#221c4b', '#11132d'][l]
    for (let x = 0; x < W; x++) {
      const y = 82 + 16 * l - Math.abs(x - 125) * 0.24 + Math.cos(x * 0.07) * 3
      if (y < 85 + l * 10) {
        rect(x, y, 1, H - y, c)
        if (r() < 0.26) pine(x, y, 5 + r() * (12 + 10 * l), c)
      }
    }
  }
  pine(14, 101, 87, '#11132d')
  pine(31, 92, 56, '#11132d')
  pine(205, 97, 75, '#11132d')
}
