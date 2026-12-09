import { useEffect, useRef, type CSSProperties } from 'react'
import { iconUrl } from '../lib/assets'
import { elementMeta } from '../lib/elements'
import type { Character, ElementKey } from '../lib/types'
import { usePress } from '../lib/press'
import { ElementIcon } from './ElementIcon'

interface Props {
  c: Character
  /** 实际展示的元素（旅行者会随当前选择变化） */
  element: ElementKey
  owned: boolean
  onToggle: () => void
  onOpen?: () => void
  /** 只有旅行者传：双击切换元素 */
  onPickElement?: () => void
}

export function CharacterCard({ c, element, owned, onToggle, onOpen, onPickElement }: Props) {
  const tapTimer = useRef(0)
  const lastTap = useRef(0)

  useEffect(() => () => window.clearTimeout(tapTimer.current), [])

  const handleTap = () => {
    if (!onPickElement) {
      onToggle()
      return
    }
    // 旅行者：等 320ms 看是不是双击，避免单击时切换拥有状态
    const now = Date.now()
    if (now - lastTap.current < 320) {
      window.clearTimeout(tapTimer.current)
      lastTap.current = 0
      onPickElement()
      return
    }
    lastTap.current = now
    tapTimer.current = window.setTimeout(() => onToggle(), 320)
  }

  const press = usePress({ onTap: handleTap, onLongPress: onOpen })
  const meta = elementMeta(element)

  return (
    <div
      className={`card${owned ? '' : ' is-unowned'}`}
      style={
        {
          '--el': meta.color,
          '--rarity': c.rarity === 5 ? '#e9c069' : '#a983d8',
        } as CSSProperties
      }
      role="button"
      tabIndex={0}
      aria-label={`${c.name}${owned ? '' : '，未拥有'}`}
      {...press}
    >
      <div className="card-art">
        <img src={iconUrl(c)} alt="" loading="lazy" decoding="async" draggable={false} />
        <span className="card-el">
          <ElementIcon element={element} size={11} />
        </span>
        <span className="card-stars" aria-hidden>
          {'★'.repeat(c.rarity)}
        </span>
        {c.special === 'traveler' && (
          <span className="card-special" title="双击切换元素">
            ⇄
          </span>
        )}
        {!owned && <span className="card-dim">未拥有</span>}
      </div>
      <div className="card-name">{c.name}</div>
    </div>
  )
}
