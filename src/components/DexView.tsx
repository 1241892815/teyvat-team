import { useMemo, useState } from 'react'
import { ELEMENTS, charElement } from '../lib/elements'
import type { Character, ElementKey } from '../lib/types'
import { CharacterCard } from './CharacterCard'

interface Props {
  chars: Character[]
  unowned: Set<string>
  travelerElement: ElementKey
  onToggle: (asset: string) => void
  onOpen: (c: Character) => void
  onPickElement: () => void
}

export function DexView({
  chars,
  unowned,
  travelerElement,
  onToggle,
  onOpen,
  onPickElement,
}: Props) {
  const [query, setQuery] = useState('')
  const [element, setElement] = useState<ElementKey | 'all'>('all')
  const [rarity, setRarity] = useState<0 | 4 | 5>(0)
  const [ownedFilter, setOwnedFilter] = useState<'all' | 'owned' | 'missing'>('all')

  const list = useMemo(() => {
    const q = query.trim()
    return chars.filter((c) => {
      if (element !== 'all' && charElement(c, travelerElement) !== element) return false
      if (rarity && c.rarity !== rarity) return false
      if (ownedFilter === 'missing' && !unowned.has(c.asset)) return false
      if (ownedFilter === 'owned' && unowned.has(c.asset)) return false
      if (q && !c.name.includes(q)) return false
      return true
    })
  }, [chars, query, element, rarity, ownedFilter, unowned, travelerElement])

  const ownedCount = chars.length - chars.filter((c) => unowned.has(c.asset)).length

  return (
    <div className="view">
      <div className="dex-head">
        <div className="search">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
            <circle cx="11" cy="11" r="6.4" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="m16 16 4.2 4.2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索角色"
            inputMode="search"
            enterKeyHint="search"
          />
          {query && (
            <button className="search-clear" onClick={() => setQuery('')} aria-label="清空">
              ×
            </button>
          )}
        </div>

        <div className="chips">
          <button
            className={`chip${element === 'all' ? ' on' : ''}`}
            onClick={() => setElement('all')}
          >
            全部
          </button>
          {ELEMENTS.map((e) => (
            <button
              key={e.key}
              className={`chip${element === e.key ? ' on' : ''}`}
              style={{ '--chip': e.color } as React.CSSProperties}
              onClick={() => setElement(element === e.key ? 'all' : e.key)}
            >
              <span className="chip-dot" />
              {e.name}
            </button>
          ))}
        </div>

        <div className="chips chips-sub">
          {([0, 5, 4] as const).map((r) => (
            <button
              key={r}
              className={`chip small${rarity === r ? ' on' : ''}`}
              onClick={() => setRarity(r)}
            >
              {r === 0 ? '不限星级' : `${r} 星`}
            </button>
          ))}
          <button
            className={`chip small${ownedFilter === 'owned' ? ' on' : ''}`}
            onClick={() => setOwnedFilter(ownedFilter === 'owned' ? 'all' : 'owned')}
          >
            只显示已拥有
          </button>
          <button
            className={`chip small${ownedFilter === 'missing' ? ' on danger' : ''}`}
            onClick={() => setOwnedFilter(ownedFilter === 'missing' ? 'all' : 'missing')}
          >
            只看未拥有
          </button>
        </div>

        <div className="dex-stat">
          共 {chars.length} 名 · 已拥有 {ownedCount} · 未拥有 {chars.length - ownedCount}
          <span className="dex-tip">点按标记拥有 · 长按看立绘 · 双击旅行者换元素</span>
        </div>
      </div>

      <div className="grid">
        {list.map((c) => (
          <CharacterCard
            key={c.asset}
            c={c}
            element={charElement(c, travelerElement)}
            owned={!unowned.has(c.asset)}
            onToggle={() => onToggle(c.asset)}
            onOpen={() => onOpen(c)}
            onPickElement={c.special === 'traveler' ? onPickElement : undefined}
          />
        ))}
      </div>

      {list.length === 0 && <div className="empty">没有符合条件的角色</div>}
      <div className="tail-space" />
    </div>
  )
}
