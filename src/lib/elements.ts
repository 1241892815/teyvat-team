import type { Character, ElementKey } from './types'

export interface ElementMeta {
  key: ElementKey
  name: string
  color: string
  /** 用于半透明底色的 rgb 值 */
  rgb: string
}

export const ELEMENTS: ElementMeta[] = [
  { key: 'pyro', name: '火', color: '#ff7f57', rgb: '255, 127, 87' },
  { key: 'hydro', name: '水', color: '#4ec3ff', rgb: '78, 195, 255' },
  { key: 'anemo', name: '风', color: '#5fe0bd', rgb: '95, 224, 189' },
  { key: 'electro', name: '雷', color: '#c08bff', rgb: '192, 139, 255' },
  { key: 'dendro', name: '草', color: '#a6df52', rgb: '166, 223, 82' },
  { key: 'cryo', name: '冰', color: '#9ee3f5', rgb: '158, 227, 245' },
  { key: 'geo', name: '岩', color: '#f2c75c', rgb: '242, 199, 92' },
]

const map = new Map(ELEMENTS.map((e) => [e.key, e]))

export function elementMeta(key: ElementKey): ElementMeta {
  return map.get(key) ?? { key, name: '?', color: '#cccccc', rgb: '204, 204, 204' }
}

/** 角色的实际元素：旅行者用当前选择的元素，奇偶跟随旅行者 */
export function charElement(c: Character, travelerElement: ElementKey): ElementKey {
  return c.special ? travelerElement : c.element
}

/** 元素共鸣：凑齐两名同元素角色时生效 */
export const RESONANCE: Record<ElementKey, { name: string; desc: string }> = {
  pyro: { name: '热诚之火', desc: '攻击力提升 25%' },
  hydro: { name: '愈疗之水', desc: '生命值上限提升 25%' },
  anemo: { name: '疾风之息', desc: '体力消耗降低 15%，移动速度提升 10%' },
  electro: { name: '强能之雷', desc: '雷元素反应有概率产生元素微粒' },
  dendro: { name: '蔓生之草', desc: '元素精通提升 50 点' },
  cryo: { name: '粉碎之冰', desc: '对冰元素影响的敌人暴击率提升 15%' },
  geo: { name: '坚定之岩', desc: '护盾强效提升 15%' },
}
