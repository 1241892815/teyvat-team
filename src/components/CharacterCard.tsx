import type { CSSProperties } from 'react'
import { iconUrl } from '../lib/assets'
import { elementMeta } from '../lib/elements'
import type { Character } from '../lib/types'
import { usePress } from '../lib/press'
import { ElementIcon } from './ElementIcon'

interface Props {
  c: Character
  owned: boolean
  onToggle: () => void
  onOpen?: () => void
}

export function CharacterCard({ c, owned, onToggle, onOpen }: Props) {
  const press = usePress({ onTap: onToggle, onLongPress: onOpen })
  const meta = elementMeta(c.element)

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
          <ElementIcon element={c.element} size={11} />
        </span>
        <span className="card-stars" aria-hidden>
          {'★'.repeat(c.rarity)}
        </span>
        {!owned && <span className="card-dim">未拥有</span>}
      </div>
      <div className="card-name">{c.name}</div>
    </div>
  )
}
