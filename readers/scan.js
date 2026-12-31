// Runs only in the reader's top-level document. Read rendered live chat, never
// the timeline, input fields, session storage, or the user's browser profile.
;(() => {
  const tiktok = location.hostname === 'www.tiktok.com'
  const path = location.pathname
  const one = (selector, root = document) => root.querySelector(selector)
  const all = (selector, root = document) => Array.from(root.querySelectorAll(selector))
  const text = (node) => (node?.innerText || '').trim()
  const visible = (node) => node && node.getClientRects().length > 0
  const room = tiktok
    ? path.match(/^\/@([\w.]+)\/live\/?$/i)?.[1]
    : path.match(/^\/i\/broadcasts\/([a-zA-Z0-9]{6,64})\/?$/)?.[1]
  if (!tiktok && location.hostname !== 'x.com') return { state: 'waiting' }
  if (
    /^\/(?:i\/flow\/)?login\b/.test(path) ||
    one('iframe[src*="captcha"],[data-e2e="captcha"],[data-testid="LoginForm_Login_Button"]')
  ) {
    return { state: 'login' }
  }
  if (!room) {
    if (!tiktok && /^\/\w{1,15}\/?$/.test(path)) {
      // Only follow a visibly live link on the requested account's own post.
      const profile = path.split('/')[1].toLowerCase()
      for (const link of all('a[href^="/i/broadcasts/"]')) {
        const post = link.closest('article')
        const owner = post && one('[data-testid="User-Name"] a[href^="/"]', post)
        if (owner?.pathname.toLowerCase() !== '/' + profile) continue
        if (
          !/\blive\b/i.test(text(link) + ' ' + link.getAttribute('aria-label')) &&
          !one('[data-testid="liveBadge"]', post)
        )
          continue
        const broadcast = link.pathname.split('/')[3]
        return { state: 'profile', profile, broadcast }
      }
      return { state: 'profile', profile }
    }
    return { state: 'waiting' }
  }
  if (
    all('[role="dialog"]').some((d) => visible(d) && /\b(log in|sign in|verify)\b/i.test(text(d)))
  ) {
    return { state: 'login' }
  }
  if (
    all('h1,h2,[role="heading"],.H2-Medium.text-center,[data-e2e="live-ended"]').some(
      (el) =>
        visible(el) &&
        /^(?:this )?(?:live|broadcast|livestream) (?:has )?ended\b|is (?:currently )?not live/i.test(
          text(el),
        ),
    )
  ) {
    return { state: 'ended', room }
  }
  const panel = tiktok
    ? one(
        '[data-e2e="live-chat-container"],[data-e2e="live-chat-input-container"],[class*="DivChatRoom"]',
      )
    : one('[data-testid="chatContainer"],[data-testid="broadcastChat"],[data-testid="liveChat"]')
  const rows = tiktok
    ? all('[data-e2e="chat-message"],[data-e2e="gift-message"],[data-e2e="social-message"]')
    : all(
        '[data-testid="broadcastChatMessage"],[data-testid="liveChatMessage"],[class*="ChatMessage"],ul > li[data-index]',
        panel || document,
      )
  if (!tiktok && !rows.length) {
    const input = one(
      'textarea[aria-label="Send a message"],textarea[placeholder="Send a message"]',
    )
    let scope = panel || input?.parentElement
    for (
      let n = 0;
      scope && !panel && n < 5 && !one('[data-testid^="UserAvatar-Container-"]', scope);
      n++
    )
      scope = scope.parentElement
    if (scope)
      for (const avatar of all('[data-testid^="UserAvatar-Container-"]', scope)) {
        if (avatar.closest('article')) continue
        let row = avatar.parentElement
        while (row && row !== scope && !text(row)) row = row.parentElement
        if (row && row !== scope && all('[data-testid^="UserAvatar-Container-"]', row).length === 1)
          rows.push(row)
      }
  }
  const messages = []
  const key = '__streamSuiteVisibleChat'
  if (window[key]?.room !== room) window[key] = { room, seen: new WeakMap() }
  const seen = window[key].seen
  for (const row of rows.slice(-120)) {
    if (!visible(row) || row.closest('article')) continue
    const author = one(
      tiktok
        ? '[data-e2e="message-owner-name"],[class*="UserName"],[class*="Nickname"]'
        : '[data-testid="User-Name"],[class*="author"],[class*="username"],a[href^="/"] [dir="auto"],a[href^="/"] span',
      row,
    )
    const avatar = !tiktok && one('[data-testid^="UserAvatar-Container-"]', row)
    const name = (
      text(author) ||
      avatar?.getAttribute?.('data-testid')?.slice('UserAvatar-Container-'.length) ||
      ''
    )
      .replace(/:$/, '')
      .split('\n')[0]
      .trim()
    if (!name || name.length > 80) continue
    const body = one(
      tiktok
        ? '[data-e2e="chat-message-content"],.live-shared-ui-chat-list-chat-message-comment,.break-words.align-middle,[class*="MessageContent"],[class*="MessageText"]'
        : '[data-testid="messageText"],.whitespace-pre-wrap,[class*="messageText"]',
      row,
    )
    let message = text(body)
    if (!message) {
      const full = text(row)
      const label = text(author) || name
      const at = full.indexOf(label)
      message = (at < 0 ? full : full.slice(at + label.length)).trim().replace(/^:\s*/, '')
    }
    if (!message || message === name) continue
    const fingerprint = name + '\n' + message
    if (seen.get(row) === fingerprint) continue
    seen.set(row, fingerprint)
    const kind = row.getAttribute('data-e2e')
    const event =
      kind === 'gift-message'
        ? 'Gift'
        : kind === 'social-message' && /followed/i.test(message)
          ? 'Follow'
          : ''
    if (kind !== 'social-message' || event)
      messages.push({ name, text: message.slice(0, 1500), event })
  }
  // Only a current audience label qualifies. Never use post views, likes or replay totals.
  const counter = one(
    tiktok
      ? '[data-e2e="live-people-count"],[data-e2e="live-viewer-count"]'
      : '[data-testid="concurrentViewers"],[data-testid="liveViewerCount"],[aria-label$=" watching now" i]',
  )
  const count = visible(counter)
    ? (text(counter) || counter.getAttribute('aria-label') || '').slice(0, 60)
    : ''
  const chat =
    visible(panel) ||
    rows.some(visible) ||
    (!tiktok && visible(one('textarea[placeholder="Send a message"]')))
  return { state: chat ? 'chat' : 'waiting', room, count, messages }
})()
