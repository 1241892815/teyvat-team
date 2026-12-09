import { useState } from 'react'
import { splashPreviewUrl, splashUrl } from '../lib/assets'
import { elementMeta } from '../lib/elements'
import type { Character } from '../lib/types'
import { ElementIcon } from './ElementIcon'

interface Props {
  c: Character
  owned: boolean
  onToggle: () => void
  onClose: () => void
  onAddToTeam: () => void
}

export function DetailSheet({ c, owned, onToggle, onClose, onAddToTeam }: Props) {
  const meta = elementMeta(c.element)
  const [loaded, setLoaded] = useState(false)

  return (
    <div className="sheet-mask" onClick={onClose}>
      <div className="detail" onClick={(e) => e.stopPropagation()}>
        <div className={`detail-art${loaded ? ' loaded' : ''}`} style={{ background: `radial-gradient(120% 80% at 50% 10%, rgba(${meta.rgb},0.28), transparent 70%)` }}>
          {!loaded && <div className="spinner" />}
          <img
            src={splashPreviewUrl(c)}
            alt={c.name}
            onLoad={() => setLoaded(true)}
            onError={(e) => {
              const img = e.currentTarget
              if (img.dataset.fallback !== '1') {
                img.dataset.fallback = '1'
                img.src = splashUrl(c)
              }
            }}
          />
          <button className="detail-close" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>

        <div className="detail-info">
          <div className="detail-title">
            <h2>{c.name}</h2>
            <span className="detail-el" style={{ color: meta.color, background: `rgba(${meta.rgb},0.14)` }}>
              <ElementIcon element={c.element} size={12} />
              {meta.name}
            </span>
          </div>
          <div className="detail-meta">
            <span className="stars" style={{ color: c.rarity === 5 ? '#e9c069' : '#a983d8' }}>
              {'★'.repeat(c.rarity)}
            </span>
            <span>{c.weapon}</span>
          </div>

          <div className="detail-actions">
            <button className={`btn${owned ? '' : ' ghost'}`} onClick={onToggle}>
              {owned ? '标记为未拥有' : '标记为已拥有'}
            </button>
            <button className="btn primary" onClick={onAddToTeam}>
              放入当前队伍
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
