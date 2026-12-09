import { useEffect, useRef, useState } from 'react'
import { iconUrl } from '../lib/assets'
import { RESONANCE, charElement, elementMeta } from '../lib/elements'
import type { AppState, Character, ElementKey, Team } from '../lib/types'
import { ElementIcon } from './ElementIcon'

type Source =
  | { kind: 'roster'; asset: string }
  | { kind: 'slot'; asset: string; index: number }
  | { kind: 'empty'; index: number }

interface Press {
  src: Source
  x: number
  y: number
  id: number
  timer: number
  active: boolean
}

interface Props {
  chars: Character[]
  byAsset: Map<string, Character>
  unowned: Set<string>
  travelerElement: ElementKey
  state: AppState
  team: Team
  setMembers: (teamId: string, members: (string | null)[]) => void
  addTeam: () => void
  setActiveTeam: (id: string) => void
  onEditTeam: () => void
  notify: (msg: string) => void
}

function slotAt(x: number, y: number): number | null {
  const el = document.elementFromPoint(x, y)
  const slot = el?.closest('[data-slot]') as HTMLElement | null
  if (!slot) return null
  const i = Number(slot.dataset.slot)
  return Number.isInteger(i) ? i : null
}

export function TeamView({
  chars,
  byAsset,
  unowned,
  travelerElement,
  state,
  team,
  setMembers,
  addTeam,
  setActiveTeam,
  onEditTeam,
  notify,
}: Props) {
  const press = useRef<Press | null>(null)
  const [drag, setDrag] = useState<{ asset: string; x: number; y: number; from: number | null } | null>(null)
  const [hover, setHover] = useState<number | null>(null)

  const blockTouch = (e: TouchEvent) => e.preventDefault()

  const clearPress = () => {
    const p = press.current
    if (p?.timer) window.clearTimeout(p.timer)
    press.current = null
    document.removeEventListener('touchmove', blockTouch)
    setDrag(null)
    setHover(null)
  }

  const applyMembers = (members: (string | null)[]) => setMembers(team.id, members)

  const addToTeam = (asset: string) => {
    const members = [...team.members]
    const existing = members.indexOf(asset)
    const name = byAsset.get(asset)?.name ?? asset
    if (existing >= 0) {
      members[existing] = null
      applyMembers(members)
      notify(`已从队伍移除 ${name}`)
      return
    }
    const empty = members.indexOf(null)
    if (empty < 0) {
      notify('队伍已满，先移出一位')
      return
    }
    members[empty] = asset
    applyMembers(members)
  }

  const drop = (src: Source, target: number) => {
    const members = [...team.members]
    if (src.kind === 'slot') {
      if (src.index === target) return
      const tmp = members[target]
      members[target] = members[src.index]
      members[src.index] = tmp
      applyMembers(members)
      navigator.vibrate?.(10)
      return
    }
    if (src.kind === 'roster') {
      const dup = members.indexOf(src.asset)
      if (dup >= 0) members[dup] = null
      members[target] = src.asset
      applyMembers(members)
      navigator.vibrate?.(10)
    }
  }

  const beginPress = (e: React.PointerEvent, src: Source) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    clearPress()
    const p: Press = { src, x: e.clientX, y: e.clientY, id: e.pointerId, timer: 0, active: false }
    press.current = p
    if (src.kind !== 'empty') {
      p.timer = window.setTimeout(() => {
        const cur = press.current
        if (!cur) return
        cur.active = true
        cur.timer = 0
        setDrag({ asset: src.asset, x: cur.x, y: cur.y, from: src.kind === 'slot' ? src.index : null })
        navigator.vibrate?.(12)
        document.addEventListener('touchmove', blockTouch, { passive: false })
      }, 180)
    }
  }

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const p = press.current
      if (!p || e.pointerId !== p.id) return
      const dist = Math.hypot(e.clientX - p.x, e.clientY - p.y)
      if (!p.active) {
        if (dist > 9) clearPress()
        return
      }
      e.preventDefault()
      const asset = p.src.kind === 'empty' ? '' : p.src.asset
      setDrag({ asset, x: e.clientX, y: e.clientY, from: p.src.kind === 'slot' ? p.src.index : null })
      setHover(slotAt(e.clientX, e.clientY))
    }

    const onUp = (e: PointerEvent) => {
      const p = press.current
      if (!p || e.pointerId !== p.id) return
      const wasActive = p.active
      const dist = Math.hypot(e.clientX - p.x, e.clientY - p.y)
      const target = wasActive ? slotAt(e.clientX, e.clientY) : null
      const src = p.src
      clearPress()
      if (wasActive) {
        if (target != null) drop(src, target)
        return
      }
      if (dist > 12) return
      // 轻点
      if (src.kind === 'roster') addToTeam(src.asset)
      else if (src.kind === 'slot') {
        const members = [...team.members]
        members[src.index] = null
        applyMembers(members)
        notify(`已移出 ${byAsset.get(src.asset)?.name ?? ''}`)
      } else notify('按住下方角色拖到这里，或直接点角色头像快速放入')
    }

    const onCancel = () => clearPress()

    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      document.removeEventListener('touchmove', blockTouch)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team, byAsset, notify])

  const counts = new Map<string, number>()
  for (const asset of team.members) {
    if (!asset) continue
    const c = byAsset.get(asset)
    if (!c) continue
    const el = charElement(c, travelerElement)
    counts.set(el, (counts.get(el) ?? 0) + 1)
  }
  const resonances = [...counts.entries()].filter(([, n]) => n >= 2).map(([el]) => el as Character['element'])
  const filled = team.members.filter(Boolean).length

  return (
    <div className="view team-view">
      <div className="team-bar">
        <div className="team-chips">
          {state.teams.map((t) => (
            <button
              key={t.id}
              className={`team-chip${t.id === team.id ? ' on' : ''}`}
              onClick={() => setActiveTeam(t.id)}
            >
              {t.name}
            </button>
          ))}
          <button className="team-chip add" onClick={addTeam} aria-label="新建配队">
            ＋ 新建
          </button>
        </div>
        <button className="icon-btn" onClick={onEditTeam} aria-label="编辑当前配队">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9">
            <path d="M4 20h4l10-10-4-4L4 16v4z" strokeLinejoin="round" />
            <path d="m14.5 5.5 4 4" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <div className="panel">
        <div className="slots">
          {[0, 1, 2, 3].map((i) => {
            const asset = team.members[i]
            const c = asset ? byAsset.get(asset) : undefined
            const isHover = hover === i
            return (
              <div
                key={i}
                data-slot={i}
                className={`slot${isHover ? ' hover' : ''}${c ? ' filled' : ''}`}
                style={
                  c
                    ? ({ '--el': elementMeta(charElement(c, travelerElement)).color } as React.CSSProperties)
                    : undefined
                }
                onPointerDown={(e) =>
                  beginPress(e, c ? { kind: 'slot', asset: c.asset, index: i } : { kind: 'empty', index: i })
                }
                onContextMenu={(e) => e.preventDefault()}
              >
                {c ? (
                  <>
                    <img src={iconUrl(c)} alt={c.name} draggable={false} className={unowned.has(c.asset) ? 'dim' : ''} />
                    <span className="slot-el">
                      <ElementIcon element={charElement(c, travelerElement)} size={10} />
                    </span>
                  </>
                ) : (
                  <span className="slot-plus">＋</span>
                )}
                <span className="slot-name">{c ? c.name : '空位'}</span>
              </div>
            )
          })}
        </div>

        <div className="resonance">
          <span className="res-label">队伍 {filled}/4</span>
          {resonances.length === 0 ? (
            <span className="res-empty">两名同元素角色可触发共鸣</span>
          ) : (
            resonances.map((el) => (
              <span key={el} className="res-item" style={{ color: elementMeta(el).color }}>
                {RESONANCE[el].name}
                <em>{RESONANCE[el].desc}</em>
              </span>
            ))
          )}
        </div>
      </div>

      <div className="strip-head">
        <span>全部角色</span>
        <span className="strip-tip">按住拖到空位 · 轻点快速放入</span>
      </div>

      <div className="roster-strip" onContextMenu={(e) => e.preventDefault()}>
        {chars.map((c) => (
          <div
            key={c.asset}
            className={`rcard${unowned.has(c.asset) ? ' is-unowned' : ''}${
              team.members.includes(c.asset) ? ' in-team' : ''
            }`}
            style={{ '--el': elementMeta(charElement(c, travelerElement)).color } as React.CSSProperties}
            onPointerDown={(e) => beginPress(e, { kind: 'roster', asset: c.asset })}
          >
            <img src={iconUrl(c)} alt={c.name} loading="lazy" decoding="async" draggable={false} />
            <span className="rcard-name">{c.name}</span>
          </div>
        ))}
        <div className="strip-tail" />
      </div>

      {drag && drag.asset && byAsset.get(drag.asset) && (
        <div className="drag-ghost" style={{ left: drag.x, top: drag.y }}>
          <img src={iconUrl(byAsset.get(drag.asset)!)} alt="" draggable={false} />
        </div>
      )}
    </div>
  )
}
