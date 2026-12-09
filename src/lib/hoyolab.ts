import { CapacitorHttp, registerPlugin } from '@capacitor/core'
import { md5 } from 'js-md5'
import { isNativeApp } from './updater'

/**
 * 米游社（原神战绩）接口封装。
 *
 * 注意：
 * - 这些是社区逆向出来的接口，米哈游随时可能改；出错时把 retcode/message 原样显示出来方便排查。
 * - 浏览器里会被同源策略拦掉，所以走 Capacitor 的原生 HTTP（Android 上无 CORS）。
 * - 只读取你自己的账号数据，cookie 只存在本机。
 */

const RECORD_HOST = 'https://api-takumi-record.mihoyo.com'
const PASSAPI_HOST = 'https://api-takumi.mihoyo.com'
const SALT = 'xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs'
const APP_VERSION = '2.11.1'
const CLIENT_TYPE = '5'

export const SERVERS: Record<string, string> = {
  cn_gf01: '天空岛',
  cn_qd01: '世界树',
  os_usa: '美服',
  os_euro: '欧服',
  os_asia: '亚服',
  os_cht: '港澳台服',
}

/** 从 UID 猜服务器（国服 1/2/3 开头是天空岛，5 开头是世界树） */
export function serverFromUid(uid: string): string {
  const head = uid.trim().charAt(0)
  if (head === '5') return 'cn_qd01'
  if (head === '1' || head === '2' || head === '3') return 'cn_gf01'
  return 'cn_gf01'
}

function randomDeviceId(): string {
  const hex = '0123456789abcdef'
  let out = ''
  for (let i = 0; i < 32; i++) out += hex[Math.floor(Math.random() * 16)]
  return out
}

export function deviceId(): string {
  const KEY = 'teyvat-team/device'
  try {
    const saved = localStorage.getItem(KEY)
    if (saved) return saved
    const id = randomDeviceId()
    localStorage.setItem(KEY, id)
    return id
  } catch {
    return randomDeviceId()
  }
}

/** 米游社 web/app 的 DS 签名（v2） */
function sign(query: string, body: string): string {
  const t = Math.floor(Date.now() / 1000)
  const r = Math.floor(Math.random() * 900000 + 100000)
  const check = md5(`salt=${SALT}&t=${t}&r=${r}&b=${body}&q=${query}`)
  return `${t},${r},${check}`
}

interface ApiResult<T> {
  retcode: number
  message: string
  data: T
}

async function request<T>(
  url: string,
  cookie: string,
  init: { method?: 'GET' | 'POST'; body?: unknown } = {},
): Promise<T> {
  const urlObj = new URL(url)
  const query = urlObj.search.replace(/^\?/, '')
  const bodyText = init.body ? JSON.stringify(init.body) : ''

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'x-rpc-app_version': APP_VERSION,
    'x-rpc-client_type': CLIENT_TYPE,
    'x-rpc-language': 'zh-cn',
    'x-rpc-device_id': deviceId(),
    'x-rpc-page': 'v1.9.0_#/ys',
    'x-rpc-signgame': 'hk4e',
    'User-Agent': `Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/99.0 Mobile Safari/537.36 miHoYoBBS/${APP_VERSION}`,
    Cookie: cookie,
    DS: sign(query, bodyText),
  }

  if (!isNativeApp()) {
    throw new Error('网页版受浏览器跨域限制，请用 Android App 登录米游社')
  }

  const res = await CapacitorHttp.request({
    url,
    method: init.method ?? 'GET',
    headers,
    // 传字符串，保证发出去的字节和 DS 里算的完全一致
    data: bodyText || undefined,
    responseType: 'json',
    connectTimeout: 15000,
    readTimeout: 20000,
  })

  const payload = (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as ApiResult<T>
  if (!payload || typeof payload !== 'object') {
    throw new Error(`接口返回异常（HTTP ${res.status}）`)
  }
  if (payload.retcode !== 0) {
    throw new Error(`${payload.message || '请求失败'}（retcode ${payload.retcode}）`)
  }
  return payload.data
}

interface LoginBridge {
  login(): Promise<{ cookie: string }>
}

const LoginPlugin = registerPlugin<LoginBridge>('MiyousheLogin')

/** 打开 App 内置的米游社登录页，用户登录后返回 Cookie */
export async function loginWithMiyoushe(): Promise<string> {
  if (!isNativeApp()) throw new Error('登录功能只能在 Android App 里使用')
  const res = await LoginPlugin.login()
  if (!res?.cookie) throw new Error('没有读到登录信息')
  return res.cookie
}

