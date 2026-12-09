import type { Reliquary, ReliquaryProp } from './hoyolab'

const KEY = 'teyvat-team/account/v1'

export interface AccountBinding {
  /** cookie = 米游社登录；uid = 直接用 UID 读公开角色展柜 */
  mode?: 'cookie' | 'uid' | 'import'
  cookie: string
  uid: string
  server: string
  nickname: string
  updatedAt: number
}

export function loadAccount(): AccountBinding | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as AccountBinding
    // 导入模式没有 UID 也要能恢复
    if (!parsed.uid && parsed.mode !== 'import') return null
    if (parsed.mode !== 'uid' && parsed.mode !== 'import' && !parsed.cookie) return null
    return parsed
  } catch {
    return null
  }
}

export function saveAccount(binding: AccountBinding | null): void {
  try {
    if (binding) localStorage.setItem(KEY, JSON.stringify(binding))
    else localStorage.removeItem(KEY)
  } catch {
    // ignore
  }
}

/** 只保留 cookie 名值对，去掉用户可能一起粘进来的其它字符 */
export function normalizeCookie(input: string): string {
  return input
    .replace(/[\r\n]+/g, '; ')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.includes('='))
    .join('; ')
}

const PROP_NAMES: Record<string, string> = {
  FIGHT_PROP_HP: '生命值',
  FIGHT_PROP_HP_PERCENT: '生命值',
  FIGHT_PROP_ATTACK: '攻击力',
  FIGHT_PROP_ATTACK_PERCENT: '攻击力',
  FIGHT_PROP_DEFENSE: '防御力',
  FIGHT_PROP_DEFENSE_PERCENT: '防御力',
  FIGHT_PROP_ELEMENT_MASTERY: '元素精通',
  FIGHT_PROP_CRITICAL: '暴击率',
  FIGHT_PROP_CRITICAL_HURT: '暴击伤害',
  FIGHT_PROP_CHARGE_EFFICIENCY: '元素充能',
  FIGHT_PROP_HEAL_ADD: '治疗加成',
  FIGHT_PROP_PHYSICAL_ADD_HURT: '物理伤害',
  FIGHT_PROP_FIRE_ADD_HURT: '火元素伤害',
  FIGHT_PROP_WATER_ADD_HURT: '水元素伤害',
  FIGHT_PROP_GRASS_ADD_HURT: '草元素伤害',
  FIGHT_PROP_ELEC_ADD_HURT: '雷元素伤害',
  FIGHT_PROP_WIND_ADD_HURT: '风元素伤害',
  FIGHT_PROP_ICE_ADD_HURT: '冰元素伤害',
  FIGHT_PROP_ROCK_ADD_HURT: '岩元素伤害',
}

const PERCENT_PROPS = new Set([
  'FIGHT_PROP_HP_PERCENT',
  'FIGHT_PROP_ATTACK_PERCENT',
  'FIGHT_PROP_DEFENSE_PERCENT',
  'FIGHT_PROP_CRITICAL',
  'FIGHT_PROP_CRITICAL_HURT',
  'FIGHT_PROP_CHARGE_EFFICIENCY',
  'FIGHT_PROP_HEAL_ADD',
  'FIGHT_PROP_PHYSICAL_ADD_HURT',
  'FIGHT_PROP_FIRE_ADD_HURT',
  'FIGHT_PROP_WATER_ADD_HURT',
  'FIGHT_PROP_GRASS_ADD_HURT',
  'FIGHT_PROP_ELEC_ADD_HURT',
  'FIGHT_PROP_WIND_ADD_HURT',
  'FIGHT_PROP_ICE_ADD_HURT',
  'FIGHT_PROP_ROCK_ADD_HURT',
])

/** Enka 返回的主词条是数字 id（14001 等），这里补一张常见映射 */
const MAIN_PROP_NUM: Record<string, string> = {
  '14001': '生命值',
  '14002': '生命值%',
  '14003': '攻击力',
  '14004': '攻击力%',
  '14005': '防御力',
  '14006': '防御力%',
  '14007': '元素充能',
  '14008': '元素精通',
  '14009': '暴击率',
  '14010': '暴击伤害',
  '14011': '治疗加成',
  '14012': '物理伤害',
}

export function propName(id?: string): string {
  if (!id) return '—'
  return PROP_NAMES[id] ?? MAIN_PROP_NUM[id] ?? id.replace('FIGHT_PROP_', '')
}

export function formatProp(id: string | undefined, value: number): string {
  if (id && PERCENT_PROPS.has(id)) return `${value.toFixed(1)}%`
  return value.toFixed(0)
}

/** 单条副词条的暴击价值：暴击率 ×2 + 暴击伤害 */
export function critValue(list: ReliquaryProp[] = []): number {
  let cv = 0
  for (const p of list) {
    const key = (p.appendPropId || '').toLowerCase()
    // 兼容三种写法：接口原始 id、GOOD 的 key、导入时已转成的中文
    if (key === 'fight_prop_critical' || key === 'critrate_' || key === '暴击率') cv += p.statValue * 2
    else if (key === 'fight_prop_critical_hurt' || key === 'critdmg_' || key === '暴击伤害') cv += p.statValue
  }
  return cv
}

export function artifactScore(a: Reliquary): { cv: number; label: string; tone: 'god' | 'good' | 'ok' | 'meh' } {
  const cv = critValue(a.appendPropIdList)
  if (cv >= 40) return { cv, label: '毕业', tone: 'god' }
  if (cv >= 30) return { cv, label: '优秀', tone: 'good' }
  if (cv >= 20) return { cv, label: '可用', tone: 'ok' }
  return { cv, label: '一般', tone: 'meh' }
}

export function slotName(pos: number): string {
  return ['生之花', '死之羽', '时之沙', '空之杯', '理之冠'][pos - 1] ?? `部位${pos}`
}
