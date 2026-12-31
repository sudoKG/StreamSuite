// All navigation targets come from the server's channel record.
export const sites = new Map([
  ['Twitch', 'https://www.twitch.tv/'],
  ['Kick', 'https://kick.com/'],
  ['YouTube', 'https://www.youtube.com/'],
])

export function chatURL(c) {
  const site = sites.get(c.platform)
  if (!site) throw Error('Browser sending is unavailable for this platform.')
  if (c.platform === 'YouTube') {
    const id = c.video || c.liveId
    if (!/^[\w-]{11}$/.test(id || ''))
      throw Error('Waiting for YouTube LIVE. You can also add a watch URL.')
    return site + 'live_chat?is_popout=1&v=' + id
  }
  if (!/^[\w-]{1,80}$/.test(c.name)) throw Error('Check the channel name.')
  return site + 'popout/' + c.name + '/chat'
}

export function matches(actual, expected) {
  const url = new URL(actual),
    target = new URL(expected)
  if (url.origin !== target.origin || url.username || url.password) return false
  if (target.pathname === '/live_chat')
    return (
      url.pathname === target.pathname &&
      url.searchParams.getAll('v').length === 1 &&
      url.searchParams.get('v') === target.searchParams.get('v')
    )
  return url.pathname.replace(/\/$/, '').toLowerCase() === target.pathname.toLowerCase()
}

// Runs only in the isolated chat frame. Never use a generic text field or submit
// button. Recheck the destination and exact draft on each side of insertion.
function chat(matches, expected, platform, action, text) {
  if (!matches(location.href, expected)) return 'Return to chat'
  const [editor, button] = {
    Twitch: [
      '[data-a-target="chat-input"][contenteditable="true"]',
      'button[data-a-target="chat-send-button"]',
    ],
    Kick: [
      '[data-testid="chat-input"][contenteditable="true"], .editor-input[data-lexical-editor="true"][contenteditable="true"]',
      'button#send-message-button',
    ],
    YouTube: [
      'yt-live-chat-text-input-field-renderer #input[contenteditable="true"], yt-live-chat-message-input-renderer #input[contenteditable="true"]',
      'yt-live-chat-message-input-renderer #send-button button, #input-panel #send-button button',
    ],
  }[platform]
  const inputs = [...document.querySelectorAll(editor)].filter((e) => e.getClientRects().length)
  const input = inputs[0]
  if (
    inputs.length !== 1 ||
    !input.isContentEditable ||
    input.getAttribute('aria-disabled') === 'true'
  )
    return 'Check chat'
  if (action === 'check') return 'Ready'
  const read = () => input.innerText.replace(/[\uFEFF\u200B]/g, '').trim()
  if (action === 'insert') {
    if (read() || input.querySelector('img')) return 'Draft present'
    input.focus()
    if (document.activeElement !== input || read()) return 'Check chat'
    // A background Firefox window can focus a contenteditable without a caret.
    const selection = document.getSelection?.()
    if (selection && (!selection.isCollapsed || !input.contains(selection.anchorNode))) {
      selection.selectAllChildren(input)
      selection.collapseToEnd()
    }
    // Slate and Lexical implement paste in their editor models. Keep the user's
    // clipboard untouched. Plain contenteditables use the browser editing command.
    const data = new DataTransfer()
    data.setData('text/plain', text)
    const event = new ClipboardEvent('paste', {
      clipboardData: data,
      bubbles: true,
      cancelable: true,
    })
    if (input.dispatchEvent(event) && !read() && document.activeElement === input)
      document.execCommand('insertText', false, text)
    return 'Inserted'
  }
  if (action === 'verify') return read() || input.querySelector('img') ? 'Unconfirmed' : 'Submitted'
  if (action !== 'submit' || read() !== text) return 'Check draft'
  const buttons = [...document.querySelectorAll(button)]
  const send = buttons[0]
  if (
    buttons.length !== 1 ||
    send.disabled ||
    send.closest('[aria-disabled="true"]') ||
    /^(log in|sign in)/i.test(send.innerText.trim())
  )
    return 'Check button'
  send.click()
  return 'Clicked'
}

export function inspect(page, c, url, action = 'check', text = '') {
  if (chatURL(c) !== url) throw Error('The live stream changed. Reconnect to the current chat.')
  const args = [url, c.platform, action, text].map((value) => JSON.stringify(value))
  return page.inspect(
    (actual) => matches(actual, url),
    '(' + chat + ')(' + matches + ',' + args.join(',') + ')',
  )
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
export async function submit(page, c, url, message) {
  const text = message.replace(/[\r\n]+/g, ' ').trim()
  if (!text || text.length > 500 || /[\u0000-\u001F\uFEFF\u200B]/.test(text))
    throw Error('Use plain chat text up to 500 characters.')
  if (/^[/.]/.test(text)) throw Error('Use the platform window for chat commands.')
  const step = (action) => inspect(page, c, url, action, text)
  const inserted = await step('insert')
  if (inserted === 'Draft present')
    throw Error('Clear the existing draft in the chat window first.')
  if (inserted !== 'Inserted') throw Error('Check the channel and sign-in in the chat window.')
  await wait(220)
  const result = await step('submit')
  if (result !== 'Clicked')
    throw Error('Could not submit. Check the draft and permissions in the chat window.')
  for (let attempt = 0; attempt < 4; attempt++) {
    await wait(300)
    if ((await step('verify')) === 'Submitted') return 'Submitted in browser'
  }
  throw Error('Delivery unconfirmed. Check the platform chat before retrying.')
}
