import { useEffect, useState } from 'react'

type Field =
  | {
      kind: 'range'
      key: string
      label: string
      min: number
      max: number
      step: number
      def: number
      unit?: string
    }
  | { kind: 'color'; key: string; label: string; def: string }
  | { kind: 'select'; key: string; label: string; options: { label: string; value: string }[]; def: string }

type Group = { title: string; fields: Field[] }

const GROUPS: Group[] = [
  {
    title: '头像',
    fields: [
      {
        kind: 'select',
        key: '--ava-radius',
        label: '形状',
        options: [
          { label: '圆角方形', value: '10px' },
          { label: '圆形', value: '50%' },
        ],
        def: '50%',
      },
      { kind: 'range', key: '--avatar', label: '大小', min: 26, max: 56, step: 1, def: 35 },
      { kind: 'color', key: '--ava-bg-5', label: '底色 5★', def: '#b16e28' },
      { kind: 'color', key: '--ava-bg-4', label: '底色 4★', def: '#876dae' },
      { kind: 'color', key: '--ava-bg-3', label: '底色 3★', def: '#5593bc' },
    ],
  },
  {
    title: '武器',
    fields: [
      { kind: 'range', key: '--wicon', label: '图标大小', min: 20, max: 44, step: 1, def: 25 },
      { kind: 'color', key: '--wicon-bg-5', label: '底色 5★', def: '#c27726' },
      { kind: 'color', key: '--wicon-bg-4', label: '底色 4★', def: '#bb84d5' },
      { kind: 'color', key: '--wicon-bg-3', label: '底色 3★', def: '#5792bc' },
    ],
  },
  {
    title: '命座片',
    fields: [
      { kind: 'range', key: '--pip-w', label: '宽度', min: 2, max: 10, step: 0.5, def: 3 },
      { kind: 'range', key: '--pip-h', label: '高度', min: 3, max: 14, step: 0.5, def: 7 },
      { kind: 'range', key: '--pip-spread', label: '张开角度', min: 15, max: 90, step: 1, def: 50, unit: 'deg' },
      {
        kind: 'select',
        key: '--pip-mode',
        label: '距离模式',
        options: [
          { label: '自动贴头像', value: 'auto' },
          { label: '手动', value: 'manual' },
        ],
        def: 'auto',
      },
      { kind: 'range', key: '--pip-radius', label: '离圆心距离', min: 12, max: 32, step: 1, def: 21 },
      { kind: 'range', key: '--pip-shift-x', label: '整体X', min: -12, max: 12, step: 1, def: 0 },
      { kind: 'range', key: '--pip-shift-y', label: '整体Y', min: -12, max: 12, step: 1, def: 0 },
    ],
  },
  {
    title: '精炼条',
    fields: [
      { kind: 'range', key: '--ref-w', label: '宽度', min: 2, max: 14, step: 1, def: 5 },
      { kind: 'range', key: '--ref-h', label: '高度', min: 2, max: 10, step: 0.5, def: 5 },
      { kind: 'range', key: '--ref-shift-x', label: '位置X', min: -10, max: 10, step: 1, def: 1 },
    ],
  },
  {
    title: '列宽与间距',
    fields: [
      { kind: 'range', key: '--col-gap', label: '列间距', min: 0, max: 20, step: 1, def: 4 },
      { kind: 'range', key: '--col-lv', label: '等级列', min: 28, max: 56, step: 1, def: 36 },
      { kind: 'range', key: '--col-name', label: '名称列', min: 60, max: 160, step: 2, def: 92 },
      { kind: 'range', key: '--col-weapon', label: '武器列', min: 24, max: 60, step: 1, def: 30 },
      { kind: 'range', key: '--col-ref', label: '精炼列', min: 6, max: 24, step: 1, def: 10 },
      { kind: 'range', key: '--col-relic', label: '圣遗物列', min: 30, max: 90, step: 2, def: 50 },
      { kind: 'range', key: '--col-panel', label: '面板列', min: 40, max: 100, step: 2, def: 62 },
    ],
  },
  {
    title: '文字与排版',
    fields: [
      { kind: 'range', key: '--name-fs', label: '角色名字号', min: 10, max: 18, step: 0.5, def: 12.5 },
      { kind: 'range', key: '--skill-fs', label: '技能字号', min: 8, max: 14, step: 0.5, def: 10.5 },
      { kind: 'range', key: '--panel-fs', label: '面板字号', min: 8, max: 14, step: 0.5, def: 9.5 },
      { kind: 'range', key: '--relic-ico', label: '圣遗物图标', min: 16, max: 34, step: 1, def: 21 },
      { kind: 'range', key: '--row-pad', label: '行内边距', min: 2, max: 16, step: 1, def: 8 },
    ],
  },
]

