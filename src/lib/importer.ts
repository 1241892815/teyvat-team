import gearRaw from '../data/gear.json'
import { idbGet, idbSet } from './idb'
import type { CharacterDetail as HoyolabDetail, Reliquary, Weapon } from './hoyolab'
import type { Character } from './types'

/**
 * 导入角色数据。支持：
 * - GOOD v3（GGScanner / Genshin Optimizer 导出，装备在顶层 weapons/artifacts，用 location 归属）
 * - 简化格式（角色对象里直接带 weapon/artifacts，或只有 id + level）
 */

export interface ImportedWeapon {
  name: string
  key: string
  /** 武器种类：单手剑/双手剑/长柄武器/弓/法器 */
  type: string
  level: number
  refinement: number
  rarity: number
  location: string
}

export interface ImportedSubstat {
  name: string
  key: string
  value: number
  rolls: number
}

export interface ImportedArtifact {
  setName: string
  setKey: string
  slot: string
  slotKey: string
  level: number
  rarity: number
  mainStat: string
  mainKey: string
  cv: number
  location: string
  substats: ImportedSubstat[]
}

export interface ImportBundle {
  characters: HoyolabDetail[]
  weapons: ImportedWeapon[]
  artifacts: ImportedArtifact[]
  achievements: { done: number; total: number }
  uid: string
}

export interface ImportResult {
  characters: HoyolabDetail[]
  weapons: ImportedWeapon[]
  artifacts: ImportedArtifact[]
  achievements: { done: number; total: number }
  uid: string
  warnings: string[]
}

type Raw = Record<string, unknown>

interface Gear {
  characters: Record<string, { id: number; name: string }>
  weapons: Record<string, string>
  artifacts: Record<string, string>
  weaponRarity: Record<string, number>
  weaponType: Record<string, string>
}
const gear = gearRaw as Gear

const SLOT_ORDER: Record<string, number> = { flower: 1, plume: 2, sands: 3, goblet: 4, circlet: 5 }

const STAT_NAMES: Record<string, string> = {
  hp: '生命值',
  hp_: '生命值%',
  atk: '攻击力',
  atk_: '攻击力%',
  def: '防御力',
  def_: '防御力%',
  elemas: '元素精通',
  enerrech_: '元素充能',
  critrate_: '暴击率',
  critdmg_: '暴击伤害',
  heal_: '治疗加成',
  physdmg_: '物理伤害',
  anemo_dmg_: '风元素伤害',
  geo_dmg_: '岩元素伤害',
  electro_dmg_: '雷元素伤害',
  hydro_dmg_: '水元素伤害',
  pyro_dmg_: '火元素伤害',
  cryo_dmg_: '冰元素伤害',
  dendro_dmg_: '草元素伤害',
}

const ELEMENTS: Record<string, string> = {
  pyro: 'pyro',
  hydro: 'hydro',
  anemo: 'anemo',
  electro: 'electro',
  dendro: 'dendro',
  cryo: 'cryo',
  geo: 'geo',
}

function norm(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function prettify(value: string): string {
  return value.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase())
}

function statName(key: unknown): string {
  const raw = String(key ?? '')
  return (STAT_NAMES[raw.toLowerCase()] ?? raw) || '—'
}

function asNumber(value: unknown, fallback = 0): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

const IDB_KEY = 'import-bundle'
const LS_KEY = 'teyvat-team/import/v2'

export async function saveImported(bundle: ImportBundle): Promise<void> {
  const payload = { at: Date.now(), ...bundle }
  try {
    await idbSet(IDB_KEY, payload)
  } catch {
    // IndexedDB 用不了时退回 localStorage
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(payload))
    } catch {
      // ignore
    }
  }
}

export async function loadImported(): Promise<(ImportBundle & { at: number }) | null> {
  try {
    const fromIdb = await idbGet<ImportBundle & { at: number }>(IDB_KEY)
    if (fromIdb) return fromIdb
  } catch {
    // ignore
  }
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (!raw) return null
    return JSON.parse(raw) as ImportBundle & { at: number }
  } catch {
    return null
  }
}

