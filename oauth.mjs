import { randomBytes, createHash } from 'node:crypto'
import { authorize, json } from './providers.mjs'
const services = {
  Twitch: [
    'https://id.twitch.tv/oauth2/authorize',
    'https://id.twitch.tv/oauth2/token',
    'chat:read chat:edit user:write:chat moderator:read:chatters moderator:read:followers channel:read:redemptions moderator:manage:chat_messages moderator:manage:banned_users channel:manage:broadcast channel:manage:polls',
  ],
  Kick: [
    'https://id.kick.com/oauth/authorize',
    'https://id.kick.com/oauth/token',
    'user:read channel:read chat:write channel:write moderation:ban moderation:chat_message:manage',
  ],
  YouTube: [
    'https://accounts.google.com/o/oauth2/v2/auth',
    'https://oauth2.googleapis.com/token',
    'https://www.googleapis.com/auth/youtube.force-ssl',
  ],
}
const pending = new Map(),
  renewals = new WeakMap()
const secret = () => randomBytes(36).toString('base64url')
export function begin(c, client, clientSecret, port) {
  const platform = c.platform,
    service = services[platform]
  if (!service || !client?.trim() || !clientSecret?.trim())
    throw Error('Enter a client ID and client secret')
  const state = secret(),
    verifier = secret(),
    redirect_uri = 'http://localhost:' + port + '/oauth'
  const params = new URLSearchParams({
    client_id: client.trim(),
    redirect_uri,
    response_type: 'code',
    scope: service[2],
    state,
  })
  if (platform !== 'Twitch') {
    params.set('code_challenge', createHash('sha256').update(verifier).digest('base64url'))
    params.set('code_challenge_method', 'S256')
  }
  if (platform === 'YouTube') {
    params.set('access_type', 'offline')
    params.set('prompt', 'consent')
  }
  pending.set(state, {
    c,
    redirect_uri,
    verifier,
    client: client.trim(),
    clientSecret: clientSecret.trim(),
  })
  setTimeout(() => pending.delete(state), 600000).unref()
  return service[0] + '?' + params
}
export function revokeLocal(c) {
  clearTimeout(renewals.get(c))
  for (const [k, v] of pending) if (v.c === c) pending.delete(k)
  delete c.auth
}
async function exchange(p, fields) {
  const { c, client, clientSecret } = p
  const body = new URLSearchParams({ client_id: client, client_secret: clientSecret, ...fields })
  return json(services[c.platform][1], { method: 'POST', body })
}
export async function finish(params, channels, connected) {
  const state = params.get('state'),
    p = pending.get(state)
  if (!p || !channels.includes(p.c)) throw Error('Expired request')
  pending.delete(state)
  const { c, redirect_uri, verifier, client } = p
  const code = params.get('code')
  if (!code) throw Error('Not authorized')
  const tokens = await exchange(p, {
    code,
    redirect_uri,
    grant_type: 'authorization_code',
    ...(c.platform === 'Twitch' ? {} : { code_verifier: verifier }),
  })
  if (!tokens.access_token) throw Error('No token')
  const auth = await authorize(c, { client, token: tokens.access_token })
  if (!channels.includes(c)) throw Error('Channel removed')
  revokeLocal(c)
  c.auth = auth
  c.bridge = false
  connected(c)
  function schedule(t) {
    if (!t.refresh_token || !t.expires_in) return
    renewals.set(
      c,
      setTimeout(
        async () => {
          if (c.auth !== auth) return
          try {
            const v = await exchange(p, { grant_type: 'refresh_token', refresh_token: t.refresh_token })
            if (c.auth !== auth || !v.access_token) return
            auth.token = v.access_token
            schedule({ ...v, refresh_token: v.refresh_token || t.refresh_token })
          } catch {
            /* The provider will request a new sign-in on expiry. */
          }
        },
        Math.max(60, t.expires_in - 120) * 1000,
      ).unref(),
    )
  }
  schedule(tokens)
}