const ALL: Field[] = GROUPS.flatMap((g) => g.fields)
const KEY = 'teyvat-team/tuner/v3'

type Values = Record<string, number | string>

const defaults = (): Values => {
  const base: Values = {}
  for (const f of ALL) base[f.key] = f.def
  return base
}

const unitOf = (f: Field) => (f.kind === 'range' ? f.unit ?? 'px' : '')

export function UiTuner({ onClose }: { onClose: () => void }) {
  const [values, setValues] = useState<Values>(() => {
    const base = defaults()
    try {
      const raw = localStorage.getItem(KEY)
      if (raw) {
        const saved = JSON.parse(raw) as Values
        for (const f of ALL) if (saved[f.key] !== undefined) base[f.key] = saved[f.key]
      }
    } catch {
      // ignore
    }
    return base
  })
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    头像: true,
    命座片: true,
  })
  const [tip, setTip] = useState('')

  useEffect(() => {
    const root = document.documentElement
    for (const [k, v] of Object.entries(values)) {
      if (k === '--pip-radius') continue
      const field = ALL.find((f) => f.key === k)
      const unit = field && field.kind === 'range' ? field.unit ?? 'px' : ''
      root.style.setProperty(k, typeof v === 'number' ? v + unit : String(v))
    }
    // 自动模式：半径跟着头像大小走，永远贴着头像边缘
    const auto = values['--pip-mode'] !== 'manual'
    root.style.setProperty(
      '--pip-radius',
      auto ? 'calc(var(--avatar) / 2 + 3px)' : Number(values['--pip-radius']) + 'px',
    )
    try {
      localStorage.setItem(KEY, JSON.stringify(values))
    } catch {
      // ignore
    }
  }, [values])

  const set = (key: string, v: number | string) => setValues((s) => ({ ...s, [key]: v }))

  const copy = async () => {
    const text = JSON.stringify(values)
    try {
      await navigator.clipboard.writeText(text)
      setTip('已复制到剪贴板')
    } catch {
      setTip('复制失败，长按下面文字手动复制')
    }
  }

  return (
    <div className="tuner">
      <div className="tuner-head">
        <b>UI 调参（实时生效）</b>
        <button className="btn" onClick={onClose}>
          收起
        </button>
      </div>
      {GROUPS.map((group) => {
        const open = openGroups[group.title] ?? false
        return (
          <div className="tuner-group" key={group.title}>
            <button
              className="tuner-group-head"
              onClick={() => setOpenGroups((s) => ({ ...s, [group.title]: !open }))}
            >
              <span>{group.title}</span>
              <em>{open ? '收起 ▲' : '展开 ▼'}</em>
            </button>
            {open &&
              group.fields.map((f) => (
                <label className="tuner-row" key={f.key}>
                  <span>{f.label}</span>
                  {f.kind === 'range' && (
                    <>
                      <input
                        type="range"
                        min={f.min}
                        max={f.max}
                        step={f.step}
                        value={Number(values[f.key])}
                        onChange={(e) => set(f.key, Number(e.target.value))}
                      />
                      <b>
                        {values[f.key]}
                        {unitOf(f) === 'deg' ? '°' : ''}
                      </b>
                    </>
                  )}
                  {f.kind === 'color' && (
                    <>
                      <input
                        type="color"
                        value={String(values[f.key])}
                        onChange={(e) => set(f.key, e.target.value)}
                      />
                      <b className="mono">{String(values[f.key])}</b>
                    </>
                  )}
                  {f.kind === 'select' && (
                    <>
                      <select value={String(values[f.key])} onChange={(e) => set(f.key, e.target.value)}>
                        {f.options.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                      <b />
                    </>
                  )}
                </label>
              ))}
          </div>
        )
      })}
      <div className="tuner-actions">
        <button className="btn" onClick={copy}>
          复制参数
        </button>
        <button
          className="btn"
          onClick={() => {
            setValues(defaults())
            setTip('已恢复默认')
          }}
        >
          恢复默认
        </button>
      </div>
      <textarea
        className="tuner-out"
        readOnly
        value={JSON.stringify(values)}
        onFocus={(e) => e.currentTarget.select()}
      />
      {tip && <p className="hint">{tip}</p>}
    </div>
  )
}
