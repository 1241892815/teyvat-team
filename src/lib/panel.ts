import statsRaw from '../data/stats.json'

/**
 * 根据 GOOD 数据（等级/突破/武器/圣遗物）算出面板。
 * 基础属性来自游戏数据表：base × 等级成长曲线 + 突破加成。
 */

interface Promotion {
  hp?: number
  attack?: number
  defense?: number
  specialized?: number
}
interface StatEntry {
  base: { hp?: number; attack: number; defense?: number; specialized?: number }
  curve: Record<string, string>
  specialized: string
  promotion: Promotion[]
}
interface CharacterIcons {
  talents: { auto: string; skill: string; burst: string }
  constellations: string[]
}
interface StatsData {
  characterIds: Record<string, string>
  characterIcons: Record<string, CharacterIcons>
  characters: Record<string, StatEntry>
  weapons: Record<string, StatEntry>
  curves: { characters: Record<string, Record<string, number>>; weapons: Record<string, Record<string, number>> }
  weaponIcons: Record<string, string>
  artifactIcons: Record<string, { id: string; slots: Record<string, string> }>
}

const DATA = statsRaw as StatsData

const FIGHT_TO_FIELD: Record<string, string> = {
  FIGHT_PROP_CRITICAL: 'critRate',
  FIGHT_PROP_CRITICAL_HURT: 'critDmg',
  FIGHT_PROP_CHARGE_EFFICIENCY: 'er',
  FIGHT_PROP_HP_PERCENT: 'hpPct',
  FIGHT_PROP_ATTACK_PERCENT: 'atkPct',
  FIGHT_PROP_DEFENSE_PERCENT: 'defPct',
  FIGHT_PROP_ELEMENT_MASTERY: 'em',
  FIGHT_PROP_HP: 'hpFlat',
  FIGHT_PROP_ATTACK: 'atkFlat',
  FIGHT_PROP_DEFENSE: 'defFlat',
  FIGHT_PROP_PHYSICAL_ADD_HURT: 'dmgBonus',
  FIGHT_PROP_FIRE_ADD_HURT: 'dmgBonus',
  FIGHT_PROP_ELEC_ADD_HURT: 'dmgBonus',
  FIGHT_PROP_WATER_ADD_HURT: 'dmgBonus',
  FIGHT_PROP_ICE_ADD_HURT: 'dmgBonus',
  FIGHT_PROP_WIND_ADD_HURT: 'dmgBonus',
  FIGHT_PROP_ROCK_ADD_HURT: 'dmgBonus',
  FIGHT_PROP_GRASS_ADD_HURT: 'dmgBonus',
  FIGHT_PROP_HEAL_ADD: 'heal',
}

/** GOOD 里的词条 key → 汇总字段 */
const GOOD_TO_FIELD: Record<string, string> = {
  hp: 'hpFlat',
  hp_: 'hpPct',
  atk: 'atkFlat',
  atk_: 'atkPct',
  def: 'defFlat',
  def_: 'defPct',
  elemas: 'em',
  critrate_: 'critRate',
  critdmg_: 'critDmg',
  enerrech_: 'er',
  heal_: 'heal',
  physdmg_: 'dmgBonus',
  physical_dmg_: 'dmgBonus',
  anemo_dmg_: 'dmgBonus',
  geo_dmg_: 'dmgBonus',
  electro_dmg_: 'dmgBonus',
  hydro_dmg_: 'dmgBonus',
  pyro_dmg_: 'dmgBonus',
  cryo_dmg_: 'dmgBonus',
  dendro_dmg_: 'dmgBonus',
}

export interface Acc {
  hpFlat: number
  hpPct: number
  atkFlat: number
  atkPct: number
  defFlat: number
  defPct: number
  em: number
  critRate: number
  critDmg: number
  er: number
  dmgBonus: number
  heal: number
}

export interface Panel {
  hp: number
  atk: number
  def: number
  em: number
  critRate: number
  critDmg: number
  er: number
  dmgBonus: number
  weaponAtk: number
}

/** 五星圣遗物满级主词条数值（+0~+20 共 21 档，按同一成长曲线） */
const MAIN_CURVE = [
  0.15, 0.193, 0.236, 0.279, 0.322, 0.365, 0.408, 0.449, 0.491, 0.534, 0.577, 0.62, 0.663, 0.706, 0.747, 0.79,
  0.833, 0.876, 0.919, 0.961, 1,
]
const MAIN_MAX_5: Record<string, number> = {
  hp: 4780,
  atk: 311,
  def: 389,
  hp_: 46.6,
  atk_: 46.6,
  def_: 58.3,
  elemas: 187,
  enerrech_: 51.8,
  critrate_: 31.1,
  critdmg_: 62.2,
  heal_: 35.9,
  physdmg_: 58.3,
  physical_dmg_: 58.3,
  anemo_dmg_: 46.6,
  geo_dmg_: 46.6,
  electro_dmg_: 46.6,
  hydro_dmg_: 46.6,
  pyro_dmg_: 46.6,
  cryo_dmg_: 46.6,
  dendro_dmg_: 46.6,
}

/** GOOD 只有主词条 key，数值按星级/等级还原 */
export function mainStatValue(key: string | undefined, level: number, rarity: number): number {
  if (!key) return 0
  const max = MAIN_MAX_5[String(key).toLowerCase()]
  if (!max) return 0
  const bonusLevel = Math.max(0, Math.min(20, Math.round(level)))
  const rarityFactor = rarity >= 5 ? 1 : rarity === 4 ? 0.75 : 0.5
  return max * rarityFactor * MAIN_CURVE[bonusLevel]
}

