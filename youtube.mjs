// Read only the main watch page. Suggested videos can have unrelated live IDs.
export function broadcast(html) {
  const id =
    html.match(/rel="canonical"\s+href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/)?.[1] ||
    html.match(/"videoDetails":\s*\{\s*"videoId":\s*"([\w-]{11})"/)?.[1]
  const details = html.match(/"liveBroadcastDetails"\s*:\s*\{([^}]*)\}/)?.[1] || ''
  const live = /"isLiveNow"\s*:\s*true/.test(details)
  const scheduled = !live && /"isUpcoming"\s*:\s*true/.test(html)
  return { id, live, scheduled }
}

export function chatContinuation(html) {
  const pos = html.indexOf('"liveChatRenderer":')
  if (pos < 0) return
  return html
    .slice(pos, pos + 60000)
    .match(
      /"(?:reloadContinuationData|invalidationContinuationData|timedContinuationData)"\s*:\s*\{\s*"continuation"\s*:\s*"([^"]+)"/,
    )?.[1]
}

// The watch page's short menu links cannot be used for polling. YouTube
// provides the actual filter continuations in the first successful chat poll.
export async function selectLiveChat(response, url, options) {
  try {
    const data = await response.clone().json()
    const chat = data.continuationContents?.liveChatContinuation
    const menu =
      chat?.header?.liveChatHeaderRenderer?.viewSelector?.sortFilterSubMenuRenderer?.subMenuItems
    const live = menu?.find((item) => /^live chat$/i.test(item.title))
    const continuation = live?.continuation?.reloadContinuationData?.continuation
    if (!continuation || live.selected) return response
    const body = JSON.stringify({ ...JSON.parse(options.body), continuation })
    const result = await fetch(url, {
      ...options,
      body,
      signal: AbortSignal.any([options.signal, AbortSignal.timeout(8000)]),
    })
    if (result.ok) {
      const feed = (await result.clone().json()).continuationContents?.liveChatContinuation
      if (feed?.continuations?.length) return result
    }
  } catch {
    // Retain the initial public feed if switching filters is unavailable.
  }
  return response
}

export async function channelPage(name) {
  const path = /^UC[\w-]{22}$/.test(name) ? 'channel/' + name : '@' + encodeURIComponent(name)
  const response = await fetch('https://www.youtube.com/' + path + '/live', {
    signal: AbortSignal.timeout(12000),
    headers: { 'accept-language': 'en-US' },
  })
  if (!response.ok) throw Error('YouTube channel unavailable')
  return response.text()
}
