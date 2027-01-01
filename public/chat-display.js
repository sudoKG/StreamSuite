// These timestamps affect presentation only. Messages stay available for
// scrollback, search, bookmarks and profiles, including after a restart.
export function clearDisplay(previous, channelId, now = Date.now()) {
  if (!channelId) return { all: now }
  return { ...previous, [channelId]: now }
}

export function earlier(m, cleared) {
  if (!cleared) return false
  return m.t <= Math.max(cleared.all || 0, cleared[m.c] || 0)
}

export function splitFeed(rows, cleared) {
  const history = [],
    current = []
  for (const m of rows) {
    if (earlier(m, cleared)) history.push(m)
    else current.push(m)
  }
  return { history, current }
}
