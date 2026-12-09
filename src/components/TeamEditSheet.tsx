import { useState } from 'react'
import type { Team } from '../lib/types'

interface Props {
  team: Team
  onClose: () => void
  onRename: (name: string) => void
  onClear: () => void
  onDelete: () => void
  canDelete: boolean
}

export function TeamEditSheet({ team, onClose, onRename, onClear, onDelete, canDelete }: Props) {
  const [name, setName] = useState(team.name)

  return (
    <div className="sheet-mask" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>编辑配队</h3>
        <label className="field">
          <span>名称</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={12} />
        </label>
        <div className="modal-actions">
          <button
            className="btn primary"
            onClick={() => {
              const trimmed = name.trim()
              if (trimmed) onRename(trimmed)
              onClose()
            }}
          >
            保存
          </button>
          <button
            className="btn"
            onClick={() => {
              onClear()
              onClose()
            }}
          >
            清空角色
          </button>
          <button
            className="btn danger"
            disabled={!canDelete}
            onClick={() => {
              onDelete()
              onClose()
            }}
          >
            删除配队
          </button>
        </div>
        <p className="modal-hint">至少保留一个配队</p>
      </div>
    </div>
  )
}
