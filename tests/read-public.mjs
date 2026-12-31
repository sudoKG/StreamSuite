import { connect, parseChannel } from '../providers.mjs'
const channels = [
  ['Twitch', 'gamesdonequick'],
  ['Kick', 'xqc'],
  ['YouTube', '@LofiGirl'],
]
let stop = []
for (const [p, n] of channels) {
  let count = 0
  const c = parseChannel(p, n)
  stop.push(
    connect(c, {
      status: (s, note) => console.log(p, s, note || '', Object.keys(c.emotes || {}).length + ' emotes'),
      counts: () => {},
      remove: () => {},
      add: () => {
        if (!count++) console.log(p, 'message received')
      },
    }),
  )
}
setTimeout(() => {
  for (const s of stop) s()
  process.exit()
}, 16000)
