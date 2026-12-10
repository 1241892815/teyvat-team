import { useEffect, useState } from 'react'

/** 可调的列表页参数（对应 styles.css 里的 CSS 变量） */
const FIELDS = [
  { key: '--avatar', label: '头像大小', min: 26, max: 56, step: 1, def: 34 },
  { key: '--name-fs', label: '角色名字号', min: 10, max: 18, step: 0.5, def: 12.5 },
  { key: '--skill-fs', label: '技能字号', min: 8, max: 14, step: 0.5, def: 10 },
  { key: '--wicon', label: '武器图标', min: 20, max: 44, step: 1, def: 26 },
  { key: '--pip', label: '命座点大小', min: 2, max: 8, step: 0.5, def: 3 },
  { key: '--relic-ico', label: '圣遗物图标', min: 16, max: 34, step: 1, def: 22 },
  { key: '--panel-fs', label: '面板字号', min: 8, max: 14, step: 0.5, def: 9.5 },
  { key: '--row-pad', label: '行内边距', min: 2, max: 16, step: 1, def: 7 },
] as const

const KEY = 'teyvat-team/tuner/v1'

type Values = Record<string, number>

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
        for (const f of FIELDS) if (typeof saved[f.key] === 'number') base[f.key] = saved[f.key]
      }
    } catch {
      // ignore
    }
    return base
  })
  const [tip, setTip] = useState('')

  useEffect(() => {
    for (const [k, v] of Object.entries(values)) {
      document.documentElement.style.setProperty(k, v + 'px')
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(values))
    } catch {
      // ignore
    }
  }, [values])

  const reset = () => {
    const base = defaults()
    setValues(base)
    setTip('已恢复默认')
  }

  const copy = async () => {
    const text = JSON.stringify(values)
    try {
      await navigator.clipboard.writeText(text)
      setTip('已复制到剪贴板')
    } catch {
      setTip('复制失败，长按下面这行文字手动复制')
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
          <input
            type="range"
            min={f.min}
            max={f.max}
            step={f.step}
            value={values[f.key]}
            onChange={(e) => setValues({ ...values, [f.key]: Number(e.target.value) })}
          />
          <b>{values[f.key]}</b>
        </label>
      ))}
      <div className="tuner-actions">
        <button className="btn" onClick={copy}>
          复制参数
        </button>
        <button className="btn" onClick={reset}>
          恢复默认
        </button>
      </div>
      <textarea className="tuner-out" readOnly value={JSON.stringify(values)} onFocus={(e) => e.currentTarget.select()} />
      {tip && <p className="hint">{tip}</p>}
    </div>
  )
}
