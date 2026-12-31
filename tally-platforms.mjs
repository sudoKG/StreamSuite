export const platforms = ['youtube', 'twitch', 'kick', 'rumble']
export class InputError extends Error {}

function rumbleTarget(raw) {
  const name = raw.replace(/^@/, '')
  if (/^[\w-]{1,100}$/.test(name)) return name
  const link = raw.replace(/^(?:https?:\/\/)?(?:www\.)?rumble\.com\//i, '/')
  const match =
    /^\/?(c|user)\/([\w-]{1,100})(?:\/(?:livestreams|videos|about|shorts)?)?\/?(?:[?#].*)?$/i.exec(link)
  if (!match) throw new InputError('Enter a channel name or a Rumble /c/ or /user/ link.')
  return match[1].toLowerCase() === 'user' ? 'https://rumble.com/user/' + match[2] : match[2]
}

export function target(platform, raw) {
  let value = raw.trim()
  if (platform === 'rumble') return rumbleTarget(value)
  if (/^(https?:\/\/|(?:www\.|m\.)?(?:youtu\.be|youtube\.com|twitch\.tv|kick\.com)\/)/i.test(value)) {
    let url
    try {
      url = new URL(/^https?:/i.test(value) ? value : 'https://' + value)
    } catch {
      throw new InputError('Check the channel or stream link.')
    }
    const host = url.hostname.replace(/^(www\.|m\.)/, '')
    const [first, second] = url.pathname.slice(1).split('/')
    if (platform === 'youtube' && host === 'youtu.be') value = first
    else if (platform === 'youtube' && host === 'youtube.com') {
      if (first === 'watch') value = url.searchParams.get('v') || ''
      else if (['live', 'embed', 'shorts', 'channel'].includes(first)) value = second || ''
      else if (first.startsWith('@')) value = decodeURIComponent(first)
      else value = ''
    } else if (host === { kick: 'kick.com', twitch: 'twitch.tv' }[platform]) value = first
    else throw new InputError('This link belongs to a different platform.')
  }
  if (platform === 'youtube') {
    if (/^(?:[\w-]{11}|UC[\w-]{22}|@[\p{L}\p{M}\p{N}_.·-]{1,40})$/u.test(value)) return value
    throw new InputError('Enter a YouTube stream URL, video ID, @handle or channel ID.')
  }
  value = value.replace(/^@/, '').toLowerCase()
  const valid = platform === 'twitch' ? /^\w{1,25}$/ : /^[\w-]{1,25}$/
  if (!valid.test(value)) throw new InputError('Enter the username from your channel URL.')
  return value
}

export function configFor(platform, fields, previous = {}) {
  if (typeof fields.channel !== 'string') throw new InputError('Enter a channel.')
  const hasKey = Boolean(
    fields.apiKey || fields.clientId || fields.secret || previous.apiKey || previous.clientId,
  )
  let raw = fields.channel.trim()
  // In name-only mode a bare 11-character handle must not become a video ID.
  if (
    platform === 'youtube' &&
    !hasKey &&
    !raw.includes('/') &&
    !raw.startsWith('@') &&
    !/^UC[\w-]{22}$/.test(raw)
  )
    raw = '@' + raw
  const settings = { channel: target(platform, raw) }
  if (!hasKey || platform === 'rumble') return settings
  for (const key of platform === 'youtube' ? ['apiKey'] : ['clientId', 'secret']) {
    const value = (typeof fields[key] === 'string' && fields[key].trim()) || previous[key]
    if (!value || !/^[!-~]{1,512}$/.test(value)) throw new InputError('Check the required credentials.')
    settings[key] = value
  }
  return settings
}

class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}
function count(value) {
  if (
    !['string', 'number'].includes(typeof value) ||
    !/^\d+$/.test(value) ||
    !Number.isSafeInteger(Number(value))
  )
    throw new ApiError('No viewer count returned.')
  return { count: Number(value), status: 'Live' }
}
const offline = { count: 0, status: 'Offline' }

function publicRumble(html) {
  // Read only Rumble's Live tab grid. A scheduled item can have a nonzero
  // watching_now value before it is live, and views includes replays.
  const grid = html.match(
    /<rum-videos-grid\b[^>]*>\s*<script\b[^>]*\btype=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/i,
  )
  const unavailable = new ApiError('Public Rumble count unavailable.')
  if (!grid) {
    if (
      /href=["']\/(?:c|user)\/[\w-]+\/livestreams["']\s+class=["']channel-subheader--menu-item active["']/i.test(
        html,
      ) &&
      />\s*No videos found\s*<\/section>/i.test(html)
    )
      return offline
    throw unavailable
  }
  let items
  try {
    items = JSON.parse(grid[1]).items
  } catch {
    throw unavailable
  }
  if (!Array.isArray(items)) throw unavailable
  const videos = items.filter((item) => item?.object_type === 'video')
  if (items.length && !videos.length) throw unavailable
  const seen = new Set()
  let viewers = 0
  for (const video of videos) {
    if (video.live_placeholder === true || video.live === false) continue
    if (video.live !== true) throw unavailable
    const id = video.id ?? video.permalink_id
    if (id != null && seen.has(id)) continue
    viewers += count(video.watching_now).count
    seen.add(id)
  }
  return seen.size ? count(viewers) : offline
}

function publicYouTube(html, direct) {
  // Read inert JSON from the watch page. Only the main video's live renderer
  // is relevant. The player and recommendations also contain lifetime views.
  const marker = /var\s+ytInitialData\s*=\s*/.exec(html)
  const end = marker && html.indexOf('</script>', marker.index)
  const unavailable = new ApiError('Public YouTube count unavailable.')
  if (!marker || end < 0) throw unavailable
  let data
  try {
    data = JSON.parse(
      html
        .slice(marker.index + marker[0].length, end)
        .trim()
        .replace(/;$/, ''),
    )
  } catch {
    throw unavailable
  }
  if (!direct && data.metadata?.channelMetadataRenderer && data.contents?.twoColumnBrowseResultsRenderer)
    return offline
  const contents = data.contents?.twoColumnWatchNextResults?.results?.results?.contents
  const main = contents?.find((item) => item.videoPrimaryInfoRenderer)?.videoPrimaryInfoRenderer
  const rendered = main?.viewCount?.videoViewCountRenderer
  if (rendered?.isLive === true) {
    if (rendered.originalViewCount != null) return count(rendered.originalViewCount)
    const label = rendered.viewCount
    const text = label?.simpleText || label?.runs?.map((run) => run.text).join('')
    const match = /^(\d{1,3}(?:,\d{3})*|\d+) watching(?: now)?$/i.exec(text)
    if (match) return count(match[1].replaceAll(',', ''))
  }
  if (rendered?.isLive === false || main?.upcomingEventData) return offline
  if (rendered && !rendered.isLive && /\bviews?\b/i.test(rendered.viewCount?.simpleText || ''))
    return offline
  throw unavailable
}

export class Source {
  constructor(platform, settings, request = fetch, now = Date.now) {
    this.platform = platform
    this.settings = settings
    this.request = request
    this.now = now
    this.result = { status: 'Checking…', count: null }
    this.next = 0
    this.searchAfter = 0
  }

  async call(url, options = {}) {
    const res = await this.request(url, {
      redirect: 'error',
      ...options,
      signal: AbortSignal.timeout(7000),
    })
    if (!res.ok) {
      const reason = (await res.json().catch(() => null))?.error?.errors?.[0]?.reason
      const quota =
        res.status === 429 ||
        ['quotaExceeded', 'dailyLimitExceeded', 'rateLimitExceeded'].includes(reason)
      throw new ApiError(
        quota
          ? 'API limit reached.'
          : [400, 401, 403].includes(res.status)
            ? 'Check credentials and API access.'
            : 'Platform unavailable.',
        quota ? 429 : res.status,
      )
    }
    return res.json()
  }

  async authorized(url, retry = true) {
    const twitch = this.platform === 'twitch'
    const { clientId, secret } = this.settings
    if (!this.token || this.expires <= this.now()) {
      const auth = await this.call(
        twitch ? 'https://id.twitch.tv/oauth2/token' : 'https://id.kick.com/oauth/token',
        {
          method: 'POST',
          body: new URLSearchParams({
            client_id: clientId,
            client_secret: secret,
            grant_type: 'client_credentials',
          }),
        },
      )
      if (!auth.access_token) throw new ApiError('Check app credentials.')
      this.token = auth.access_token
      this.expires = this.now() + (Number(auth.expires_in || 3600) - 60) * 1000
      this.validateAt = 0
    }
    const headers = { Authorization: 'Bearer ' + this.token }
    try {
      if (twitch) {
        headers['Client-Id'] = clientId
        if (this.now() >= this.validateAt) {
          await this.call('https://id.twitch.tv/oauth2/validate', { headers })
          this.validateAt = this.now() + 3500000
        }
      }
      return await this.call(url, { headers })
    } catch (e) {
      if (e.status !== 401 || !retry) throw e
      this.token = null
      return this.authorized(url, false)
    }
  }

  async youtube(force) {
    const { channel, apiKey } = this.settings
    const get = async (method, params) => {
      const url =
        'https://www.googleapis.com/youtube/v3/' +
        method +
        '?' +
        new URLSearchParams({ ...params, key: apiKey })
      const { items } = await this.call(url)
      if (!Array.isArray(items)) throw new ApiError('Unexpected YouTube response.')
      return items[0]
    }
    const direct = !channel.startsWith('@') && channel.length === 11
    if (!direct && !this.video) {
      if (!force && this.now() < this.searchAfter) return offline
      if (!this.channelId) {
        this.channelId = channel.startsWith('@')
          ? (await get('channels', { part: 'id', forHandle: channel }))?.id
          : channel
        if (!this.channelId) throw new ApiError('Channel not found.')
      }
      const match = await get('search', {
        part: 'snippet',
        channelId: this.channelId,
        type: 'video',
        eventType: 'live',
        order: 'date',
        maxResults: 1,
      })
      this.searchAfter = this.now() + 16 * 60000
      this.video = match?.id?.videoId
      if (!this.video) return offline
    }
    const video = await get('videos', {
      part: 'liveStreamingDetails',
      id: direct ? channel : this.video,
    })
    const live = video?.liveStreamingDetails
    if (!live || live.actualEndTime || !live.actualStartTime) {
      this.video = null
      if (!direct) this.searchAfter = 0
      if (!video) throw new ApiError('Video unavailable. Check link.')
      if (!live) throw new ApiError('Use a livestream link.')
      return { ...offline, status: live.actualEndTime ? 'Ended' : 'Upcoming' }
    }
    if (live.concurrentViewers == null) throw new ApiError('View count hidden or unavailable.')
    return count(live.concurrentViewers)
  }

  async publicData(url, redirects = 0) {
    const response = await this.request(url, {
      signal: AbortSignal.timeout(12000),
      redirect: redirects ? 'manual' : 'error',
      credentials: 'omit',
      headers: { 'Accept-Language': 'en-US,en;q=0.9' },
    })
    if (redirects && [301, 302, 307, 308].includes(response.status)) {
      // Rumble redirects lowercase names to their canonical spelling.
      const location = response.headers.get('location')
      const canonical = location && new URL(location, url).href
      if (!canonical || canonical.toLowerCase() !== url.toLowerCase() || canonical === url)
        throw new ApiError('Check your Rumble channel link.')
      return this.publicData(canonical, redirects - 1)
    }
    if ([404, 410].includes(response.status) || (response.status === 400 && this.platform === 'twitch'))
      throw new ApiError('Channel not found.', response.status)
    if (response.status === 429) throw new ApiError('Rate limited. Retrying later.', 429)
    if (!response.ok) throw new ApiError('Public count unavailable.')
    return response
  }

  async publicCount() {
    const { channel } = this.settings
    if (this.platform === 'rumble') {
      const name = rumbleTarget(channel)
      const base = name.startsWith('https://rumble.com/user/') ? name : 'https://rumble.com/c/' + name
      let page
      try {
        page = await this.publicData(this.rumblePage || base + '/livestreams', 1)
      } catch (e) {
        if (!this.settings.tryUser || ![404, 410].includes(e.status) || name.includes('/')) throw e
        this.rumblePage = 'https://rumble.com/user/' + name + '/livestreams'
        page = await this.publicData(this.rumblePage, 1)
      }
      const result = publicRumble(await page.text())
      if (page.url) this.rumblePage = page.url
      return result
    }
    if (this.platform === 'youtube') {
      const direct = !channel.startsWith('@') && channel.length === 11
      const path = direct
        ? 'watch?v=' + channel + '&hl=en'
        : (channel.startsWith('@') ? '@' + encodeURIComponent(channel.slice(1)) : 'channel/' + channel) +
          '/live?hl=en'
      const page = await this.publicData('https://www.youtube.com/' + path)
      return publicYouTube(await page.text(), direct)
    }
    if (this.platform === 'kick') {
      const page = await this.publicData('https://kick.com/api/v2/channels/' + channel + '/livestream')
      const { data } = await page.json()
      if (data === null || data?.is_live === false) return offline
      return count(data?.viewers ?? data?.viewer_count)
    }
    const get = async (method) =>
      (await (await this.publicData('https://decapi.me/twitch/' + method + '/' + channel)).text()).trim()
    const text = await get('viewercount')
    // DecAPI also returns "offline" for misspelled names. Check once before accepting it.
    if (text.toLowerCase() === channel + ' is offline') {
      if (!this.known && !/^\d+$/.test(await get('id')))
        throw new ApiError('Cannot verify Twitch channel.')
      this.known = true
      return offline
    }
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text)) throw new ApiError('Twitch count unavailable.')
    this.known = true
    return count(text.replaceAll(',', ''))
  }

  async read(force) {
    const { channel } = this.settings
    if (!this.settings.apiKey && !this.settings.clientId) return this.publicCount()
    if (this.platform === 'youtube') return this.youtube(force)
    if (this.platform === 'twitch') {
      if (!this.known) {
        const users = await this.authorized('https://api.twitch.tv/helix/users?login=' + channel)
        if (!users.data?.length) throw new ApiError('Channel not found.')
        this.known = true
      }
      const { data } = await this.authorized('https://api.twitch.tv/helix/streams?user_login=' + channel)
      if (!Array.isArray(data)) throw new ApiError('Unexpected Twitch response.')
      return data.length ? count(data[0].viewer_count) : offline
    }
    const { data } = await this.authorized('https://api.kick.com/public/v1/channels?slug=' + channel)
    if (!data?.[0]) throw new ApiError('Channel not found.')
    const stream = data[0].stream
    if (stream?.is_live === true) return count(stream.viewer_count)
    if (stream === null || stream?.is_live === false) return offline
    throw new ApiError('Unexpected Kick response.')
  }

  refresh(force = false) {
    if (this.pending) return this.pending
    if (!force && this.now() < this.next) return
    if (this.now() > this.next + 30000) this.result = { status: 'Checking…', count: null }
    this.pending = this.read(force)
      .then((result) => {
        this.result = result
        const slower =
          this.platform === 'rumble' || (this.platform === 'youtube' && !this.settings.apiKey)
        this.next = this.now() + (slower ? 30000 : 15000)
      })
      .catch((e) => {
        this.result = {
          count: null,
          status: e instanceof ApiError ? e.message : 'Connection failed. Retrying…',
        }
        this.next = this.now() + (e.status === 429 ? 300000 : 60000)
      })
      .finally(() => {
        this.pending = null
      })
    return this.pending
  }
}

export function snapshot(sources) {
  const rows = {}
  let total = null
  for (const [name, source] of Object.entries(sources)) {
    const { count, status } = source.result
    rows[name] = { channel: source.settings.channel, count, status, checking: !!source.pending }
    if (count !== null) total = (total ?? 0) + count
  }
  return { rows, total }
}
