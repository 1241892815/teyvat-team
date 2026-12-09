import type { CharacterDetail as HoyolabDetail, Reliquary, Weapon } from './hoyolab'
import type { Character } from './types'

/**
 * 导入角色数据（JSON）。支持两种来源：
 * 1) 胡桃工具箱 / Genshin Optimizer 的 GOOD 格式
 * 2) 我们自己定义的简化格式（见文档）
 * 解析不出来时给出字段提示，方便继续对齐。
 */

export interface ImportResult {
  characters: HoyolabDetail[]
  warnings: string[]
}

type Raw = Record<string, unknown>

const AVATAR_MIN = 10000000
const AVATAR_MAX = 10002000

function asNumber(v: unknown, fallback = 0): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

function asString(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

/** 从任意层级里找「像角色」的对象数组 */
function collectCandidates(root: unknown): Raw[] {
  const found: Raw[] = []
  const seen = new Set<unknown>()

  const visit = (node: unknown, depth: number) => {
    if (!node || typeof node !== 'object' || depth > 6 || seen.has(node)) return
    seen.add(node)
    if (Array.isArray(node)) {
      for (const item of node) visit(item, depth + 1)
      return
    }
    const obj = node as Raw
    const id =
      asNumber(obj.id) ||
      asNumber(obj.avatarId) ||
      asNumber(obj.avatar_id) ||
      asNumber(obj.avatarID)
    const looksLikeAvatar =
      id >= AVATAR_MIN && id <= AVATAR_MAX &&
      ('level' in obj || 'constellation' in obj || 'key' in obj || 'artifacts' in obj || 'talent' in obj)
    if (looksLikeAvatar) found.push(obj)
    for (const value of Object.values(obj)) visit(value, depth + 1)
  }

  visit(root, 0)
  return found
}

function normKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '')
}

/** GOOD 的 key 和游戏内资源名对不上，做几种宽松匹配 */
function matchCharacter(roster: Character[], raw: Raw): Character | undefined {
  const key = normKey(asString(raw.key))
  const name = asString(raw.name)

  if (name) {
    const byName = roster.find((c) => c.name === name)
    if (byName) return byName
  }
  if (!key) return undefined

  const exact = roster.find((c) => normKey(c.asset) === key)
  if (exact) return exact
  const suffix = roster.find((c) => key.endsWith(normKey(c.asset)))
  if (suffix) return suffix
  const prefix = roster.find((c) => normKey(c.asset).startsWith(key))
  return prefix
}

function parseWeapon(raw: Raw): Weapon | undefined {
  const src = raw.weapon as Raw | undefined
  if (!src || typeof src !== 'object') return undefined
  const name = asString(src.name) || asString(src.key)
  if (!name) return undefined
  return {
    name,
    level: asNumber(src.level, 1),
    rarity: asNumber(src.rarity, 5),
    affixLevel: asNumber(src.refinement ?? src.affixLevel, 1) || undefined,
  }
}

const SLOT_ORDER: Record<string, number> = {
  flower: 1,
  plume: 2,
  sands: 3,
  goblet: 4,
  circlet: 5,
}

function parseArtifacts(raw: Raw): Reliquary[] {
  const list = (raw.artifacts ?? raw.reliquaries) as unknown
  if (!Array.isArray(list)) return []
  return list.map((item, index) => {
    const a = (item ?? {}) as Raw
    const slot = asString(a.slotKey)
    const substats = Array.isArray(a.substats) ? (a.substats as Raw[]) : []
    return {
      name: asString(a.setName) || asString(a.setKey) || '圣遗物',
      setName: asString(a.setName) || asString(a.setKey) || '圣遗物',
      level: asNumber(a.level),
      rarity: asNumber(a.rarity, 5),
      pos: SLOT_ORDER[slot] ?? index + 1,
      mainPropId: asString(a.mainStatKey) || asString(a.mainPropId) || undefined,
      appendPropIdList: substats.map((s) => ({
        appendPropId: String(s.key ?? s.appendPropId ?? ''),
        statValue: asNumber(s.value ?? s.statValue),
      })),
    }
  })
}

const STORE_KEY = 'teyvat-team/import/v1'

export function saveImported(characters: HoyolabDetail[]): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ at: Date.now(), characters }))
  } catch {
    // 存不下就算了
  }
}

export function loadImported(): { at: number; characters: HoyolabDetail[] } | null {
  try {
    const raw = localStorage.getItem(STORE_KEY)
    if (!raw) return null
    return JSON.parse(raw) as { at: number; characters: HoyolabDetail[] }
  } catch {
    return null
  }
}

export function parseImportFile(text: string, roster: Character[]): ImportResult {
  const warnings: string[] = []
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new Error('这不是一个合法的 JSON 文件')
  }

  const root = json as Raw
  const format = asString(root.format || root.source)
  const candidates = collectCandidates(json)

  // GOOD 里角色在 root.characters；也支持自带 id 的简化格式
  const list: Raw[] = Array.isArray(root.characters) ? (root.characters as Raw[]) : candidates
  if (list.length === 0) {
    const keys = Object.keys(root).slice(0, 8).join(', ')
    throw new Error(`没在里面找到角色数据。文件顶层字段是：${keys || '（空）'}，把这段发我可以继续适配`)
  }

  const characters: HoyolabDetail[] = []
  let unmatched = 0

  for (const item of list) {
    const matched = matchCharacter(roster, item)
    const id = asNumber(item.id ?? item.avatarId ?? item.avatar_id) || (matched ? Number(matched.id) : 0)
    if (!id && !matched) {
      unmatched++
      continue
    }
    const talentRaw = (item.talent ?? {}) as Raw
    const talents = asNumber(talentRaw.auto) || asNumber(talentRaw.skill) || asNumber(talentRaw.burst)
      ? [asNumber(talentRaw.auto), asNumber(talentRaw.skill), asNumber(talentRaw.burst)]
      : Array.isArray(item.talents)
        ? (item.talents as unknown[]).map((t) => asNumber(t))
        : []
    const skillLevelMap: Record<string, number> = {}
    talents.forEach((t, i) => {
      if (t > 0) skillLevelMap[String(i)] = t
    })

    characters.push({
      id: id || Number(matched?.id ?? 0),
      name: matched?.name ?? asString(item.name) ?? '',
      level: asNumber(item.level),
      rarity: (matched?.rarity ?? 5) as 4 | 5,
      actived_constellation_num: asNumber(item.constellation ?? item.actived_constellation_num),
      fetter: asNumber(item.fetter ?? item.friendship),
      skillLevelMap,
      weapon: parseWeapon(item),
      reliquaries: parseArtifacts(item),
    })
  }

  if (unmatched > 0) warnings.push(`有 ${unmatched} 条角色没对上图鉴（key 无法识别）`)
  if (format) warnings.push(`识别到的格式：${format}`)

  return { characters, warnings }
}