export interface ProbeResult {
  label: string
  status: number
  retcode: number | null
  message: string
}

/** 原样发一次请求，不抛错，用于排障 */
async function probe(
  label: string,
  url: string,
  cookie: string,
  extraHeaders: Record<string, string> = {},
): Promise<ProbeResult> {
  const query = new URL(url).search.replace(/^\?/, '')
  try {
    const res = await CapacitorHttp.request({
      url,
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'x-rpc-app_version': APP_VERSION,
        'x-rpc-client_type': CLIENT_TYPE,
        'x-rpc-language': 'zh-cn',
        'x-rpc-device_id': deviceId(),
        'x-rpc-page': 'v1.9.0_#/ys',
        Cookie: cookie,
        DS: sign(query, ''),
        ...extraHeaders,
      },
      responseType: 'json',
      connectTimeout: 15000,
      readTimeout: 20000,
    })
    const data = (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as {
      retcode?: number
      message?: string
    }
    return {
      label,
      status: res.status,
      retcode: typeof data?.retcode === 'number' ? data.retcode : null,
      message: String(data?.message ?? ''),
    }
  } catch (e) {
    return { label, status: 0, retcode: null, message: (e as Error).message }
  }
}

async function probePost(
  label: string,
  url: string,
  cookie: string,
  body: unknown,
  options: { rawObject?: boolean; appVersion?: string } = {},
): Promise<ProbeResult> {
  const bodyText = JSON.stringify(body)
  try {
    const res = await CapacitorHttp.request({
      url,
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'x-rpc-app_version': options.appVersion ?? APP_VERSION,
        'x-rpc-client_type': CLIENT_TYPE,
        'x-rpc-language': 'zh-cn',
        'x-rpc-device_id': deviceId(),
        'x-rpc-page': 'v1.9.0_#/ys',
        Cookie: cookie,
        DS: sign('', bodyText),
      },
      // 两种发送方式都试：有些 HTTP 实现会把字符串再序列化一次
      data: options.rawObject ? body : bodyText,
      responseType: 'json',
      connectTimeout: 15000,
      readTimeout: 20000,
    })
    const data = (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as {
      retcode?: number
      message?: string
    }
    return {
      label,
      status: res.status,
      retcode: typeof data?.retcode === 'number' ? data.retcode : null,
      message: String(data?.message ?? ''),
    }
  } catch (e) {
    return { label, status: 0, retcode: null, message: (e as Error).message }
  }
}

/** 依次打几个接口，把 retcode 列出来，方便定位是哪一层出的问题 */
export async function diagnose(cookie: string, uid: string, server: string): Promise<ProbeResult[]> {
  const list: ProbeResult[] = []
  list.push(
    await probe(
      '角色绑定列表',
      `${PASSAPI_HOST}/binding/api/getUserGameRolesByCookie?game_biz=hk4e_cn`,
      cookie,
    ),
  )
  list.push(
    await probe('战绩总览 index', `${RECORD_HOST}/game_record/app/genshin/api/index?server=${server}&role_id=${uid}`, cookie),
  )
  list.push(
    await probe('玩家名片 card', `${RECORD_HOST}/game_record/card/wapi/getGameRecordCard?uid=${uid}`, cookie),
  )
  list.push(
    await probe(
      '总览（带 Referer）',
      `${RECORD_HOST}/game_record/app/genshin/api/index?server=${server}&role_id=${uid}`,
      cookie,
      { Referer: 'https://webstatic.mihoyo.com/', Origin: 'https://webstatic.mihoyo.com' },
    ),
  )
  list.push(
    await probe('深境螺旋 spiralAbyss', `${RECORD_HOST}/game_record/app/genshin/api/spiralAbyss?schedule_type=1&server=${server}&role_id=${uid}`, cookie),
  )
  const characterUrl = `${RECORD_HOST}/game_record/app/genshin/api/character`
  const characterBody = { character_ids: [10000002], role_id: uid, server }
  list.push(
    await probePost('完整角色列表 character/list', `${RECORD_HOST}/game_record/app/genshin/api/character/list`, cookie, {
      role_id: uid,
      server,
    }),
  )
  list.push(await probePost('角色详情 character', characterUrl, cookie, characterBody))
  list.push(
    await probePost('角色详情（body 传对象）', characterUrl, cookie, characterBody, { rawObject: true }),
  )
  list.push(
    await probe('总览 v2.71.1', `${RECORD_HOST}/game_record/app/genshin/api/index?server=${server}&role_id=${uid}`, cookie, {
      'x-rpc-app_version': '2.71.1',
    }),
  )
  list.push(
    await probePost('角色详情 v2.71.1', characterUrl, cookie, characterBody, { appVersion: '2.71.1' }),
  )
  return list
}