function buildWeapon(list: Raw[], location: string): Weapon | undefined {
  const item = list.find((w) => asString(w.location) === location)
  if (!item) return undefined
  const key = asString(item.key)
  return {
    name: gear.weapons[norm(key)] ?? prettify(key),
    key,
    ascension: asNumber(item.ascension),
    level: asNumber(item.level, 1),
    rarity: gear.weaponRarity?.[norm(key)] ?? asNumber(item.rarity, 5),
    affixLevel: asNumber(item.refinement, 1) || undefined,
  }
}

function critValueOf(substats: Raw[]): number {
  let cv = 0
  for (const s of substats) {
    const key = asString(s.key).toLowerCase()
    const value = asNumber(s.value)
    if (key === 'critrate_') cv += value * 2
    else if (key === 'critdmg_') cv += value
  }
  return Math.round(cv * 10) / 10
}

/** 小黑盒那套字母评级 */
function gradeOf(cv: number): string {
  if (cv >= 45) return 'SS'
  if (cv >= 40) return 'S'
  if (cv >= 30) return 'A'
  if (cv >= 20) return 'B'
  return 'C'
}

function reliquaryFrom(a: Raw, index: number): Reliquary {
  const setKey = asString(a.setKey)
  const setName = gear.artifacts[norm(setKey)] ?? prettify(setKey)
  const substats = Array.isArray(a.substats) ? (a.substats as Raw[]) : []
  const cv = critValueOf(substats)
  return {
    name: setName,
    setName,
    level: asNumber(a.level),
    rarity: asNumber(a.rarity, 5),
    pos: SLOT_ORDER[asString(a.slotKey)] ?? index + 1,
    mainPropId: statName(a.mainStatKey),
    mainKey: asString(a.mainStatKey),
    setKey,
    cv,
    grade: gradeOf(cv),
    appendPropIdList: substats.map((s) => ({
      appendPropId: statName(s.key),
      statValue: asNumber(s.value),
      rolls: Array.isArray(s.rolls) ? (s.rolls as unknown[]).length : 0,
      key: asString(s.key),
    })),
  }
}

function buildArtifacts(list: Raw[], location: string): Reliquary[] {
  return list
    .filter((a) => asString(a.location) === location)
    .map((a, index) => reliquaryFrom(a, index))
}

function buildWeaponList(list: Raw[]): ImportedWeapon[] {
  return list.map((w) => {
    const key = asString(w.key)
    return {
      name: gear.weapons[norm(key)] ?? prettify(key),
      key,
      type: gear.weaponType?.[norm(key)] ?? '其他',
      level: asNumber(w.level, 1),
      refinement: asNumber(w.refinement, 1),
      rarity: gear.weaponRarity?.[norm(key)] ?? asNumber(w.rarity, 5),
      location: asString(w.location),
    }
  })
}

function buildArtifactList(list: Raw[]): ImportedArtifact[] {
  const slotNames: Record<string, string> = {
    flower: '生之花',
    plume: '死之羽',
    sands: '时之沙',
    goblet: '空之杯',
    circlet: '理之冠',
  }
  return list.map((a) => {
    const setKey = asString(a.setKey)
    const substats = Array.isArray(a.substats) ? (a.substats as Raw[]) : []
    let cv = 0
    for (const s of substats) {
      const key = asString(s.key).toLowerCase()
      const value = asNumber(s.value)
      if (key === 'critrate_') cv += value * 2
      else if (key === 'critdmg_') cv += value
    }
    return {
      setName: gear.artifacts[norm(setKey)] ?? prettify(setKey),
      setKey,
      slot: slotNames[asString(a.slotKey)] ?? asString(a.slotKey),
      slotKey: asString(a.slotKey),
      level: asNumber(a.level),
      rarity: asNumber(a.rarity, 5),
      mainStat: statName(a.mainStatKey),
      mainKey: asString(a.mainStatKey),
      cv: Math.round(cv * 10) / 10,
      location: asString(a.location),
      substats: substats.map((s) => ({
        name: statName(s.key),
        key: asString(s.key),
        value: asNumber(s.value),
        rolls: Array.isArray(s.rolls) ? (s.rolls as unknown[]).length : 0,
      })),
    }
  })
}

