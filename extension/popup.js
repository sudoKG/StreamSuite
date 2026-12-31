const $ = (id) => document.getElementById(id)
const info = (s) => ($('info').textContent = s)
async function run(stop) {
  const [tab] = await chrome.tabs.query({ currentWindow: true, active: true })
  const url = new URL(tab.url)
  const platform = Object.entries({
    'tiktok.com': 'TikTok',
    'x.com': 'X',
    'rumble.com': 'Rumble',
    'youtube.com': 'YouTube',
    'twitch.tv': 'Twitch',
    'kick.com': 'Kick',
  }).find(([h]) => url.hostname === h || url.hostname.endsWith('.' + h))?.[1]
  if (!platform || url.protocol !== 'https:') throw Error('Open a supported stream tab first.')
  if (!stop && platform === 'X' && !url.pathname.startsWith('/i/broadcasts/'))
    throw Error('Open an X broadcast, not the timeline.')
  if (!stop && platform === 'TikTok' && !url.pathname.includes('/live'))
    throw Error('Open a TikTok LIVE tab.')
  const key = $('code').value.trim()
  if (!stop && !/^[a-f0-9]{36}$/.test(key)) throw Error('Paste the pairing code from StreamSuite.')
  const custom = ['row', 'author', 'content'].map((id) => $(id).value.trim())
  if (!stop && custom.some(Boolean) && !custom.every(Boolean))
    throw Error('Complete all three selectors.')
  if (!stop) {
    const r = await chrome.runtime.sendMessage({ type: 'streamsuite', platform, key, messages: [] })
    if (r.error) throw Error(r.error)
  }
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: reader,
    args: [stop, platform, key, custom],
  })
  info(result || 'Cannot read chat. Open the chat pop-out first.')
}
$('link').onclick = () => run(false).catch((e) => info(e.message))
$('stop').onclick = () => run(true).catch((e) => info(e.message))
function reader(stop, platform, key, custom) {
  globalThis.streamSuiteStop?.()
  if (stop) return 'Stopped reading this tab.'
  const selectors = {
    Twitch: [
      '.chat-line__message, [data-a-target="chat-line-message"]',
      '.chat-author__display-name, [data-a-target="chat-message-username"]',
      '[data-a-target="chat-line-message-body"], .message, [data-a-target="chat-message-text"]',
    ],
    YouTube: [
      'yt-live-chat-text-message-renderer, yt-live-chat-paid-message-renderer, yt-live-chat-membership-item-renderer',
      '#author-name',
      '#message, #header-subtext',
    ],
    TikTok: [
      '[data-e2e="chat-message"],[data-e2e="gift-message"],[data-e2e="social-message"]',
      '[data-e2e="message-owner-name"],[class*="UserName"],[class*="Nickname"]',
      '[data-e2e="chat-message-content"],[class*="Comment"],[class*="MessageContent"],[class*="MessageText"]',
    ],
    Kick: [
      '#chatroom-messages [data-index], #chatroom-messages [data-message-id], #chatroom-messages .group',
      'button[title], [data-prevent-expand], [class*="username"]',
      '.break-words, .font-normal, [class*="message-content"]',
    ],
    Rumble: [
      '.chat-history--row,.chat-message,.chat-history--message-container',
      '.chat-history--username,.chat-history--user,.username',
      '.chat-history--message,.message',
    ],
    X: [
      '[data-testid="broadcastChatMessage"], [data-testid="liveChatMessage"], [class*="ChatMessage"]',
      '[data-testid="User-Name"],[class*="author"],[class*="username"]',
      '[data-testid="messageText"],[class*="text"],[dir="auto"]:last-child',
    ],
  }
  const [row, author, content] = custom[0] ? custom : selectors[platform]
  let doc = document
  if (platform === 'YouTube')
    try {
      doc = document.querySelector('iframe#chatframe')?.contentDocument || doc
    } catch {}
  for (const s of [row, author, content]) doc.querySelector(s)
  const seen = new WeakMap(),
    queue = [],
    where = location.pathname + location.search
  function scan(initial = false) {
    if (where !== location.pathname + location.search) {
      globalThis.streamSuiteStop?.()
      return
    }
    for (const el of doc.querySelectorAll(row)) {
      const a = el.querySelector(author)
      if (!a) continue
      const name = a.innerText.trim().replace(/:$/, '')
      const b = el.querySelector(content)
      const text = (b?.innerText || el.innerText.split(a.innerText).pop()).trim().replace(/^:\s*/, '')
      const fingerprint = name + '|' + text
      if (!name || !text || seen.get(el) === fingerprint || name.length > 80) continue
      seen.set(el, fingerprint)
      if (initial) continue
      const event = el.matches('yt-live-chat-paid-message-renderer')
        ? 'Super Chat'
        : el.matches('yt-live-chat-membership-item-renderer')
          ? 'Subscription'
          : el.matches('[data-e2e="gift-message"]')
            ? 'Gift'
            : /followed the (host|creator)/i.test(text)
              ? 'Follow'
              : ''
      queue.push({
        name,
        text: text.slice(0, 1000),
        event,
        detail: el.querySelector('#purchase-amount')?.innerText || event,
      })
    }
  }
  scan(true)
  let busy = false,
    last = Date.now(),
    scheduled
  const observer = new MutationObserver(() => {
    if (!scheduled)
      scheduled = setTimeout(() => {
        scheduled = null
        scan()
      }, 100)
  })
  observer.observe(doc.documentElement, { childList: true, subtree: true, characterData: true })
  const timer = setInterval(async () => {
    if (where !== location.pathname + location.search) return globalThis.streamSuiteStop?.()
    if (busy || (!queue.length && Date.now() - last < 8500)) return
    busy = true
    try {
      const res = await chrome.runtime.sendMessage({
        type: 'streamsuite',
        platform,
        key,
        messages: queue.splice(0, 30),
      })
      if (res.error) globalThis.streamSuiteStop?.()
      last = Date.now()
    } catch {
      globalThis.streamSuiteStop?.()
    } finally {
      busy = false
    }
  }, 700)
  globalThis.streamSuiteStop = () => {
    observer.disconnect()
    clearTimeout(scheduled)
    clearInterval(timer)
    queue.length = 0
  }
  const n = doc.querySelectorAll(row).length
  return (
    'Tab paired. ' +
    n +
    ' rows recognized. Reading new messages only.' +
    (!n ? ' If chat is visible, try a pop-out or custom selectors.' : '')
  )
}
