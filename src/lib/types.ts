export type ElementKey =
  | 'pyro'
  | 'hydro'
  | 'anemo'
  | 'electro'
  | 'dendro'
  | 'cryo'
  | 'geo'

export interface Character {
  id: string
  name: string
  /** 资源名后缀，例如 Ayaka（同时用于头像与立绘） */
  asset: string
  element: ElementKey
  weapon: string
  rarity: 4 | 5
  icon: string
  splash: string
  release: number
  /**
   * 特殊角色：
   * - traveler 旅行者，元素可在 7 种之间切换
   * - manekin 奇偶，元素跟随旅行者
   */
  special?: 'traveler' | 'manekin'
}

export interface Team {
  id: string
  name: string
  /** 4 个位置，null 表示空位；存的是角色 asset */
  members: (string | null)[]
}

export interface AppState {
  version: number
  /** 标记为「未拥有」的角色 asset；不在列表里的一律算拥有 */
  unowned: string[]
  teams: Team[]
  activeTeamId: string
  autoCheckUpdate: boolean
  /** 自更新用的 GitHub 仓库，形如 owner/repo */
  updateRepo: string
  /** 旅行者当前元素（奇偶跟随） */
  travelerElement: ElementKey
  /** 旅行者性别（空 / 荧），只影响显示哪一张卡 */
  travelerGender: 'boy' | 'girl'
}
