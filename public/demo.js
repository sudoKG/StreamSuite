export function demo(start) {
  const channels = ['Twitch', 'YouTube', 'Kick', 'TikTok'].map((platform, i) => ({
    id: 'd' + i,
    platform,
    name: ['pixelnova', 'PixelNova', 'pixelnova', 'pixelnova_'][i],
    viewers: [1284, 842, 356, 192][i],
    status: 'Connected',
    account: 'pixelnova',
    title: 'Late night ranked with chat',
    category: 'Just Chatting',
  }))
  const messages = [
    [0, 3, 'snackpack', 'back just in time 😎'],
    [1, 2, 'MochiBee', 'What map are you playing next?'],
    [2, 8, 'NiteOwl', 'chat is moving so fast lol'],
    [0, 7, 'bytepilot', '@pixelnova did you change your mic? sounds great!', 'Mod'],
    [3, 6, 'kitsune', 'hi from japan 🌸'],
    [0, 0, 'LunaByte', 'okay that was actually insane 🔥🔥', 'Sub'],
    [1, 1, 'ZenMode', 'How did you even see him there??'],
    [2, 3, 'koalacodes', 'that flick was CLEAN', 'VIP'],
    [0, 4, 'miso', 'clip it clip it clip it', 'Mod'],
    [3, 6, 'cloudnine', 'first time here, love the vibes 💜'],
    [2, 8, 'sunnydays', 'we need one more game 🙏'],
    [1, 5, 'orbitz', 'The new setup looks so good!'],
    [0, 7, 'Rex_77', 'GGs chat :gg: :gg: :gg:', 'VIP'],
    [0, 2, 'NeonFox', '@pixelnova what sens are you on?', 'Sub'],
    [0, 9, 'toastie', 'ONE MORE ONE MORE', 'Sub'],
    [1, 10, 'mia.wav', 'that was the best round so far 😂'],
    [0, 12, 'pixelpanda', 'Just got here, what did I miss?'],
    [3, 13, 'sora', 'the playlist tonight is so good 🎧'],
  ].map(([n, av, name, text, role], i) => ({
    id: 'm' + i,
    t: start - (18 - i) * 11500,
    c: 'd' + n,
    name,
    text,
    role,
    av,
  }))
  const activity = [
    [0, 'LunaByte', 'Subscription', 'Subscribed for 6 months', 'Best community on Twitch 💜'],
    [1, 'orbitz', 'Super Chat', 'Super Chat · $10.00', 'For the next coffee ☕'],
    [2, 'sunnydays', 'Follow', 'Followed you'],
    [0, 'Rex_77', 'Gift', 'Gifted 5 subs'],
    [3, 'sora', 'Gift', 'Sent a Rose 🌹'],
    [0, 'miso', 'Raid', 'Raided with 124 viewers'],
    [1, 'ZenMode', 'Subscription', 'Became a member'],
    [0, 'NeonFox', 'Cheer', 'Cheered 500 bits'],
    [2, 'koalacodes', 'Follow', 'Followed you'],
    [0, 'bytepilot', 'Reward', 'Redeemed Hydrate'],
    [1, 'MochiBee', 'Super Chat', 'Super Chat · $5.00'],
    [3, 'kitsune', 'Follow', 'Followed you'],
    [0, 'NiteOwl', 'Subscription', 'Subscribed for 3 months'],
  ]
    .map(([n, name, event, detail, text], i) => ({
      id: 'a' + i,
      c: 'd' + n,
      name,
      event,
      detail,
      text,
      t: start - [12, 44, 95, 145, 231, 324, 406, 475, 569, 610, 753, 815, 896][i] * 1000,
      amount: i === 1 ? 10 : i === 10 ? 5 : undefined,
      currency: 'USD',
      av: messages.find((m) => m.name === name)?.av,
    }))
    .reverse()
  return { channels, messages, activity, started: start - 5025000 }
}
