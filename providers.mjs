import { parseLiveChannel, readLivePage, usesReader } from './readers/index.mjs'
import { parseRumble, readRumble } from './rumble.mjs'
import { YTLiveChat } from './ytlc.mjs'
import { broadcast, channelPage, chatContinuation, selectLiveChat } from './youtube.mjs'

const enc = encodeURIComponent
export const platforms = ['Twitch', 'YouTube', 'Kick', 'TikTok', 'X', 'Rumble']
export function parseChannel(platform, input) {
  if (usesReader(platform)) return parseLiveChannel(platform, input)
  if (platform === 'Rumble') return parseRumble(input)
  if (!platforms.includes(platform)) throw Error('Choose a platform')
  let name = String(input || '').trim(),
    video = ''
  if (platform === 'YouTube' && /^(?:(?:www|m|music)\.)?(?:youtube\.com|youtu\.be)\//i.test(name))
    name = 'https://' + name
  if (/^https?:\/\//i.test(name)) {
    const url = new URL(name),
      path = url.pathname.split('/').filter(Boolean)
    if (platform === 'YouTube') {
      const host = url.hostname.replace(/^(?:www|m|music)\./, '')
      if (!['youtube.com', 'youtu.be'].includes(host) || url.username || url.password || url.port)
        throw Error('Use a YouTube channel or stream URL')
      if (host === 'youtu.be') video = path[0]
      else if (['watch', 'live_chat'].includes(path[0])) video = url.searchParams.get('v')
      else if (['live', 'shorts', 'embed'].includes(path[0])) video = path[1]
      if (video == null || (path[0] === 'watch' && !video)) throw Error('Use a YouTube watch URL with a video ID')
      name = video || (path[0] === 'channel' ? path[1] : path[0])
    } else name = path[0] === 'c' ? path[1] : path[0]
  }
  name = (name || '').replace(/^@/, '')
  if (!/^[\p{L}\p{N}_.-]{1,80}$/u.test(name) || name === '.' || name === '..')
    throw Error('Enter a channel handle or stream URL')
  if (platform === 'Twitch' && !/^\w{1,25}$/.test(name)) throw Error('Use the Twitch login name')
  if (video && !/^[a-zA-Z0-9_-]{11}$/.test(video)) throw Error('Use a YouTube watch URL with a video ID')
  return { platform, name, video }
}
export function setYouTubeTarget(c, url, channels) {
  if (c.platform !== 'YouTube' || typeof url !== 'string') throw Error('Choose a YouTube channel')
  const directOnly = c.video && c.name === c.video
  const video = url === '' ? '' : parseChannel('YouTube', url).video
  if (!video && (directOnly || url !== '')) throw Error('Paste a YouTube watch or live stream URL')
  if (video && channels.some(other => other !== c && other.platform === 'YouTube' && other.video === video))
    throw Error('This broadcast is already in your list')
  if (directOnly) c.name = video
  c.video = video
  c.bridge = false
}
export async function json(url, options = {}) {
  const res = await fetch(url, { signal: AbortSignal.timeout(14000), redirect: 'error', ...options })
  const t = await res.text()
  let data
  try {
    data = t ? JSON.parse(t) : {}
  } catch {
    throw Error('Platform unavailable (' + res.status + ')')
  }
  if (!res.ok)
    throw Error((data.error?.message || data.message || 'Platform error') + ' (' + res.status + ')')
  return data
}
function api(c, path, method = 'GET', body) {
  if (!c.auth?.token) throw Error('Connect an account first')
  const base = {
    Twitch: 'https://api.twitch.tv/helix/',
    YouTube: 'https://www.googleapis.com/youtube/v3/',
    Kick: 'https://api.kick.com/public/v1/',
  }[c.platform]
  return json(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + c.auth.token,
      ...(c.platform === 'Twitch' ? { 'Client-Id': c.auth.client } : {}),
    },
    body: JSON.stringify(body),
  })
}
export async function authorize(c, auth) {
  const tmp = { ...c, auth }
  if (c.platform === 'Twitch') {
    const u = (await api(tmp, 'users')).data[0],
      room = (await api(tmp, 'users?login=' + enc(c.name))).data[0]
    if (!u || !room) throw Error('Channel not found')
    return { ...auth, uid: u.id, login: u.login, room: room.id }
  }
  if (c.platform === 'Kick') {
    const room = (await api(tmp, 'channels?slug=' + enc(c.name))).data[0]
    const user = (await api(tmp, 'users')).data[0]
    if (!room || !user) throw Error('Check channel and permissions')
    return { ...auth, uid: user.user_id, login: user.name, room: room.broadcaster_user_id }
  }
  if (c.platform === 'YouTube') {
    const me = (await api(tmp, 'channels?part=snippet&mine=true')).items[0]
    if (!me) throw Error('Choose an account with a YouTube channel')
    return { ...auth, uid: me.id, login: me.snippet.title }
  }
  if (c.platform === 'Rumble') {
    const url = new URL(auth.token)
    if (
      url.protocol !== 'https:' ||
      url.hostname !== 'rumble.com' ||
      url.port ||
      !url.pathname.startsWith('/-livestream-api/')
    )
      throw Error('Use the private HTTPS URL from the Rumble live stream API page')
    if (!(await json(url)).livestreams) throw Error('Invalid Rumble API response')
    return { ...auth, login: c.name }
  }
  throw Error('Use the browser extension for this channel')
}
export function irc(line) {
  const m = line.match(/^(?:@(\S+) )?(?::(\S+) )?(\w+)(?: ([^:]*?))?(?: :(.*))?$/)
  if (!m) return {}
  const tags = Object.fromEntries(
    (m[1] || '')
      .split(';')
      .filter(Boolean)
      .map((s) => [s.split('=')[0], s.slice(s.indexOf('=') + 1).replace(/\\s/g, ' ')]),
  )
  const name = tags['display-name'] || m[2]?.split('!')[0] || 'Twitch'
  const images = {}
  const chars = Array.from(m[5] || '')
  for (const el of (tags.emotes || '').split('/')) {
    const [id, pos] = el.split(':')
    if (!pos) continue
    const [a, b] = pos.split(',')[0].split('-').map(Number)
    images[chars.slice(a, b + 1).join('')] =
      'https://static-cdn.jtvnw.net/emoticons/v2/' + enc(id) + '/default/dark/2.0'
  }
  return {
    cmd: m[3],
    tags,
    msg: {
      name,
      uid: tags['user-id'],
      remote: tags.id,
      text: m[5] || '',
      role: tags.mod === '1' ? 'Mod' : tags.subscriber === '1' ? 'Sub' : '',
      color: tags.color,
      reply: tags['reply-parent-display-name'],
      images,
    },
  }
}
async function emotes(id) {
  const out = {}
  const add = (k, v) => {
    if (k && v) out[k] = v
  }
  await Promise.allSettled([
    ...['global', 'users/twitch/' + id].map(async (s) => {
      const r = await json(
        'https://api.betterttv.net/3/cached/' + (s === 'global' ? 'emotes/global' : s),
      )
      for (const e of Array.isArray(r) ? r : [...r.channelEmotes, ...r.sharedEmotes])
        add(e.code, 'https://cdn.betterttv.net/emote/' + e.id + '/2x')
    }),
    ...['emote-sets/global', 'users/twitch/' + id].map(async (s) => {
      const r = await json('https://7tv.io/v3/' + s)
      for (const e of (r.emote_set || r).emotes)
        add(e.name, 'https://cdn.7tv.app/emote/' + e.id + '/2x.webp')
    }),
    ...['set/global', 'room/id/' + id].map(async (s) => {
      const r = await json('https://api.frankerfacez.com/v1/' + s)
      for (const set of Object.values(r.sets))
        for (const e of set.emoticons)
          add(e.name, (e.urls['2'] || e.urls['1']).replace(/^\/\//, 'https://'))
    }),
  ])
  return out
}
function twitchEvents(c, send) {
  const { room, uid } = c.auth
  let ws,
    timer,
    done = false
  function open() {
    if (done) return
    ws = new WebSocket('wss://eventsub.wss.twitch.tv/ws')
    ws.onclose = () => {
      if (!done) timer = setTimeout(open, 60000)
    }
    ws.onmessage = async ({ data }) => {
      try {
        const { metadata, payload } = JSON.parse(data)
        if (metadata.message_type === 'session_welcome') {
          const subscribe = (type, version, condition) =>
            api(c, 'eventsub/subscriptions', 'POST', {
              type,
              version,
              condition,
              transport: { method: 'websocket', session_id: payload.session.id },
            })
          const subs = [
            subscribe('channel.follow', '2', { broadcaster_user_id: room, moderator_user_id: uid }),
          ]
          if (room === uid)
            subs.push(
              subscribe('channel.channel_points_custom_reward_redemption.add', '1', {
                broadcaster_user_id: room,
              }),
            )
          if ((await Promise.allSettled(subs)).every((x) => x.status === 'rejected')) close()
        }
        if (metadata.message_type === 'session_reconnect') ws.close()
        if (metadata.message_type !== 'notification') return
        const m = payload.event
        if (payload.subscription.type === 'channel.follow')
          send({
            name: m.user_name,
            uid: m.user_id,
            event: 'Follow',
            detail: 'Followed you',
            remote: metadata.message_id,
          })
        if (m.reward)
          send({
            name: m.user_name,
            uid: m.user_id,
            event: 'Reward',
            detail: 'Redeemed ' + m.reward.title,
            remote: m.id,
          })
      } catch {}
    }
  }
  function close() {
    done = true
    clearTimeout(timer)
    ws?.close()
  }
  open()
  return close
}
export function connect(c, { status, add, remove, counts }) {
  if (usesReader(c.platform) && !c.bridge) return readLivePage(c, { status, add, counts })
  if (c.platform === 'Rumble' && !c.auth && !c.bridge)
    return readRumble(c, { status, add, remove, counts })
  let closed = false,
    ws,
    yt,
    discovery,
    retry,
    stopEvents,
    stats,
    seen = new Set(),
    loaded = false
  const send = (m) => {
    if (!closed) add(m)
  }
  const report = (s, n) => {
    if (!closed) status(s, n)
  }
  function stop() {
    clearTimeout(discovery)
    stopEvents?.()
    clearInterval(stats)
    if (ws) {
      ws.onclose = ws.onerror = ws.onmessage = ws.onopen = null
      ws.close()
      ws = null
    }
    if (yt) {
      const old = yt
      yt = null
      old.stop()
    }
  }
  function fail(reason = 'Disconnected') {
    if (closed || retry) return
    retry = setTimeout(() => {
      retry = null
      start()
    }, 45000)
    stop()
    report('Retrying', reason)
  }
  function twitch() {
    ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443')
    ws.onopen = () => {
      for (const l of [
        'CAP REQ :twitch.tv/tags twitch.tv/commands twitch.tv/membership',
        'PASS ' + (c.auth ? 'oauth:' + c.auth.token : 'SCHMOOPIIE'),
        'NICK ' + (c.auth?.login || 'justinfan' + Math.floor(10000 + Math.random() * 89000)),
        'JOIN #' + c.name.toLowerCase(),
      ])
        ws.send(l + '\r\n')
    }
    ws.onmessage = ({ data }) => {
      for (const line of data.trimEnd().split('\r\n')) {
        if (!ws) return
        const { cmd, tags: t, msg: m } = irc(line)
        if (cmd === 'PING') ws.send('PONG :tmi.twitch.tv\r\n')
        if (cmd === 'RECONNECT') return fail()
        if (cmd === 'NOTICE' && /authentication|unsuccessful|banned/i.test(m.text)) return fail(m.text)
        if (cmd === 'ROOMSTATE') {
          report('Connected')
          if (!loaded) {
            loaded = true
            emotes(t['room-id']).then((e) => {
              if (!closed) {
                c.emotes = e
                report('Connected')
              }
            })
          }
        }
        if (cmd === 'PRIVMSG')
          send({
            ...m,
            event: t.bits
              ? 'Cheer'
              : t['custom-reward-id'] && (!c.auth || c.auth.room !== c.auth.uid)
                ? 'Reward'
                : '',
            detail: t.bits ? t.bits + ' bits' : t['custom-reward-id'] ? 'Redeemed a reward' : '',
          })
        if (cmd === 'USERNOTICE') {
          const id = t['msg-id'] || ''
          send({
            ...m,
            event: id === 'raid' ? 'Raid' : id.includes('gift') ? 'Gift' : 'Subscription',
            detail: t['system-msg'] || id,
          })
        }
        if (cmd === 'CLEARMSG') remove({ remote: t['target-msg-id'] })
        if (cmd === 'CLEARCHAT')
          remove({ uid: t['target-user-id'], timeout: t['ban-duration'], all: !t['target-user-id'] })
      }
    }
    ws.onerror = ws.onclose = () => fail('Twitch chat unavailable. Try account access or the extension.')
    if (c.auth) {
      stopEvents = twitchEvents(c, send)
      const refresh = async () => {
        try {
          const s = (await api(c, 'streams?user_id=' + c.auth.room)).data[0]
          if (!closed) counts(s?.viewer_count || 0, s?.title, s?.game_name)
        } catch {}
      }
      refresh()
      stats = setInterval(refresh, 60000)
    }
  }
  let pageToken = '',
    lastStats = 0
  async function officialYouTube() {
    if (!c.chatId || Date.now() - lastStats > 90000) {
      if (!c.video) {
        const page = await channelPage(c.name).catch(() => '')
        if (closed) return
        const { id, live } = broadcast(page)
        if (!c.chatId || (id && live && id !== c.liveId)) {
          delete c.chatId
          c.liveId = id
          pageToken = ''
        }
        if (!c.liveId) {
          const owner = (await api(c, 'channels?part=id&forHandle=' + enc(c.name))).items[0]?.id
          if (closed) return
          if (owner === c.auth?.uid || c.name === c.auth?.uid) {
            const active = (
              await api(c, 'liveBroadcasts?part=id&broadcastStatus=active&broadcastType=all')
            ).items[0]?.id
            if (closed) return
            c.liveId = active
          }
        }
      }
      if (closed) return
      const v = await youtubeStats(c, () => !closed)
      if (closed) return
      counts(v.viewers, v.title)
      lastStats = Date.now()
    }
    const r = await api(
      c,
      'liveChat/messages?part=snippet,authorDetails&liveChatId=' +
        enc(c.chatId) +
        (pageToken ? '&pageToken=' + enc(pageToken) : ''),
    )
    if (closed) return
    if (r.offlineAt) throw Error('Stream ended')
    if (!loaded || c.status !== 'Connected') report('Connected', 'YouTube Data API')
    loaded = true
    for (const m of r.items) {
      const s = m.snippet,
        u = m.authorDetails
      if (s.messageDeletedDetails) {
        remove({ remote: s.messageDeletedDetails.deletedMessageId })
        continue
      }
      if (s.userBannedDetails) {
        remove({
          uid: s.userBannedDetails.bannedUserDetails.channelId,
          timeout: s.userBannedDetails.banDurationSeconds,
        })
        continue
      }
      if (!u || !s.displayMessage || s.type === 'pollEvent') continue
      const fee = s.superChatDetails || s.superStickerDetails
      const event = fee
        ? 'Super Chat'
        : /gift/i.test(s.type)
          ? 'Gift'
          : /sponsor|member/i.test(s.type)
            ? 'Subscription'
            : ''
      send({
        name: u.displayName,
        uid: u.channelId,
        avatar: u.profileImageUrl,
        role: u.isChatModerator ? 'Mod' : u.isChatOwner ? 'Host' : u.isChatSponsor ? 'Sub' : '',
        remote: m.id,
        text: s.displayMessage,
        event,
        detail: fee?.amountDisplayString || event,
        amount: fee ? Number(fee.amountMicros) / 1e6 : undefined,
        currency: fee?.currency,
        sourceTime: Date.parse(s.publishedAt),
      })
    }
    pageToken = r.nextPageToken || ''
    retry = setTimeout(
      () => {
        retry = null
        start()
      },
      Math.max(5000, r.pollingIntervalMillis || 5000),
    )
  }
  async function youtube(prefetched) {
    if (c.auth) {
      try {
        await officialYouTube()
      } catch {
        if (closed) return
        delete c.chatId
        pageToken = ''
        fail('Waiting for a broadcast. Check YouTube permissions and API quota.')
      }
      return
    }
    let current
    let firstPoll = true
    const client = (yt = new YTLiveChat({
      requestFrequency: 3000,
      fetchImplementation: async (url, opts) => {
        if (opts.method !== 'GET') {
          const response = await fetch(url, {
            ...opts, signal: AbortSignal.any([opts.signal, AbortSignal.timeout(20000)]),
          })
          if (!firstPoll || !response.ok) return response
          firstPoll = false
          const feed = await selectLiveChat(response, url, opts)
          if (client === yt) {
            report('Connected', current.scheduled && !c.video ? 'Scheduled chat · Watching for a live broadcast' : '')
            if (!c.video) discovery = setTimeout(checkBroadcast, current.live ? 120000 : 30000)
          }
          return feed
        }
        const r = prefetched ? new Response(prefetched) : await fetch(url, {
          ...opts, headers: { ...opts.headers, 'accept-language': 'en-US' },
          signal: AbortSignal.any([opts.signal, AbortSignal.timeout(15000)]),
        })
        prefetched = null
        if (!r.ok) return r
        const html = await r.text()
        current = broadcast(html)
        const id = c.video || current.id
        if (!id || (current.id && current.id !== id)) throw Error('No matching broadcast')
        const continuation = chatContinuation(html)
        if (!continuation) throw Error('No live chat continuation')
        return new Response(JSON.stringify({ videoId: id, continuation }) + html)
      },
    }))
    // An upcoming stream can keep returning valid chat indefinitely while the
    // channel goes live on another video. Check without dropping a working feed.
    async function checkBroadcast() {
      const html = await channelPage(c.name).catch(() => '')
      if (yt !== client) return
      const next = broadcast(html)
      if (next.id && next.live && next.id !== c.liveId && chatContinuation(html)) {
        stop()
        delete c.liveId
        report('Connecting', 'Switching to the live broadcast')
        return youtube(html).catch(() => fail('Waiting for YouTube chat'))
      }
      if (next.id === c.liveId && next.live && !current.live) {
        current = next
        report('Connected')
      }
      discovery = setTimeout(checkBroadcast, current.live ? 120000 : 30000)
    }
    client.on('initialPageLoaded', ({ liveId }) => {
      if (client !== yt) return
      c.liveId = liveId
    })
    client.on('chatStopped', () => {
      if (client === yt) fail('Waiting for the next live stream')
    })
    client.on('errorOccurred', () => {
      if (client === yt) fail('No accessible live chat yet')
    })
    client.on('rawActionReceived', ({ rawAction: a }) => {
      if (client !== yt) return
      const id = a?.markChatItemAsDeletedAction?.targetItemId
      if (id) remove({ remote: id })
    })
    client.on('chatReceived', ({ chatItem: m }) => {
      if (client !== yt || m.isTicker) return
      const images = {}
      const text = m.message
        .map((p) => {
          if (p.type === 'text') return p.text
          const key = p.alt || p.emojiText || ':emote:'
          if (p.url) images[key] = p.url
          return ' ' + key + ' '
        })
        .join('')
      const s = m.superchat,
        mem = m.membershipDetails
      send({
        sourceTime: m.timestamp?.getTime?.(),
        remote: m.id,
        name: m.author.name,
        uid: m.author.channelId,
        avatar: m.author.thumbnail?.url,
        role: m.isModerator ? 'Mod' : m.isOwner ? 'Host' : m.author.badge ? 'Sub' : '',
        text,
        images,
        event: s ? 'Super Chat' : mem?.giftCount ? 'Gift' : m.isMembership ? 'Subscription' : '',
        detail: s?.amountString || mem?.headerPrimaryText || 'New member',
        amount: s?.amountValue,
        currency: s?.currency,
      })
    })
    await client.start(
      c.video
        ? { liveId: c.video }
        : /^UC[\w-]{22}$/.test(c.name)
          ? { channelId: c.name }
          : { handle: '@' + c.name },
    )
    if (closed || yt !== client) client.stop()
  }
  let kickChannelId,
    kickChecked = 0
  async function kick() {
    if (!kickChannelId || Date.now() - kickChecked > 60000) {
      const info = await json('https://kick.com/api/v2/channels/' + enc(c.name.toLowerCase()))
      if (closed) return
      // The history endpoint and its chat_id field use the channel ID.
      // chatroom.id can return an empty list or a different channel.
      kickChannelId = info.id
      if (!/^\d+$/.test(String(kickChannelId))) throw Error('Channel unavailable')
      kickChecked = Date.now()
      counts(info.livestream?.viewer_count || 0, info.livestream?.session_title)
    }
    const { data } = await json('https://web.kick.com/api/v1/chat/' + kickChannelId + '/history')
    if (closed) return
    if (!Array.isArray(data?.messages)) throw Error('Chat unavailable')
    if (!loaded || c.status !== 'Connected') report('Connected', 'Public chat · checks every 5 seconds')
    loaded = true
    for (const m of data.messages.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))) {
      if (m.chat_id != null && String(m.chat_id) !== String(kickChannelId)) continue
      if (!m.sender?.username || !m.content || !m.id || seen.has(m.id)) continue
      seen.add(m.id)
      const images = {}
      const text = m.content.replace(/\[emote:(\d+):([^\]]+)\]/g, (_, id, name) => {
        images[name] = 'https://files.kick.com/emotes/' + id + '/fullsize'
        return ' ' + name + ' '
      })
      send({
        name: m.sender.username,
        uid: String(m.user_id || m.sender.id),
        color: m.sender.identity?.color,
        role: m.sender.identity?.badges?.some((b) => b.type === 'moderator') ? 'Mod' : '',
        remote: m.id,
        text,
        images,
        sourceTime: Date.parse(m.created_at),
      })
    }
    if (seen.size > 1000) seen = new Set([...seen].slice(-500))
    retry = setTimeout(() => {
      retry = null
      start()
    }, 5000)
  }
  async function rumble() {
    const r = await json(c.auth.token)
    if (closed) return
    const live = r.livestreams.filter((s) => s.is_live)
    counts(
      live.reduce((n, s) => n + s.watching_now, 0),
      live[0]?.title,
    )
    report(live.length ? 'Connected' : 'Waiting')
    function once(m, event = '', detail = '') {
      const remote = JSON.stringify([
        m.username || m.purchased_by,
        m.created_on || m.subscribed_on || m.followed_on,
        m.text,
        event,
        m.total_gifts,
      ])
      if (seen.has(remote)) return
      seen.add(remote)
      if (event && !loaded) return
      send({
        name: m.username || m.purchased_by,
        remote,
        text: m.text || '',
        event,
        detail,
        amount: m.amount_dollars,
        currency: 'USD',
      })
    }
    for (const s of live) {
      for (const m of [...(s.chat?.recent_messages || [])].reverse()) once(m)
      for (const m of s.chat?.recent_rants || []) once(m, 'Tip', '$' + m.amount_dollars)
    }
    for (const m of r.followers?.recent_followers || []) once(m, 'Follow', 'Followed')
    for (const m of r.subscribers?.recent_subscribers || []) once(m, 'Subscription', 'Subscribed')
    for (const m of r.gifted_subs?.recent_gifted_subs || [])
      once(m, 'Gift', 'Gifted ' + m.total_gifts + ' subs')
    loaded = true
    if (seen.size > 5000) seen = new Set([...seen].slice(-2000))
    retry = setTimeout(() => {
      retry = null
      start()
    }, 10000)
  }
  async function start() {
    if (closed) return
    if (c.bridge)
      return report('Pair tab', 'Use the extension to connect a live chat tab')
    try {
      if (!loaded && c.status !== 'Connecting') report('Connecting')
      await { Twitch: twitch, YouTube: youtube, Kick: kick, Rumble: rumble }[c.platform]()
    } catch {
      fail('No accessible live chat. Retrying in 45s or connect a browser tab.')
    }
  }
  start()
  return () => {
    closed = true
    clearTimeout(retry)
    stop()
  }
}
async function youtubeStats(c, active = () => true) {
  if (!c.liveId && !c.video) throw Error('Waiting for a live broadcast')
  const id = c.video || c.liveId
  const v = (await api(c, 'videos?part=snippet,liveStreamingDetails&id=' + enc(id)))
    .items[0]
  if (!active() || id !== (c.video || c.liveId)) throw Error('The broadcast changed')
  if (!v?.liveStreamingDetails?.activeLiveChatId) throw Error('No active YouTube chat')
  c.chatId = v.liveStreamingDetails.activeLiveChatId
  return {
    viewers: Number(v.liveStreamingDetails.concurrentViewers || 0),
    title: v.snippet.title,
    snippet: v.snippet,
  }
}
export async function action(c, a) {
  const { uid, room } = c.auth || {}
  if (!uid) throw Error('Connect an account first')
  const { kind, text, remote, target, seconds, title, category, options, duration, poll } = a
  if (c.platform === 'Twitch') {
    const mod = 'broadcaster_id=' + room + '&moderator_id=' + uid
    if (kind === 'send') {
      const v = await api(c, 'chat/messages', 'POST', {
        broadcaster_id: room,
        sender_id: uid,
        message: text,
        reply_parent_message_id: remote || undefined,
      })
      if (!v.data[0].is_sent) throw Error(v.data[0].drop_reason?.message || 'Message rejected')
      return
    }
    if (kind === 'delete')
      return api(c, 'moderation/chat?' + mod + '&message_id=' + enc(remote), 'DELETE')
    if (kind === 'ban' || kind === 'timeout')
      return api(c, 'moderation/bans?' + mod, 'POST', {
        data: { user_id: String(target), duration: seconds || undefined },
      })
    if (kind === 'viewers')
      return (await api(c, 'chat/chatters?' + mod + '&first=1000')).data.map((x) => x.user_name)
    if (kind === 'profile') {
      const u = (await api(c, 'users?id=' + enc(target))).data[0]
      const f = await api(c, 'channels/followers?broadcaster_id=' + enc(target)).catch(() => ({}))
      return { created: u.created_at, followers: f.total, avatar: u.profile_image_url }
    }
    if (uid !== room) throw Error('Broadcaster access required')
    if (kind === 'stream') {
      const game = category ? (await api(c, 'games?name=' + enc(category))).data[0] : null
      if (category && !game) throw Error('Twitch category not found')
      return api(c, 'channels?broadcaster_id=' + room, 'PATCH', {
        title: title || undefined,
        game_id: game?.id,
      })
    }
    if (kind === 'poll')
      return (
        await api(c, 'polls', 'POST', {
          broadcaster_id: room,
          title,
          choices: options.map((title) => ({ title })),
          duration,
        })
      ).data[0].id
    if (kind === 'results' || kind === 'end') {
      const p = (
        kind === 'end'
          ? await api(c, 'polls', 'PATCH', { broadcaster_id: room, id: poll, status: 'TERMINATED' })
          : await api(c, 'polls?broadcaster_id=' + room + '&id=' + enc(poll))
      ).data[0]
      return p.choices.map((x) => x.votes)
    }
  }
  if (c.platform === 'Kick') {
    if (kind === 'send') {
      const v = await api(c, 'chat', 'POST', {
        broadcaster_user_id: room,
        content: text,
        type: 'user',
        reply_to_message_id: remote || undefined,
      })
      if (v.data?.is_sent === false) throw Error('Kick rejected this message')
      return
    }
    if (kind === 'delete') return api(c, 'chat/' + enc(remote), 'DELETE')
    if (kind === 'ban' || kind === 'timeout')
      return api(c, 'moderation/bans', 'POST', {
        broadcaster_user_id: room,
        user_id: Number(target),
        duration: seconds ? Math.ceil(seconds / 60) : undefined,
      })
    if (kind === 'stream') {
      if (uid !== room) throw Error('Broadcaster access required')
      const game = category
        ? (await api(c, 'categories?q=' + enc(category))).data.find(
            (g) => g.name.toLowerCase() === category.toLowerCase(),
          )
        : null
      if (category && !game) throw Error('Kick category not found')
      return api(c, 'channels', 'PATCH', { stream_title: title || undefined, category_id: game?.id })
    }
  }
  if (c.platform === 'YouTube') {
    if (kind === 'profile') {
      const u = (await api(c, 'channels?part=snippet,statistics&id=' + enc(target))).items[0]
      return {
        created: u.snippet.publishedAt,
        followers: u.statistics.subscriberCount,
        avatar: u.snippet.thumbnails.default.url,
      }
    }
    if (kind === 'stream') {
      const { snippet: s } = await youtubeStats(c)
      if (!title) throw Error('Enter a title for YouTube')
      if (s.channelId !== uid) throw Error('Owner access required')
      return api(c, 'videos?part=snippet', 'PUT', {
        id: c.liveId || c.video,
        snippet: {
          title,
          categoryId: s.categoryId,
          tags: s.tags,
          description: s.description,
          defaultLanguage: s.defaultLanguage,
          defaultAudioLanguage: s.defaultAudioLanguage,
        },
      })
    }
    if (!c.chatId) await youtubeStats(c)
    const liveChatId = c.chatId
    if (kind === 'send' || kind === 'poll') {
      const snippet =
        kind === 'send'
          ? { type: 'textMessageEvent', textMessageDetails: { messageText: text } }
          : {
              type: 'pollEvent',
              pollDetails: {
                metadata: {
                  questionText: title,
                  options: options.map((optionText) => ({ optionText })),
                },
              },
            }
      return (
        await api(c, 'liveChat/messages?part=snippet', 'POST', { snippet: { liveChatId, ...snippet } })
      ).id
    }
    if (kind === 'delete') return api(c, 'liveChat/messages?id=' + enc(remote), 'DELETE')
    if (kind === 'ban' || kind === 'timeout')
      return api(c, 'liveChat/bans?part=snippet', 'POST', {
        snippet: {
          liveChatId,
          type: seconds ? 'temporary' : 'permanent',
          banDurationSeconds: seconds || undefined,
          bannedUserDetails: { channelId: target },
        },
      })
    if (kind === 'results' || kind === 'end') {
      const p =
        kind === 'end'
          ? await api(
              c,
              'liveChat/messages/transition?id=' + enc(poll) + '&status=closed&part=snippet',
              'POST',
            )
          : (await api(c, 'liveChat/messages?part=snippet&liveChatId=' + enc(liveChatId))).activePollItem
      if (p?.id !== poll) throw Error('Poll unavailable')
      return p.snippet.pollDetails.metadata.options.map((x) => Number(x.tally || 0))
    }
  }
  throw Error('Action unavailable on this platform')
}
