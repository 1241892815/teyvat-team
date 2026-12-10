import { useEffect, useState } from 'react'

type Field =
  | { kind: 'range'; key: string; label: string; min: number; max: number; step: number; def: number }
  | { kind: 'color'; key: string; label: string; def: string }
  | { kind: 'select'; key: string; label: string; options: { label: string; value: string }[]; def: string }

const FIELDS: Field[] = [
  {
    kind: 'select',
    key: '--ava-radius',
    label: '头像形状',
    options: [
      { label: '圆角方形', value: '10px' },
      { label: '圆形', value: '50%' },
    ],
    def: '10px',
  },
  { kind: 'color', key: '--ava-bg-5', label: '头像底色 5★', def: '#c99b3e' },
  { kind: 'color', key: '--ava-bg-4', label: '头像底色 4★', def: '#7d55c8' },
  { kind: 'color', key: '--ava-bg-3', label: '头像底色 3★', def: '#4b7bbd' },
  { kind: 'color', key: '--wicon-bg-5', label: '武器底色 5★', def: '#b07f2a' },
  { kind: 'color', key: '--wicon-bg-4', label: '武器底色 4★', def: '#6a45b8' },
  { kind: 'color', key: '--wicon-bg-3', label: '武器底色 3★', def: '#3f6aa8' },
  { kind: 'range', key: '--pip-w', label: '命座片宽', min: 2, max: 10, step: 0.5, def: 3 },
  { kind: 'range', key: '--pip-h', label: '命座片高', min: 3, max: 14, step: 0.5, def: 8 },
  { kind: 'range', key: '--pip-shift-x', label: '命座位置X', min: -10, max: 10, step: 1, def: 0 },
  { kind: 'range', key: '--pip-shift-y', label: '命座位置Y', min: -10, max: 10, step: 1, def: 0 },
  { kind: 'range', key: '--ref-w', label: '精炼条宽', min: 2, max: 14, step: 1, def: 10 },
  { kind: 'range', key: '--ref-h', label: '精炼条高', min: 2, max: 10, step: 0.5, def: 3 },
  { kind: 'range', key: '--ref-shift-x', label: '精炼条位置X', min: -10, max: 10, step: 1, def: 0 },
  { kind: 'range', key: '--avatar', label: '头像大小', min: 26, max: 56, step: 1, def: 34 },
  { kind: 'range', key: '--name-fs', label: '角色名字号', min: 10, max: 18, step: 0.5, def: 12.5 },
  { kind: 'range', key: '--skill-fs', label: '技能字号', min: 8, max: 14, step: 0.5, def: 10 },
  { kind: 'range', key: '--wicon', label: '武器图标', min: 20, max: 44, step: 1, def: 26 },
  { kind: 'range', key: '--relic-ico', label: '圣遗物图标', min: 16, max: 34, step: 1, def: 22 },
  { kind: 'range', key: '--panel-fs', label: '面板字号', min: 8, max: 14, step: 0.5, def: 9.5 },
  { kind: 'range', key: '--row-pad', label: '行内边距', min: 2, max: 16, step: 1, def: 7 },
]

const KEY = 'teyvat-team/tuner/v2'

type Values = Record<string, number | string>

const defaults = (): Values => {
  const base: Values = {}
  for (const f of FIELDS) base[f.key] = f.def
  return base
}

export function UiTuner({ onClose }: { onClose: () => void }) {
  const [values, setValues] = useState<Values>(() => {
    const base = defaults()
    try {
      const raw = localStorage.getItem(KEY)
      if (raw) {
        const saved = JSON.parse(raw) as Values
        for (const f of FIELDS) if (saved[f.key] !== undefined) base[f.key] = saved[f.key]
      }
    } catch {
      // ignore
    }
    return base
  })
  const [tip, setTip] = useState('')

  useEffect(() => {
    for (const [k, v] of Object.entries(values)) {
      document.documentElement.style.setProperty(k, typeof v === 'number' ? v + 'px' : v)
    }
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
      {FIELDS.map((f) => (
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
              <b>{values[f.key]}</b>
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
