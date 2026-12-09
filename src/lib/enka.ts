import { CapacitorHttp } from '@capacitor/core'
import type { CharacterDetail, Reliquary, Weapon } from './hoyolab'
import { isNativeApp } from './updater'

/**
 * Enka.Network 公开接口：按 UID 读取玩家「角色展柜」里的角色，
 * 带武器、圣遗物、命座、天赋，不需要登录、不需要 Cookie。
 * 局限：只能读到游戏内展柜里的角色（最多 8 个）。
 */

const ENKA_API = 'https://enka.network/api/uid'

let locCache: Record<string, string> | null = null

async function loadLoc(): Promise<Record<string, string>> {
  if (locCache) return locCache
  try {
    const res = await fetch('./loc.json')
    const all = (await res.json()) as Record<string, Record<string, string>>
    locCache = all['zh-cn'] ?? {}
  } catch {
    locCache = {}
  }
  return locCache
}

interface EnkaProp {
  propType: string
  val: number
}

interface EnkaEquip {
  itemId: number
  flat?: {
    itemType?: string
    nameTextMapHash?: number | string
    setNameTextMapHash?: number | string
    rankLevel?: number
    reliquarySubstats?: { appendPropId: string; statValue: number }[]
    reliquaryMainstat?: { mainPropId: string; statValue: number }
  }
  weapon?: { level: number; affixMap?: Record<string, number>; promoteLevel?: number }
  reliquary?: { level: number; mainPropId: string }
}

interface EnkaAvatar {
  avatarId: number
  propList?: EnkaProp[]
  /** Enka 用 propMap 存等级等，4001 = 等级 */
  propMap?: Record<string, { ival?: string; val?: string }>
  talentIdList?: number[]
  skillLevelMap?: Record<string, number>
  fetterInfo?: { expLevel: number }
  equipList?: EnkaEquip[]
}

interface EnkaResponse {
  playerInfo?: { nickname?: string; level?: number }
  avatarInfoList?: EnkaAvatar[]
  ttl?: number
}

export interface PlayerSummary {
  nickname: string
  level: number
}

export interface EnkaResult {
  player: PlayerSummary
  characters: CharacterDetail[]
}

const FIGHT_PROP_LEVEL = '4001'

function propValue(a: EnkaAvatar, type: string): number {
  const fromMap = a.propMap?.[type]
  if (fromMap) return Number(fromMap.ival ?? fromMap.val ?? 0)
  const item = a.propList?.find((p) => p.propType === type)
  return item ? Number(item.val) : 0
}

export async function fetchEnka(uid: string): Promise<EnkaResult> {
  const clean = uid.trim()
  if (!/^\d{9,10}$/.test(clean)) throw new Error('UID 看起来不对，应该是 9~10 位数字')

  const url = `${ENKA_API}/${clean}`
  // App 里必须走原生 HTTP：WebView 的跨域策略会直接 Failed to fetch
  let status = 0
  let data: EnkaResponse
  if (isNativeApp()) {
    const res = await CapacitorHttp.get({
      url,
      headers: { Accept: 'application/json' },
      responseType: 'json',
      connectTimeout: 15000,
      readTimeout: 25000,
    })
    status = res.status
    data = (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as EnkaResponse
  } else {
    const res = await fetch(url, { headers: { Accept: 'application/json' } })
    status = res.status
    data = (await res.json()) as EnkaResponse
  }
  if (status === 400) throw new Error('UID 格式不正确')
  if (status === 404) throw new Error('没有查到该 UID，或玩家不存在')
  if (status === 424) throw new Error('该玩家的角色展柜未公开（游戏里 设置 → 其他 → 显示角色详情 需要打开）')
  if (status === 429) throw new Error('请求太频繁，等一分钟再试')
  if (status !== 200) throw new Error(`Enka 返回 ${status}`)
  const loc = await loadLoc()
  const name = (hash?: number | string) => (hash ? loc[String(hash)] ?? '' : '')

  const avatars = data.avatarInfoList ?? []
  if (avatars.length === 0) {
    throw new Error('这个账号没有公开的角色展柜，请先在游戏里把角色放进「角色展柜」')
  }

  const characters: CharacterDetail[] = avatars.map((a) => {
    const equips = a.equipList ?? []

    // 武器
    const weaponEquip = equips.find((e) => e.flat?.itemType === 'ITEM_WEAPON')
    let weapon: Weapon | undefined
    if (weaponEquip) {
      const affix = weaponEquip.weapon?.affixMap
        ? Object.values(weaponEquip.weapon.affixMap)[0]
        : undefined
      weapon = {
        name: name(weaponEquip.flat?.nameTextMapHash) || '未知武器',
        level: weaponEquip.weapon?.level ?? 1,
        rarity: weaponEquip.flat?.rankLevel ?? 5,
        affixLevel: typeof affix === 'number' ? affix + 1 : undefined,
      }
    }

    // 圣遗物
    const pieces: Reliquary[] = equips
      .filter((e) => e.flat?.itemType === 'ITEM_RELIQUARY')
      .map((e, index) => ({
        name: name(e.flat?.setNameTextMapHash) || '圣遗物',
        setName: name(e.flat?.setNameTextMapHash) || '圣遗物',
        // Enka 里满级会给 21，显示时按 20 封顶
        level: Math.min(e.reliquary?.level ?? 0, 20),
        rarity: e.flat?.rankLevel ?? 5,
        pos: index + 1,
        mainPropId: e.reliquary?.mainPropId ?? e.flat?.reliquaryMainstat?.mainPropId,
        appendPropIdList: (e.flat?.reliquarySubstats ?? []).map((s) => ({
          appendPropId: s.appendPropId,
          statValue: s.statValue,
        })),
      }))
      // Enka 的返回顺序不固定，按主词条大致排序即可
      .sort((x, y) => x.pos - y.pos)

    return {
      id: a.avatarId,
      name: '',
      level: Math.round(propValue(a, FIGHT_PROP_LEVEL)),
      rarity: 5,
      actived_constellation_num: (a.talentIdList ?? []).length,
      fetter: a.fetterInfo?.expLevel ?? 0,
      skillLevelMap: a.skillLevelMap ?? {},
      weapon,
      reliquaries: pieces,
    }
  })

  return {
    player: {
      nickname: data.playerInfo?.nickname ?? clean,
      level: data.playerInfo?.level ?? 0,
    },
    characters,
  }
}
