import { ELEMENTS } from './elements'
import type { AppState, ElementKey, Team } from './types'

const KEY = 'teyvat-team/v1'

export function newTeamId(): string {
  return `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

export function makeTeam(name: string): Team {
  return { id: newTeamId(), name, members: [null, null, null, null] }
}

export function defaultState(): AppState {
  const team = makeTeam('队伍 1')
  return {
    version: 1,
    unowned: [],
    teams: [team],
    activeTeamId: team.id,
    autoCheckUpdate: true,
    updateRepo: (import.meta.env.VITE_APP_REPO as string | undefined) ?? '',
    travelerElement: 'anemo',
    travelerGender: 'girl',
  }
}

function parseElement(value: unknown): ElementKey {
  const found = ELEMENTS.find((e) => e.key === value)
  return found ? found.key : 'anemo'
}

export function loadState(): AppState {
  const base = defaultState()
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return base
    const parsed = JSON.parse(raw) as Partial<AppState>
    const teams = Array.isArray(parsed.teams) && parsed.teams.length ? parsed.teams : base.teams
    // 兼容旧数据：补足 4 个位置
    for (const t of teams) {
      t.members = [0, 1, 2, 3].map((i) => t.members?.[i] ?? null)
    }
    const activeTeamId = teams.some((t) => t.id === parsed.activeTeamId)
      ? (parsed.activeTeamId as string)
      : teams[0].id
    return {
      ...base,
      unowned: Array.isArray(parsed.unowned) ? parsed.unowned : [],
      teams,
      activeTeamId,
      autoCheckUpdate: parsed.autoCheckUpdate ?? true,
      updateRepo: parsed.updateRepo ?? base.updateRepo,
      travelerElement: parseElement(parsed.travelerElement),
      travelerGender: parsed.travelerGender === 'boy' ? 'boy' : 'girl',
    }
  } catch {
    return base
  }
}

export function saveState(state: AppState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // 隐私模式下 localStorage 可能不可用，忽略即可
  }
}