const emptyAcc = (): Acc => ({
  hpFlat: 0,
  hpPct: 0,
  atkFlat: 0,
  atkPct: 0,
  defFlat: 0,
  defPct: 0,
  em: 0,
  critRate: 0,
  critDmg: 0,
  er: 0,
  dmgBonus: 0,
  heal: 0,
})

const norm = (s: string) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '')

function curveValue(
  ns: 'characters' | 'weapons',
  name: string | undefined,
  level: number,
): number {
  if (!name) return 0
  const series = DATA.curves[ns]?.[name]
  if (!series) return 0
  const lv = Math.max(1, Math.min(90, Math.round(level)))
  const exact = series[String(lv)]
  if (typeof exact === 'number') return exact
  let best = 1
  for (const [k, v] of Object.entries(series)) {
    if (Number(k) <= lv) best = v
  }
  return best
}

export function addStat(acc: Acc, key: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) return
  const field = GOOD_TO_FIELD[String(key).toLowerCase()]
  if (field && field in acc) (acc as unknown as Record<string, number>)[field] += value
}

export function characterKeyById(id: number | string): string | undefined {
  return DATA.characterIds?.[String(id)]
}

const uiUrl = (name: string) => (name ? `https://enka.network/ui/${name}.png` : '')

/** 普攻/战技/爆发的图标 */
export function talentIcons(charKey: string | undefined): { auto: string; skill: string; burst: string } | null {
  if (!charKey) return null
  const icons = DATA.characterIcons?.[norm(charKey)]
  if (!icons) return null
  return {
    auto: uiUrl(icons.talents.auto),
    skill: uiUrl(icons.talents.skill),
    burst: uiUrl(icons.talents.burst),
  }
}

/** 六个命之座的图标 */
export function constellationIcons(charKey: string | undefined): string[] {
  if (!charKey) return []
  const icons = DATA.characterIcons?.[norm(charKey)]
  if (!icons) return []
  return icons.constellations.map(uiUrl)
}

export function weaponIcon(key: string | undefined): string {
  if (!key) return ''
  const name = DATA.weaponIcons[norm(key)]
  return name ? `https://enka.network/ui/${name}.png` : ''
}

export function relicIcon(setKey: string | undefined, slot: 'flower' | 'plume' | 'sands' | 'goblet' | 'circlet'): string {
  if (!setKey) return ''
  const set = DATA.artifactIcons[norm(setKey)]
  if (!set) return ''
  const suffix = set.slots[slot]
  return suffix ? `https://enka.network/ui/UI_RelicIcon_${set.id}_${suffix}.png` : ''
}

export function computePanel(options: {
  charKey: string
  level: number
  ascension: number
  weaponKey?: string
  weaponLevel?: number
  weaponAscension?: number
  artifacts: { mainKey?: string; level: number; rarity: number; substats: { key: string; value: number }[] }[]
}): Panel | null {
  const char = DATA.characters[norm(options.charKey)]
  if (!char) return null

  const asc = Math.max(0, Math.min(6, Math.round(options.ascension)))
  const promo = char.promotion[asc] ?? { hp: 0, attack: 0, defense: 0, specialized: 0 }
  const hpBase = (char.base.hp ?? 0) * curveValue('characters', char.curve.hp, options.level) + (promo.hp ?? 0)
  const atkBase =
    (char.base.attack ?? 0) * curveValue('characters', char.curve.attack, options.level) + (promo.attack ?? 0)
  const defBase =
    (char.base.defense ?? 0) * curveValue('characters', char.curve.defense, options.level) + (promo.defense ?? 0)

  const acc = emptyAcc()

  // 角色突破属性（例如胡桃 38.4% 暴击伤害）
  const charSpecialField = FIGHT_TO_FIELD[char.specialized]
  if (charSpecialField && (promo.specialized ?? 0) > 0) {
    const value = (promo.specialized ?? 0) * 100
    ;(acc as unknown as Record<string, number>)[charSpecialField] += value
  }

  // 武器白值与副属性
  let weaponAtk = 0
  if (options.weaponKey) {
    const weapon = DATA.weapons[norm(options.weaponKey)]
    if (weapon) {
      const wAsc = Math.max(0, Math.min(6, Math.round(options.weaponAscension ?? 0)))
      const wPromo = weapon.promotion[wAsc] ?? { attack: 0 }
      weaponAtk =
        (weapon.base.attack ?? 0) * curveValue('weapons', weapon.curve.attack, options.weaponLevel ?? 1) +
        (wPromo.attack ?? 0)
      const wSpecialField = FIGHT_TO_FIELD[weapon.specialized]
      if (wSpecialField && (weapon.base.specialized ?? 0) > 0) {
        const wValue =
          (weapon.base.specialized ?? 0) * curveValue('weapons', weapon.curve.specialized, options.weaponLevel ?? 1) * 100
        ;(acc as unknown as Record<string, number>)[wSpecialField] += wValue
      }
    }
  }

  for (const piece of options.artifacts) {
    if (piece.mainKey) addStat(acc, piece.mainKey, mainStatValue(piece.mainKey, piece.level, piece.rarity))
    for (const sub of piece.substats) addStat(acc, sub.key, sub.value)
  }

  return {
    hp: Math.round(hpBase * (1 + acc.hpPct / 100) + acc.hpFlat),
    atk: Math.round((atkBase + weaponAtk) * (1 + acc.atkPct / 100) + acc.atkFlat),
    def: Math.round(defBase * (1 + acc.defPct / 100) + acc.defFlat),
    em: Math.round(acc.em),
    critRate: Math.round((5 + acc.critRate) * 10) / 10,
    critDmg: Math.round((50 + acc.critDmg) * 10) / 10,
    er: Math.round((100 + acc.er) * 10) / 10,
    dmgBonus: Math.round(acc.dmgBonus * 10) / 10,
    weaponAtk: Math.round(weaponAtk),
  }
}
