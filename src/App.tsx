import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import rosterJson from './data/roster.json'
import { DexView } from './components/DexView'
import { DetailSheet } from './components/DetailSheet'
import { ElementPicker } from './components/ElementPicker'
import { MyCharactersView } from './components/MyCharactersView'
import { SettingsView } from './components/SettingsView'
import { TeamEditSheet } from './components/TeamEditSheet'
import { TeamView } from './components/TeamView'
import { charElement } from './lib/elements'
import { loadState, makeTeam, saveState } from './lib/store'
import type { AppState, Character, ElementKey } from './lib/types'
import {
  compareVersion,
  fetchLatestRelease,
  isNativeApp,
  nativeVersion,
  type ReleaseInfo,
} from './lib/updater'

const CHARS = rosterJson as unknown as Character[]
const VERSION = __APP_VERSION__
const TRAVELER_BOY = 'PlayerBoy'
const TRAVELER_GIRL = 'PlayerGirl'

type Tab = 'dex' | 'team' | 'mine' | 'me'

export default function App() {
  const [state, setState] = useState<AppState>(loadState)
  const [tab, setTab] = useState<Tab>('dex')
  const [detail, setDetail] = useState<Character | null>(null)
  const [editingTeam, setEditingTeam] = useState(false)
  const [pickingElement, setPickingElement] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [update, setUpdate] = useState<ReleaseInfo | null>(null)
  const toastTimer = useRef(0)

  useEffect(() => {
    saveState(state)
  }, [state])

  const notify = useCallback((msg: string) => {
    setToast(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 1900)
  }, [])

  const byAsset = useMemo(() => new Map(CHARS.map((c) => [c.asset, c])), [])
  const unowned = useMemo(() => new Set(state.unowned), [state.unowned])
  const team = state.teams.find((t) => t.id === state.activeTeamId) ?? state.teams[0]

  // 启动时静默检查一次更新
  useEffect(() => {
    if (!isNativeApp() || !state.autoCheckUpdate) return
    const repo = state.updateRepo
    if (!repo) return
    let alive = true
    ;(async () => {
      try {
        const current = await nativeVersion()
        if (!current) return
        const latest = await fetchLatestRelease(repo)
        if (alive && compareVersion(latest.version, current) > 0) setUpdate(latest)
      } catch {
        // 网络问题就静默忽略
      }
    })()
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggleOwned = (asset: string) => {
    setState((s) => {
      // 空 / 荧 是同一个旅行者，只能拥有其中一个
      const other = asset === TRAVELER_BOY ? TRAVELER_GIRL : asset === TRAVELER_GIRL ? TRAVELER_BOY : null
      if (s.unowned.includes(asset)) {
        // 变成「已拥有」
        let unowned = s.unowned.filter((a) => a !== asset)
        if (other && !unowned.includes(other)) unowned = [...unowned, other]
        return { ...s, unowned }
      }
      return { ...s, unowned: [...s.unowned, asset] }
    })
    navigator.vibrate?.(8)
  }

  const setMembers = (teamId: string, members: (string | null)[]) => {
    setState((s) => ({ ...s, teams: s.teams.map((t) => (t.id === teamId ? { ...t, members } : t)) }))
  }

  const addTeam = () => {
    setState((s) => {
      const t = makeTeam(`队伍 ${s.teams.length + 1}`)
      return { ...s, teams: [...s.teams, t], activeTeamId: t.id }
    })
    notify('已新建配队')
  }

  const renameTeam = (name: string) => {
    setState((s) => ({ ...s, teams: s.teams.map((t) => (t.id === s.activeTeamId ? { ...t, name } : t)) }))
  }

  const clearTeam = () => {
    setMembers(team.id, [null, null, null, null])
    notify('已清空当前配队')
  }

  const deleteTeam = () => {
    if (state.teams.length <= 1) {
      notify('至少保留一个配队')
      return
    }
    setState((s) => {
      const teams = s.teams.filter((t) => t.id !== s.activeTeamId)
      return { ...s, teams, activeTeamId: teams[0].id }
    })
  }

  const placeInTeam = (asset: string) => {
    const members = [...team.members]
    if (members.includes(asset)) {
      notify(`${byAsset.get(asset)?.name ?? ''} 已经在队伍里了`)
      return
    }
    const empty = members.indexOf(null)
    if (empty < 0) {
      notify('队伍已满，先移出一位')
      return
    }
    members[empty] = asset
    setMembers(team.id, members)
    notify(`已加入 ${byAsset.get(asset)?.name ?? ''}`)
  }

  /** 按账号里实际拥有的角色，重写图鉴的拥有状态 */
  const syncOwnedFromAccount = useCallback(
    (ids: number[]) => {
      const owned = new Set<string>()
      for (const id of ids) {
        const c = CHARS.find((x) => Number(x.id) === id)
        if (c) owned.add(c.asset)
      }
      setState((s) => ({ ...s, unowned: CHARS.filter((c) => !owned.has(c.asset)).map((c) => c.asset) }))
      notify(`已按账号同步图鉴：拥有 ${owned.size} 名角色`)
    },
    [notify],
  )

  const setAllOwned = (owned: boolean) => {
    setState((s) => {
      if (!owned) return { ...s, unowned: CHARS.map((c) => c.asset) }
      // 全部已拥有时，旅行者仍然只保留一个（默认保留原本拥有的那个）
      const keep = !s.unowned.includes(TRAVELER_BOY)
        ? TRAVELER_BOY
        : !s.unowned.includes(TRAVELER_GIRL)
          ? TRAVELER_GIRL
          : TRAVELER_BOY
      const other = keep === TRAVELER_BOY ? TRAVELER_GIRL : TRAVELER_BOY
      return { ...s, unowned: [other] }
    })
  }

  const resetAll = () => {
    const fresh = makeTeam('队伍 1')
    setState((s) => ({
      ...s,
      unowned: [],
      teams: [fresh],
      activeTeamId: fresh.id,
      travelerElement: 'anemo',
    }))
  }

  const pickElement = (el: ElementKey) => {
    setState((s) => ({ ...s, travelerElement: el }))
    setPickingElement(false)
    notify('旅行者元素已切换')
  }

  const openDetail = useCallback((c: Character) => setDetail(c), [])

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" />
          <h1>提瓦特小助手</h1>
        </div>
        <span className="ver">v{VERSION}</span>
      </header>

      <main className="app-main">
        {tab === 'dex' && (
          <DexView
            chars={CHARS}
            unowned={unowned}
            travelerElement={state.travelerElement}
            onToggle={toggleOwned}
            onOpen={openDetail}
            onPickElement={() => setPickingElement(true)}
          />
        )}
        {tab === 'team' && (
          <TeamView
            chars={CHARS}
            byAsset={byAsset}
            unowned={unowned}
            travelerElement={state.travelerElement}
            state={state}
            team={team}
            setMembers={setMembers}
            addTeam={addTeam}
            setActiveTeam={(id) => setState((s) => ({ ...s, activeTeamId: id }))}
            onEditTeam={() => setEditingTeam(true)}
            notify={notify}
          />
        )}
        {tab === 'mine' && (
          <MyCharactersView
            roster={CHARS}
            notify={notify}
            onSyncOwned={syncOwnedFromAccount}
            travelerGender={state.travelerGender}
          />
        )}
        {tab === 'me' && (
          <SettingsView
            version={VERSION}
            state={state}
            setAutoCheck={(v) => setState((s) => ({ ...s, autoCheckUpdate: v }))}
            setUpdateRepo={(v) => setState((s) => ({ ...s, updateRepo: v }))}
            setAllOwned={setAllOwned}
            setTravelerGender={(v) => setState((s) => ({ ...s, travelerGender: v }))}
            resetAll={resetAll}
            notify={notify}
            charCount={CHARS.length}
          />
        )}
      </main>

      {update && (
        <div className="update-banner" onClick={() => setTab('me')}>
          <span>发现新版本 v{update.version}</span>
          <b>去更新</b>
        </div>
      )}

      <nav className="tabbar">
        <TabButton active={tab === 'dex'} onClick={() => setTab('dex')} label="图鉴">
          <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8">
            <rect x="3.5" y="3.5" width="7" height="7" rx="1.6" />
            <rect x="13.5" y="3.5" width="7" height="7" rx="1.6" />
            <rect x="3.5" y="13.5" width="7" height="7" rx="1.6" />
            <rect x="13.5" y="13.5" width="7" height="7" rx="1.6" />
          </svg>
        </TabButton>
        <TabButton active={tab === 'team'} onClick={() => setTab('team')} label="配队">
          <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8">
            <circle cx="9" cy="8.4" r="3.2" />
            <path d="M3.4 20c.5-3.2 2.8-5 5.6-5s5.1 1.8 5.6 5" strokeLinecap="round" />
            <circle cx="17" cy="9.4" r="2.4" />
            <path d="M16 15.1c2.3.2 4 1.9 4.4 4.5" strokeLinecap="round" />
          </svg>
        </TabButton>
        <TabButton active={tab === 'mine'} onClick={() => setTab('mine')} label="我的角色">
          <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8">
            <circle cx="12" cy="8" r="3.6" />
            <path d="M4.6 20c.7-4 3.7-6.2 7.4-6.2s6.7 2.2 7.4 6.2" strokeLinecap="round" />
          </svg>
        </TabButton>
        <TabButton active={tab === 'me'} onClick={() => setTab('me')} label="设置">
          <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8">
            <circle cx="12" cy="12" r="3.2" />
            <path d="M12 3.2v2.3M12 18.5v2.3M3.2 12h2.3M18.5 12h2.3M5.9 5.9l1.6 1.6M16.5 16.5l1.6 1.6M18.1 5.9l-1.6 1.6M7.5 16.5l-1.6 1.6" strokeLinecap="round" />
          </svg>
        </TabButton>
      </nav>

      {detail && (
        <DetailSheet
          c={detail}
          element={charElement(detail, state.travelerElement)}
          owned={!unowned.has(detail.asset)}
          onToggle={() => toggleOwned(detail.asset)}
          onClose={() => setDetail(null)}
          onPickElement={detail.special === 'traveler' ? () => setPickingElement(true) : undefined}
          onAddToTeam={() => {
            placeInTeam(detail.asset)
            setDetail(null)
            setTab('team')
          }}
        />
      )}

      {pickingElement && (
        <ElementPicker
          current={state.travelerElement}
          onPick={pickElement}
          onClose={() => setPickingElement(false)}
        />
      )}

      {editingTeam && (
        <TeamEditSheet
          team={team}
          canDelete={state.teams.length > 1}
          onClose={() => setEditingTeam(false)}
          onRename={renameTeam}
          onClear={clearTeam}
          onDelete={deleteTeam}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}

function TabButton({
  active,
  onClick,
  label,
  children,
}: {
  active: boolean
  onClick: () => void
  label: string
  children: React.ReactNode
}) {
  return (
    <button className={`tab${active ? ' on' : ''}`} onClick={onClick}>
      {children}
      <span>{label}</span>
    </button>
  )
}
