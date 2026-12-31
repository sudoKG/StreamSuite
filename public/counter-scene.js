// A small, deterministic pixel landscape, only drawn in the setup page.
const c = document.querySelector('canvas').getContext('2d')
let state = 724
function rand() {
  state = (state * 16807) % 2147483647
  return state / 2147483647
}
function rect(x, y, w, h, color) {
  c.fillStyle = color
  c.fillRect(Math.floor(x), Math.floor(y), Math.ceil(w), Math.ceil(h))
}
function blend(a, b, t) {
  return 'rgb(' + a.map((n, i) => Math.round(n + (b[i] - n) * t)).join(',') + ')'
}
const sky = [
  [0, [66, 57, 132]],
  [35, [140, 94, 176]],
  [72, [228, 123, 153]],
  [99, [255, 160, 124]],
  [126, [255, 210, 147]],
  [151, [255, 166, 127]],
]
for (let i = 1; i < sky.length; i++) {
  const [top, a] = sky[i - 1],
    [bottom, b] = sky[i]
  for (let y = top; y < bottom; y += 2) rect(0, y, 400, 2, blend(a, b, (y - top) / (bottom - top)))
}
for (let n = 0; n < 110; n++) {
  const x = rand() * 400,
    y = rand() * 62
  rect(x, y, 1, 1, '#ffe9df88')
  if (n % 17 === 0) {
    rect(x - 1, y, 3, 1, '#fff1dd9a')
    rect(x, y - 1, 1, 3, '#fff1ddcc')
  }
}
function cloud(x, y, size, shade, light) {
  for (let n = 0; n < 24; n++) {
    const dx = (rand() - 0.5) * size,
      h = rand() * size * 0.16 * (1 - (Math.abs(dx) / size) * 2)
    rect(x + dx, y - h, size * 0.19, h + 1, shade)
  }
  rect(x - size * 0.45, y + 1, size, 1, light)
  for (let n = 0; n < 8; n++)
    rect(x + (rand() - 0.5) * size * 1.6, y + rand() * 5, rand() * size * 0.37, 1, light)
}
cloud(12, 53, 123, '#ae69a4', '#fe9f9c')
cloud(143, 42, 55, '#ad70af', '#ed98b5')
cloud(385, 35, 124, '#935ca2', '#eb94ae')
cloud(240, 62, 96, '#d77ba5', '#ffabb0')
cloud(89, 81, 115, '#e68299', '#ffbb99')
const glow = c.createRadialGradient(306, 87, 9, 306, 87, 75)
glow.addColorStop(0, '#ffea99be')
glow.addColorStop(1, '#ff9c6000')
rect(0, 0, 400, 150, glow)
for (let y = -24; y <= 24; y++) {
  const w = Math.round(Math.sqrt(24 * 24 - y * y))
  if (y !== 9 && y !== 15 && y !== 20)
    rect(306 - w, 87 + y, w * 2 + 1, 1, blend([255, 252, 199], [255, 184, 117], (y + 24) / 48))
}
cloud(376, 79, 94, '#ed8997', '#ffbb99')
for (let n = 0; n < 24; n++) rect(rand() * 400, 93 + rand() * 23, rand() * 54, 1, '#ffd59199')
function tree(x, y, h, color) {
  x = Math.round(x)
  y = Math.round(y)
  h = Math.ceil(h)
  rect(x - h * 0.017, y - h, h * 0.036, h, color)
  for (let k = 2; k < h * 0.91; k++) {
    const radius = Math.floor(k * 0.2 * (0.65 + rand() * 0.5) + 1)
    const w = k % Math.ceil(h / 6) < 2 ? radius * 0.68 : radius
    rect(x - Math.round(w), y - h + k, Math.round(w) * 2 + 1, 1, color)
    if (h > 23 && rand() > 0.55) rect(x - radius, y - h + k + 1, 2 * radius + 1, 1, color)
  }
}
function ridge(points, color, roughness, trees, base = 155) {
  let noise = 0
  const heights = []
  for (let x = 0; x < 400; x++) {
    const i = points.findIndex((p) => p[0] > x)
    const [ax, ay] = points[i - 1],
      [bx, by] = points[i]
    noise = 0.9 * noise + (rand() - 0.5) * roughness
    const y = Math.round(ay + ((by - ay) * (x - ax)) / (bx - ax) + noise)
    heights[x] = y
    if (y < base) rect(x, y, 1, base - y, color)
    if (trees && rand() > 0.45 && y < base) tree(x, y, trees * (0.22 + rand()), color)
  }
  return heights
}
ridge(
  [
    [0, 82],
    [53, 101],
    [108, 89],
    [196, 128],
    [264, 116],
    [301, 126],
    [352, 95],
    [400, 111],
  ],
  '#c16a8c',
  2,
  0,
)
ridge(
  [
    [0, 86],
    [40, 100],
    [59, 92],
    [121, 129],
    [144, 118],
    [211, 143],
    [278, 123],
    [306, 131],
    [374, 96],
    [400, 80],
  ],
  '#95568b',
  2.7,
  0,
)
ridge(
  [
    [0, 108],
    [31, 122],
    [66, 113],
    [142, 140],
    [227, 150],
    [303, 138],
    [362, 112],
    [400, 113],
  ],
  '#674680',
  1.6,
  4,
)
for (let y = 151; y < 225; y++) {
  rect(0, y, 400, 1, blend([238, 140, 146], [94, 66, 137], (y - 151) / 60))
  for (let n = 0; n < 10; n++)
    rect(rand() * 400, y, rand() * 33 + 1, 1, rand() > 0.5 ? '#ffab9944' : '#392b7044')
  for (let n = 0; n < 3; n++) rect(295 + (rand() - 0.5) * (y - 96), y, rand() * 22, 1, '#ffcf8888')
}
ridge(
  [
    [0, 102],
    [33, 115],
    [96, 148],
    [144, 151],
    [178, 159],
    [251, 167],
    [323, 145],
    [400, 124],
  ],
  '#473572',
  1.5,
  8,
  165,
)
ridge(
  [
    [0, 115],
    [46, 137],
    [134, 170],
    [188, 175],
    [240, 201],
    [297, 187],
    [351, 153],
    [400, 147],
  ],
  '#302958',
  1.1,
  13,
  178,
)
// A lit lookout on the distant shore.
const ink = '#282149'
for (let i = 0; i < 2; i++) {
  for (let k = 0; k < 25; k++) rect(65 + i * 10 + ((i === 0 ? -1 : 1) * k) / 8, 111 + k, 2, 1, ink)
  for (let k = 0; k < 14; k++) rect(64 + k, 115 + (i === 0 ? k : 13 - k), 1, 2, ink)
}
rect(59, 109, 24, 3, ink)
rect(62, 101, 18, 8, ink)
rect(64, 103, 14, 4, '#ffb577')
for (let x = 65; x < 79; x += 4) rect(x, 103, 1, 4, ink)
for (let k = 0; k < 6; k++) rect(69 - 2 * k, 96 + k, 4 + 4 * k, 1, ink)
rect(75, 85, 1, 15, ink)
rect(75, 85, 2, 2, '#ffb899')
ridge(
  [
    [0, 134],
    [38, 137],
    [82, 144],
    [119, 167],
    [180, 194],
    [215, 208],
    [264, 218],
    [310, 198],
    [360, 170],
    [400, 143],
  ],
  '#201b40',
  2,
  18,
  225,
)
for (const [x, y, h] of [
  [14, 178, 112],
  [33, 168, 72],
  [52, 154, 40],
  [78, 177, 45],
  [98, 192, 53],
  [122, 195, 37],
  [341, 205, 63],
  [365, 192, 85],
  [379, 159, 65],
  [396, 175, 133],
])
  tree(x, y, h, '#181633')
ridge(
  [
    [0, 150],
    [72, 181],
    [125, 205],
    [178, 221],
    [227, 238],
    [268, 229],
    [345, 195],
    [400, 166],
  ],
  '#12122a',
  2,
  20,
  225,
)
for (const [x, y] of [
  [95, 57],
  [103, 54],
  [111, 61],
  [128, 57],
  [117, 50],
]) {
  rect(x, y, 2, 1, ink)
  rect(x + 2, y + 1, 2, 1, ink)
  rect(x + 4, y, 2, 1, ink)
}
