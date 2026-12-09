import { CapacitorHttp } from '@capacitor/core'
import { isNativeApp } from './updater'

/**
 * 米游社扫码登录：拿到 App 级别的令牌（stoken），再换出 ltoken / cookie_token。
 * 网页 Cookie 拿不到原神战绩，App 令牌才有权限。
 */

const HOST = 'https://api-takumi.mihoyo.com'
const APP_ID = 'bll8iq97cem8'

let deviceKey = ''
function device(): string {
  if (deviceKey) return deviceKey
  try {
    const saved = localStorage.getItem('teyvat-team/device')
    deviceKey = saved || Array.from({ length: 32 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('')
    localStorage.setItem('teyvat-team/device', deviceKey)
  } catch {
    deviceKey = '0123456789abcdef0123456789abcdef'
  }
  return deviceKey
}

const BASE_HEADERS: Record<string, string> = {
  Accept: 'application/json',
  'Content-Type': 'application/json',
  'x-rpc-app_id': APP_ID,
  'x-rpc-client_type': '3',
  'x-rpc-device_id': '',
  'User-Agent': 'Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/99.0 Mobile Safari/537.36 miHoYoBBS/2.11.1',
}

async function call(
  path: string,
  method: 'GET' | 'POST',
  body?: unknown,
): Promise<{ retcode: number; message: string; data: Record<string, unknown> }> {
  if (!isNativeApp()) throw new Error('扫码登录需要 Android App（浏览器有跨域限制）')
  const headers = { ...BASE_HEADERS, 'x-rpc-device_id': device() }
  const res = await CapacitorHttp.request({
    url: `${HOST}${path}`,
    method,
    headers,
    data: body === undefined ? undefined : JSON.stringify(body),
    responseType: 'json',
    connectTimeout: 15000,
    readTimeout: 20000,
  })
  const payload = (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as {
    retcode?: number
    message?: string
    data?: Record<string, unknown>
  }
  return {
    retcode: payload?.retcode ?? -1,
    message: payload?.message ?? '',
    data: (payload?.data ?? {}) as Record<string, unknown>,
  }
}

export interface QrSession {
  ticket: string
  url: string
  /** app = App 档令牌（会给 stoken）；web = 网页档 */
  scope: 'app' | 'web'
}

/** 第一步：申请一个登录二维码。先试 App 档，失败再退回网页档 */
export async function createQrLogin(): Promise<QrSession> {
  let lastError = ''
  for (const scope of ['app', 'web'] as const) {
    try {
      const res = await call(`/account/ma-cn-passport/${scope}/createQRLogin`, 'POST', {})
      const url = String(res.data?.url ?? '')
      const ticket = String(res.data?.ticket ?? '')
      if (res.retcode === 0 && url && ticket) return { ticket, url, scope }
      lastError = `${scope}：${res.message || res.retcode}`
    } catch (e) {
      lastError = `${scope}：${(e as Error).message}`
    }
  }
  throw new Error(`申请二维码失败（${lastError}）`)
}

export type QrStatus = 'waiting' | 'scanned' | 'confirmed'

/** cookie 里有没有 App 档令牌 */
export function hasStoken(cookie: string): boolean {
  return /(?:^|;\s*)stoken=/.test(cookie)
}

/** 第二步：轮询扫码状态；confirmed 时返回换好的 cookie */
export async function pollQrLogin(
  session: QrSession,
): Promise<{ status: QrStatus; cookie?: string }> {
  const res = await call(
    `/account/ma-cn-passport/${session.scope}/queryQRLoginStatus?ticket=${encodeURIComponent(session.ticket)}`,
    'GET',
  )
  const raw = String(res.data?.status ?? '')
  const list = (res.data?.cookies ?? []) as { name?: string; value?: string }[]

  if (raw === 'Confirmed' || list.length > 0) {
    const cookie = await buildCookie(list)
    if (!cookie) throw new Error('登录成功但没换到可用令牌')
    return { status: 'confirmed', cookie }
  }
  if (raw === 'Scanned' || raw === 'AppScan') return { status: 'scanned' }
  return { status: 'waiting' }
}

async function buildCookie(list: { name?: string; value?: string }[]): Promise<string> {
  const map = new Map<string, string>()
  for (const item of list) {
    if (item?.name && item?.value) map.set(item.name, item.value)
  }
  const uid = map.get('ltuid') ?? map.get('account_id') ?? ''
  if (!uid) return ''

  const stoken = map.get('stoken') ?? ''
  // 用 stoken 换 ltoken 与 cookie_token
  if (stoken) {
    try {
      const ltokenRes = await call(
        `/auth/api/getLTokenBySToken?stoken=${encodeURIComponent(stoken)}&uid=${uid}`,
        'GET',
      )
      const ltoken = String(ltokenRes.data?.ltoken ?? '')
      if (ltoken) map.set('ltoken', ltoken)
    } catch {
      // 忽略
    }
    try {
      const infoRes = await call(
        `/account/auth/api/getCookieAccountInfoBySToken?stoken=${encodeURIComponent(stoken)}&uid=${uid}`,
        'GET',
      )
      const cookieToken = String(infoRes.data?.cookie_token ?? '')
      const accountId = String(infoRes.data?.account_id ?? '')
      if (cookieToken) map.set('cookie_token', cookieToken)
      if (accountId) map.set('account_id', accountId)
    } catch {
      // 忽略
    }
  }

  if (!map.has('ltuid')) map.set('ltuid', uid)
  if (!map.has('account_id')) map.set('account_id', uid)
  return [...map.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
}
