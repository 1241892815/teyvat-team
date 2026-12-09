import { ELEMENTS } from '../lib/elements'
import type { ElementKey } from '../lib/types'
import { ElementIcon } from './ElementIcon'

interface Props {
  current: ElementKey
  onPick: (el: ElementKey) => void
  onClose: () => void
}

export function ElementPicker({ current, onPick, onClose }: Props) {
  return (
    <div className="sheet-mask picker-mask" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>旅行者的元素</h3>
        <div className="element-grid">
          {ELEMENTS.map((e) => (
            <button
              key={e.key}
              className={`element-pick${e.key === current ? ' on' : ''}`}
              style={{ '--el': e.color, '--el-rgb': e.rgb } as React.CSSProperties}
              onClick={() => onPick(e.key)}
            >
              <ElementIcon element={e.key} size={22} />
              <span>{e.name}</span>
            </button>
          ))}
        </div>
        <p className="modal-hint">奇偶·男性 / 奇偶·女性 的元素会跟着一起变</p>
      </div>
    </div>
  )
}