export function parseImportFile(text: string, roster: Character[]): ImportResult {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    const tail = text.slice(-24).replace(/\s+/g, ' ')
    if (!text.trimEnd().endsWith('}')) {
      throw new Error(
        `文件不完整，结尾是「${tail}」，多半是传输/复制时被截断了。请用数据线或「发送文件」重新拷一份（完整约 1.3 MB）`,
      )
    }
    throw new Error(`JSON 格式有误，结尾是「${tail}」。如果文件是完整的，把这段发我`)
  }

  const root = (json ?? {}) as Raw
  const charList = Array.isArray(root.characters) ? (root.characters as Raw[]) : []
  if (charList.length === 0) {
    const keys = Object.keys(root).slice(0, 10).join(', ')
    throw new Error(`文件里没有 characters 字段。顶层是：${keys || '（空）'}，把这段发我可以继续适配`)
  }

  const weapons = Array.isArray(root.weapons) ? (root.weapons as Raw[]) : []
  const artifacts = Array.isArray(root.artifacts) ? (root.artifacts as Raw[]) : []
  const warnings: string[] = []
  const byId = new Map<number, HoyolabDetail>()

  for (const entry of charList) {
    const key = asString(entry.key)
    const info = gear.characters[norm(key)]
    // 旅行者在数据源里叫 Traveler，genshin-db 里是 aether/lumine，单独处理
    const matched =
      norm(key) === 'traveler'
        ? roster.find((c) => c.asset === 'PlayerBoy')
        : info
          ? roster.find((c) => Number(c.id) === info.id)
          : undefined
    const id = info?.id ?? (matched ? Number(matched.id) : asNumber(entry.id))

    const talent = (entry.talent ?? {}) as Raw
    const skillLevelMap: Record<string, number> = {}
    const talents = [asNumber(talent.auto), asNumber(talent.skill), asNumber(talent.burst)]
    talents.forEach((value, index) => {
      if (value > 0) skillLevelMap[String(index)] = value
    })

    // 简化格式里装备直接挂在角色上
    const inlineWeapon = entry.weapon as Raw | undefined
    const weapon =
      buildWeapon(weapons, key) ??
      (inlineWeapon && typeof inlineWeapon === 'object'
        ? {
            name: gear.weapons[norm(asString(inlineWeapon.key))] ?? prettify(asString(inlineWeapon.key)),
            level: asNumber(inlineWeapon.level, 1),
            rarity: asNumber(inlineWeapon.rarity, 5),
            affixLevel: asNumber(inlineWeapon.refinement, 1) || undefined,
          }
        : undefined)

    const inlineArtifacts = Array.isArray(entry.artifacts) ? (entry.artifacts as Raw[]) : []
    const reliquaries =
      buildArtifacts(artifacts, key).length > 0 ? buildArtifacts(artifacts, key) : inlineArtifacts.map((a, i) => {
        const setKey = asString(a.setKey)
        const setName = gear.artifacts[norm(setKey)] ?? prettify(setKey)
        return {
          name: setName,
          setName,
          level: asNumber(a.level),
          rarity: asNumber(a.rarity, 5),
          pos: SLOT_ORDER[asString(a.slotKey)] ?? i + 1,
          mainPropId: statName(a.mainStatKey),
          appendPropIdList: (Array.isArray(a.substats) ? (a.substats as Raw[]) : []).map((s) => ({
            appendPropId: statName(s.key),
            statValue: asNumber(s.value),
          })),
        }
      })

    if (!matched) warnings.push(`未对上图鉴：${key || id}`)

    const character = {
      id,
      name: matched?.name ?? info?.name ?? prettify(key),
      level: asNumber(entry.level),
      ascension: asNumber(entry.ascension),
      rarity: (matched?.rarity ?? 5) as 4 | 5,
      actived_constellation_num: asNumber(entry.constellation),
      fetter: asNumber(entry.friendship ?? entry.fetter),
      skillLevelMap,
      weapon,
      reliquaries,
      element: ELEMENTS[asString(entry.element).toLowerCase()] ?? matched?.element,
    } as HoyolabDetail

    // 同一角色可能有多条记录（例如旅行者的不同元素），保留等级最高的那条
    const prev = byId.get(id)
    if (!prev || character.level > prev.level) byId.set(id, character)
  }

  const achievementsRaw = Array.isArray(root.achievements) ? (root.achievements as unknown[]) : []
  const metadata = (root.metadata ?? {}) as Raw

  return {
    characters: [...byId.values()],
    weapons: buildWeaponList(weapons),
    artifacts: buildArtifactList(artifacts),
    achievements: { done: achievementsRaw.length, total: achievementsRaw.length },
    uid: asString(metadata.uid),
    warnings,
  }
}