/**
 * 网页登录拿到的多是 _v2 令牌，而原神战绩接口历史上要 cookie_token + account_id。
 * 如果 cookie 里有 login_ticket，就用它换一组完整令牌补进去。
 */
export async function upgradeCookie(cookie: string): Promise<string> {
  const ticket = /(?:^|;\s*)login_ticket=([^;]+)/.exec(cookie)?.[1]
  if (!ticket) return cookie
  const uid = /(?:^|;\s*)(?:ltuid_v2|ltuid|account_id_v2|account_id)=([^;]+)/.exec(cookie)?.[1] ?? ''
  if (!uid) return cookie

  const merged = new Map<string, string>()
  for (const part of cookie.split(';')) {
    const item = part.trim()
    const eq = item.indexOf('=')
    if (eq > 0) merged.set(item.slice(0, eq), item.slice(eq + 1))
  }

  let added = false
  for (const tokenType of [3, 4]) {
    try {
      const res = await CapacitorHttp.request({
        url: `${PASSAPI_HOST}/auth/api/getMultiTokenByLoginTicket`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'okhttp/4.8.0',
        },
        data: JSON.stringify({ login_ticket: ticket, uid, token_types: tokenType }),
        responseType: 'json',
        connectTimeout: 15000,
        readTimeout: 20000,
      })
      const payload = (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as {
        retcode?: number
        data?: { list?: { name: string; token: string }[] }
      }
      for (const item of payload?.data?.list ?? []) {
        if (item?.name && item?.token) {
          merged.set(item.name, item.token)
          added = true
        }
      }
    } catch {
      // 换不到就算了，继续用原来的 cookie
    }
  }
  if (!added) return cookie

  // uid 兜底补上旧字段
  if (!merged.has('ltuid')) merged.set('ltuid', uid)
  if (!merged.has('account_id')) merged.set('account_id', uid)

  return [...merged.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
}

/**
 * 如果 cookie 里带了 stoken，就用它换出 ltoken / cookie_token（App 档令牌）。
 * stoken 是 App 级凭证，换出来的令牌才有权读原神战绩。
 */
export async function upgradeFromStoken(cookie: string): Promise<string> {
  const stoken = /(?:^|;\s*)stoken=([^;]+)/.exec(cookie)?.[1]
  if (!stoken) return cookie
  const uid = /(?:^|;\s*)(?:ltuid_v2|ltuid|account_id_v2|account_id)=([^;]+)/.exec(cookie)?.[1] ?? ''
  if (!uid) return cookie

  const map = new Map<string, string>()
  for (const part of cookie.split(';')) {
    const item = part.trim()
    const eq = item.indexOf('=')
    if (eq > 0) map.set(item.slice(0, eq), item.slice(eq + 1))
  }

  const fetchAuth = async (path: string): Promise<Record<string, unknown>> => {
    const res = await CapacitorHttp.request({
      url: `${PASSAPI_HOST}${path}`,
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': 'okhttp/4.8.0' },
      responseType: 'json',
      connectTimeout: 15000,
      readTimeout: 20000,
    })
    const payload = (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as {
      retcode?: number
      message?: string
      data?: Record<string, unknown>
    }
    if (payload?.retcode !== 0) {
      throw new Error(payload?.message || `换令牌失败（${payload?.retcode ?? '?'}）`)
    }
    return payload.data ?? {}
  }

  const info = await fetchAuth(
    `/account/auth/api/getCookieAccountInfoBySToken?stoken=${encodeURIComponent(stoken)}&uid=${uid}`,
  )
  if (info.cookie_token) map.set('cookie_token', String(info.cookie_token))
  if (info.account_id) map.set('account_id', String(info.account_id))

  const lt = await fetchAuth(
    `/auth/api/getLTokenBySToken?stoken=${encodeURIComponent(stoken)}&uid=${uid}`,
  )
  if (lt.ltoken) map.set('ltoken', String(lt.ltoken))

  if (!map.has('ltuid')) map.set('ltuid', uid)
  return [...map.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
}

export interface GameRole {
  game_uid: string
  region: string
  nickname: string
  level: number
}

/** 用 cookie 列出绑定的原神角色 */
export async function fetchRoles(cookie: string): Promise<GameRole[]> {
  const data = await request<{ list: GameRole[] }>(
    `${PASSAPI_HOST}/binding/api/getUserGameRolesByCookie?game_biz=hk4e_cn`,
    cookie,
  )
  return data.list ?? []
}

export interface AvatarSummary {
  id: number
  level: number
  rarity: number
  actived_constellation_num?: number
  fetter?: number
  image?: string
  element?: string
}

export interface PlayerOverview {
  avatars: AvatarSummary[]
  stats?: { active_day_number?: number; achievement_number?: number }
  role?: { nickname?: string; level?: number }
}

/** 角色展柜 / 概览 */
export async function fetchOverview(cookie: string, uid: string, server: string): Promise<PlayerOverview> {
  return request<PlayerOverview>(
    `${RECORD_HOST}/game_record/app/genshin/api/index?server=${server}&role_id=${uid}`,
    cookie,
  )
}

function normalizeAvatar(raw: Record<string, unknown>): AvatarSummary {
  const num = (v: unknown, fallback = 0) => {
    const n = Number(v)
    return Number.isFinite(n) ? n : fallback
  }
  return {
    id: num(raw.id ?? raw.avatar_id ?? raw.avatarId),
    level: num(raw.level ?? raw.avatar_level ?? raw.promote_level),
    rarity: num(raw.rarity ?? raw.rank, 5),
    actived_constellation_num: num(raw.actived_constellation_num ?? raw.constellation),
    fetter: num(raw.fetter ?? raw.fetter_level),
    image: typeof raw.image === 'string' ? raw.image : undefined,
  }
}

function pickAvatars(data: unknown): AvatarSummary[] {
  const arr = Array.isArray(data)
    ? data
    : data && typeof data === 'object'
      ? (['list', 'avatars', 'avatar_list', 'items']
          .map((key) => (data as Record<string, unknown>)[key])
          .find((value) => Array.isArray(value)) as unknown[] | undefined)
      : undefined
  if (!arr) return []
  return arr
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map(normalizeAvatar)
    .filter((a) => a.id > 0)
}

/**
 * 完整角色列表（这是米游社 App「我的角色」用的接口，能拿到账号里所有角色）。
 * POST + role_id/server。
 */
export async function fetchCharacterList(
  cookie: string,
  uid: string,
  server: string,
): Promise<AvatarSummary[]> {
  const data = await request<unknown>(
    `${RECORD_HOST}/game_record/app/genshin/api/character/list`,
    cookie,
    { method: 'POST', body: { role_id: uid, server } },
  )
  return pickAvatars(data)
}

export interface ReliquaryProp {
  appendPropId: string
  statValue: number
  /** 这条副词条强化了几次（GOOD 的 rolls 长度） */
  rolls?: number
  /** 原始 key（GOOD 写法，用于面板计算） */
  key?: string
}

export interface Reliquary {
  id?: number
  name: string
  level: number
  rarity: number
  pos: number
  mainPropId?: string
  appendPropIdList?: ReliquaryProp[]
  setName?: string
  icon?: string
  /** 暴击价值与评级（导入数据时算好） */
  cv?: number
  grade?: string
  /** 套装 key（GOOD 写法）与主词条信息 */
  setKey?: string
  mainKey?: string
}

export interface Weapon {
  name: string
  level: number
  rarity: number
  /** GOOD 的武器 key（图标与白值） */
  key?: string
  /** 武器突破等级（0~6） */
  ascension?: number
  affixLevel?: number
  promoteLevel?: number
  icon?: string
}

export interface CharacterDetail extends AvatarSummary {
  name: string
  /** 突破等级（GOOD 的 ascension，0~6） */
  ascension?: number
  /** 立绘资源名（UI_Gacha_AvatarImg_xxx） */
  splash?: string
  weapon?: Weapon
  reliquaries?: Reliquary[]
  skillLevelMap?: Record<string, number>
  fight_props?: Record<string, number>
  base_props?: Record<string, number>
}

/** 角色详细数据（武器 / 圣遗物 / 天赋 / 属性） */
export async function fetchCharacterDetails(
  cookie: string,
  uid: string,
  server: string,
  ids: number[],
): Promise<CharacterDetail[]> {
  if (ids.length === 0) return []
  const data = await request<{ avatars: CharacterDetail[] }>(
    `${RECORD_HOST}/game_record/app/genshin/api/character`,
    cookie,
    { method: 'POST', body: { character_ids: ids, role_id: uid, server } },
  )
  return data.avatars ?? []
}
