import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  artifactScore,
  loadAccount,
  normalizeCookie,
  propName,
  saveAccount,
  type AccountBinding,
} from '../lib/account'
import {
  SERVERS,
  fetchCharacterDetails,
  diagnose,
  fetchCharacterList,
  fetchOverview,
  fetchRoles,
  loginWithMiyoushe,
  serverFromUid,
  upgradeCookie,
  upgradeFromStoken,
  type ProbeResult,
  type AvatarSummary,
  type CharacterDetail,
} from '../lib/hoyolab'
import gearRaw from '../data/gear.json'
import type { Character } from '../lib/types'
import { fetchEnka } from '../lib/enka'
import {
  loadImported,
  parseImportFile,
  saveImported,
  type ImportedArtifact,
  type ImportedWeapon,
} from '../lib/importer'
import {
  characterKeyById,
  computePanel,
  constellationIcons,
  mainStatValue,
  relicIcon,
  talentIcons,
  weaponIcon,
} from '../lib/panel'
import { createQrLogin, hasStoken, pollQrLogin } from '../lib/qrlogin'
import { UiTuner } from './UiTuner'
import QRCode from 'qrcode'
import { isNativeApp } from '../lib/updater'

const GEAR = gearRaw as { characters: Record<string, { id: number; name: string }> }

const STAT_PATHS: Record<string, string> = {
  hp: 'M12 20s-7-4.6-7-9.4A4.1 4.1 0 0 1 12 7.6a4.1 4.1 0 0 1 7 3C19 15.4 12 20 12 20z',
  atk: 'M4 20l7-7m-1.4-4.6L19 3l2 2-5.4 9.4M9 9l6 6',
  def: 'M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z',
  em: 'M12 3l2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4z',
  crit: 'M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2-5.6-3.1-5.6 3.1 1.2-6.2L4.6 9.5l6.3-.8z',
  critdmg: 'M12 2l1.8 4.4L18 4l-2.4 4.2L20 10l-4.4 1.8L18 16l-4.2-2.4L12 18l-1.8-4.4L6 16l2.4-4.2L4 10l4.4-1.8L6 4l4.2 2.4z',
  er: 'M13 2L4 14h6l-1 8 9-12h-6z',
  heal: 'M12 4v16M4 12h16',
  dmg: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z',
  phys: 'M5 19l9-9m0 0l3-3 3 3-3 3m-3-3l-3 3',
}

/** 中文词条名 → 图标 key */
const STAT_GLYPH: [string, string][] = [
  ['生命', 'hp'],
  ['攻击', 'atk'],
  ['防御', 'def'],
  ['精通', 'em'],
  ['暴击率', 'crit'],
  ['暴击伤害', 'critdmg'],
  ['充能', 'er'],
  ['治疗', 'heal'],
  ['物理', 'phys'],
  ['元素伤害', 'dmg'],
]

function statGlyph(name: string): string {
  for (const [key, glyph] of STAT_GLYPH) if (name.includes(key)) return glyph
  return 'dmg'
}

function StatGlyph({ name }: { name: string }) {
  return (
    <svg className="stat-glyph" viewBox="0 0 24 24" aria-hidden>
      <path d={STAT_PATHS[statGlyph(name)] ?? STAT_PATHS.dmg} />
    </svg>
  )
}

/** 图标加载失败自动重试一次（Enka 并发多时会偶发失败） */
function LazyIcon({ src, className, alt = '' }: { src: string; className?: string; alt?: string }) {
  const [current, setCurrent] = useState(src)
  const tried = useRef(false)
  useEffect(() => {
    setCurrent(src)
    tried.current = false
  }, [src])
  if (!src) return null
  return (
    <img
      className={className}
      src={current}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => {
        if (tried.current) return
        tried.current = true
        window.setTimeout(() => setCurrent(src + (src.includes('?') ? '&' : '?') + 'r=1'), 1200)
      }}
    />
  )
}

function StatIcon({ kind }: { kind: 'atk' | 'crit' | 'er' }) {
  return (
    <svg className="stat-icon" viewBox="0 0 24 24" aria-hidden>
      <path d={STAT_PATHS[kind]} />
    </svg>
  )
}

/** 读文件：WebView 老版本可能没有 File.text()，留一个 FileReader 兜底 */
async function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') return await file.text()
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('读取文件失败，换个文件管理器再试'))
    reader.readAsText(file, 'utf-8')
  })
}

/** GOOD 的角色 key（PascalCase）→ 中文名 */
function byKeyName(key: string): string {
  if (!key) return ''
  const norm = key.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (norm === 'traveler') return '旅行者'
  return GEAR.characters[norm]?.name ?? key
}

interface Props {
  roster: Character[]
  notify: (msg: string) => void
  /** 用账号里实际拥有的角色，重写图鉴的拥有状态 */
  onSyncOwned: (ids: number[]) => void
  /** 旅行者显示为空还是荧 */
  travelerGender: 'boy' | 'girl'
}

export function MyCharactersView({ roster, notify, onSyncOwned, travelerGender }: Props) {
  const syncOnNextLoad = useRef(false)
  const [binding, setBinding] = useState<AccountBinding | null>(() => loadAccount())
  const [cookieInput, setCookieInput] = useState('')
  const [uidInput, setUidInput] = useState('')
  const [bundle, setBundle] = useState<{
    weapons: ImportedWeapon[]
    artifacts: ImportedArtifact[]
    achievements: { done: number; total: number }
  } | null>(null)
  const [subTab, setSubTab] = useState<'chars' | 'weapons' | 'artifacts' | 'achievements'>('chars')
  const [tunerOpen, setTunerOpen] = useState(false)
  const [query, setQuery] = useState('')
  const weaponGroups = useMemo(() => {
    if (!bundle) return [] as [string, ImportedWeapon[]][]
    const q = query.trim()
    const map = new Map<string, ImportedWeapon[]>()
    for (const w of bundle.weapons) {
      if (q && !w.name.includes(q)) continue
      const t = w.type || '其他'
      const list = map.get(t) ?? []
      list.push(w)
      map.set(t, list)
    }
    const order = ['单手剑', '双手剑', '弓', '法器', '长柄武器', '其他']
    for (const list of map.values()) list.sort((a, b) => b.rarity - a.rarity || b.level - a.level)
    return [...map.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
  }, [bundle, query])
  const artifactGroups = useMemo(() => {
    if (!bundle) return [] as [string, ImportedArtifact[]][]
    const q = query.trim()
    const map = new Map<string, ImportedArtifact[]>()
    for (const a of bundle.artifacts) {
      if (q && !a.setName.includes(q)) continue
      const list = map.get(a.setName) ?? []
      list.push(a)
      map.set(a.setName, list)
    }
    for (const list of map.values()) list.sort((x, y) => y.cv - x.cv)
    return [...map.entries()].sort((a, b) => b[1].length - a[1].length)
  }, [bundle, query])
  const [qrImage, setQrImage] = useState('')
  const [qrState, setQrState] = useState('')
  const qrTimer = useRef(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [avatars, setAvatars] = useState<AvatarSummary[]>([])
  const [details, setDetails] = useState<Record<number, CharacterDetail>>({})
  const [selected, setSelected] = useState<CharacterDetail | null>(null)
  const [activeDays, setActiveDays] = useState<number | null>(null)
  const [diagnostics, setDiagnostics] = useState<ProbeResult[]>([])

  const byId = new Map(roster.map((c) => [Number(c.id), c]))
  // 旅行者在数据里只有一条记录，显示哪张卡由性别设置决定
  const travelerId = travelerGender === 'boy' ? 10000005 : 10000007
  const travelerEntry = byId.get(travelerId)
  const savedAvatar = travelerEntry ? `https://enka.network/ui/${travelerEntry.icon}.png` : ''
  const isTravelerId = (id: number) => id === 10000005 || id === 10000007
  const localOf = (id: number) => byId.get(isTravelerId(id) ? travelerId : id)

  const avatarUrl = (a: AvatarSummary): string => {
    const fromApi = (a as { image?: string }).image
    if (fromApi) return `https://enka.network/ui/${fromApi}.png`
    const local = localOf(a.id)
    return local ? `https://enka.network/ui/${local.icon}.png` : ''
  }

  const loadData = useCallback(
    async (b: AccountBinding) => {
      setLoading(true)
      setError('')
      try {
        if (b.mode === 'import') {
          const stored = await loadImported()
          if (!stored || stored.characters.length === 0) {
            throw new Error('还没有导入过角色数据，点上面的按钮选一个 JSON 文件')
          }
          const map: Record<number, CharacterDetail> = {}
          for (const c of stored.characters) {
            map[c.id] = { ...c, name: localOf(c.id)?.name || c.name || `#${c.id}` }
          }
          setAvatars(
            stored.characters.map((c) => ({
              id: c.id,
              level: c.level,
              rarity: c.rarity,
              actived_constellation_num: c.actived_constellation_num,
              fetter: c.fetter,
            })),
          )
          setDetails(map)
          setActiveDays(null)
          setBundle({
            weapons: stored.weapons ?? [],
            artifacts: stored.artifacts ?? [],
            achievements: stored.achievements ?? { done: 0, total: 0 },
          })
          return
        }

        if (b.mode === 'uid') {
          const { characters } = await fetchEnka(b.uid)
          const map: Record<number, CharacterDetail> = {}
          for (const c of characters) {
            // Enka 不带中文名，用图鉴里的名字补齐
            map[c.id] = { ...c, name: byId.get(c.id)?.name ?? `#${c.id}` }
          }
          setAvatars(
            characters.map((c) => ({
              id: c.id,
              level: c.level,
              rarity: c.rarity,
              actived_constellation_num: c.actived_constellation_num,
              fetter: c.fetter,
            })),
          )
          setDetails(map)
          setActiveDays(null)
          if (syncOnNextLoad.current) {
            // 展柜只是账号里的一小部分角色，用它同步会把其他角色全标成未拥有，所以只提示
            syncOnNextLoad.current = false
            notify(`展柜里只有 ${characters.length} 名角色，未改动图鉴的拥有状态`)
          }
          return
        }

        let list: AvatarSummary[] = []
        let merged: Record<number, CharacterDetail> = {}
        let days: number | null = null

        // ① 先试「完整角色列表」：这是 App 里「我的角色」用的接口
        try {
          list = await fetchCharacterList(b.cookie, b.uid, b.server)
        } catch {
          list = []
        }

        // ② 拿不到再退回战绩总览（通常只有展柜角色）
        if (list.length === 0) {
          try {
            const overview = await fetchOverview(b.cookie, b.uid, b.server)
            list = overview.avatars ?? []
            days = overview.stats?.active_day_number ?? null
          } catch {
            // 继续走下面的兜底
          }
        }

        // ③ 有列表就去补详情（武器/圣遗物/天赋）
        if (list.length > 0) {
          try {
            for (let i = 0; i < list.length; i += 10) {
              const chunk = list.slice(i, i + 10).map((a) => a.id)
              const res = await fetchCharacterDetails(b.cookie, b.uid, b.server, chunk)
              for (const d of res) merged[d.id] = d
            }
          } catch {
            // 详情拿不到也先把列表显示出来
          }
        }

        // ④ 列表和总览都失败时，用图鉴全部 id 反查
        if (list.length === 0) {
          try {
          // 战绩总览可能被服务端拒绝：直接用图鉴里的全部角色 id 反向查详情
            const ids = roster.map((c) => Number(c.id)).filter((n) => Number.isFinite(n))
            const found: CharacterDetail[] = []
            for (let i = 0; i < ids.length; i += 30) {
              const res = await fetchCharacterDetails(b.cookie, b.uid, b.server, ids.slice(i, i + 30))
              found.push(...res)
            }
            if (found.length > 0) {
              merged = Object.fromEntries(found.map((d) => [d.id, d]))
              list = found.map((d) => ({
                id: d.id,
                level: d.level,
                rarity: d.rarity,
                actived_constellation_num: d.actived_constellation_num,
                fetter: d.fetter,
                image: (d as { image?: string }).image,
              }))
            }
          } catch {
            // 忽略，走下面的统一报错
          }
        }

        setAvatars(list)
        setActiveDays(days)
        setDetails(merged)
        if (list.length === 0) {
          setError('这个账号没有可读取的角色数据：请先在游戏里把角色放进「角色展柜」')
        } else if (syncOnNextLoad.current) {
          syncOnNextLoad.current = false
          onSyncOwned(list.map((a) => a.id))
        }
      } catch (e) {
        setError((e as Error).message)
      } finally {
        setLoading(false)
      }
    },
    [onSyncOwned, roster],
  )

  useEffect(() => {
    if (binding) void loadData(binding)
  }, [binding, loadData])

  const importFile = async (file: File) => {
    setError('')
    setLoading(true)
    try {
      const raw = await readFileText(file)
      const text = raw.replace(/^\uFEFF/, '').trim()
      if (!text) throw new Error(`文件是空的（${file.size} 字节）`)
      if (text[0] !== '{' && text[0] !== '[') {
        throw new Error(
          `文件内容开头不是 JSON：${text.slice(0, 24).replace(/\s+/g, ' ')}（共 ${file.size} 字节）`,
        )
      }
      const { characters, weapons, artifacts, achievements, uid, warnings } = parseImportFile(text, roster)
      if (characters.length === 0) throw new Error('文件里没解析出角色')
      const fixed = characters.map((c) => ({
        ...c,
        name: c.name || byId.get(c.id)?.name || `#${c.id}`,
      }))
      await saveImported({ characters: fixed, weapons, artifacts, achievements, uid })
      setBundle({ weapons, artifacts, achievements })
      const next: AccountBinding = {
        mode: 'import',
        cookie: '',
        uid: uid || '',
        server: '',
        nickname: `导入 ${fixed.length} 名`,
        updatedAt: Date.now(),
      }
      saveAccount(next)
      setBinding(next)
      notify(`已导入 ${fixed.length} 名角色`)
      if (warnings.length > 0) setError(warnings.join('；'))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  const loadFromUid = async () => {
    const uid = uidInput.trim()
    if (!/^\d{9,10}$/.test(uid)) {
      setError('UID 应该是 9~10 位数字')
      return
    }
    const next: AccountBinding = {
      mode: 'uid',
      cookie: '',
      uid,
      server: serverFromUid(uid),
      nickname: '',
      updatedAt: Date.now(),
    }
    saveAccount(next)
    setBinding(next)
    setError('')
    notify('正在读取角色展柜…')
  }

  const bindWithCookie = async (rawCookie: string) => {
    const cookie = normalizeCookie(rawCookie)
    if (!cookie.includes('=')) {
      setError('没有拿到有效的登录信息，请重试或手动粘贴 Cookie')
      return
    }
    setLoading(true)
    setError('')
    try {
      const roles = await fetchRoles(cookie)
      if (roles.length === 0) {
        setError('这个 Cookie 下没有查到原神角色，确认登录的是国服/亚服原神账号')
        return
      }
      const role = roles[0]
      // 网页登录缺 cookie_token；如果手动贴的 cookie 里有 stoken，先换成 App 档令牌
      let upgraded = cookie
      if (/(?:^|;\s*)stoken=/.test(cookie)) {
        try {
          upgraded = await upgradeFromStoken(cookie)
        } catch (e) {
          notify(`换令牌失败：${(e as Error).message}`)
        }
      } else {
        upgraded = await upgradeCookie(cookie)
      }
      const next: AccountBinding = {
        cookie: upgraded,
        uid: role.game_uid,
        server: role.region || serverFromUid(role.game_uid),
        nickname: role.nickname,
        updatedAt: Date.now(),
      }
      saveAccount(next)
      syncOnNextLoad.current = true
      setBinding(next)
      setCookieInput('')
      notify(`已绑定 ${role.nickname}`)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  const stopQr = () => {
    window.clearInterval(qrTimer.current)
    qrTimer.current = 0
  }

  const startQr = async () => {
    setError('')
    setQrState('正在申请二维码…')
    setQrImage('')
    try {
      const session = await createQrLogin()
      const dataUrl = await QRCode.toDataURL(session.url, { width: 280, margin: 1 })
      setQrImage(dataUrl)
      setQrState('用米游社 App 扫这个码（可以先截图，再用 App 的 扫一扫 → 相册 选这张图）')
      stopQr()
      qrTimer.current = window.setInterval(async () => {
        try {
          const r = await pollQrLogin(session)
          if (r.status === 'scanned') setQrState('已扫码，请在手机 App 里点「确认登录」')
          if (r.status === 'confirmed' && r.cookie) {
            stopQr()
            setQrImage('')
            setQrState('登录成功，正在读取角色…')
            notify(
              hasStoken(r.cookie)
                ? '拿到 App 令牌（stoken），正在读取全部角色…'
                : '只拿到网页令牌，可能读不到全部角色',
            )
            await bindWithCookie(r.cookie)
          }
        } catch (e) {
          stopQr()
          setQrImage('')
          setError((e as Error).message)
        }
      }, 2500)
    } catch (e) {
      setQrImage('')
      setQrState('')
      setError((e as Error).message)
    }
  }

  useEffect(() => () => stopQr(), [])

  const loginInApp = async () => {
    setError('')
    try {
      const cookie = await loginWithMiyoushe()
      await bindWithCookie(cookie)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const unbind = () => {
    saveAccount(null)
    setBinding(null)
    setAvatars([])
    setDetails({})
    setError('')
    notify('已解绑账号')
  }

  if (!binding) {
    return (
      <div className="view">
        <div className="group bind-card">
          <h3>读取我的角色</h3>
          <p className="hint">
            输入你的 UID，直接读取游戏内「角色展柜」的角色 —— 带等级、命座、好感度、天赋、武器和圣遗物。
            不需要登录，也不用填任何凭证。
          </p>
          <div className="field">
            <span>UID</span>
            <input
              value={uidInput}
              onChange={(e) => setUidInput(e.target.value.replace(/\D/g, ''))}
              placeholder="125815953"
              inputMode="numeric"
            />
          </div>
          <button className="btn primary wide" onClick={() => void loadFromUid()} disabled={loading}>
            {loading ? '读取中…' : '读取角色展柜'}
          </button>
          <p className="hint">
            只能读到展柜里的角色（最多 8 个）。游戏里 设置 → 其他 → 显示角色详情 需要打开。
          </p>

          {error && <p className="status error">{error}</p>}

          <div className="import-box">
            <label className="btn wide import-btn">
              导入角色数据（JSON 文件）
              <input
                type="file"
                accept=".json,application/json"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void importFile(file)
                  e.target.value = ''
                }}
              />
            </label>
            <p className="hint">
              支持胡桃工具箱 / Genshin Optimizer 导出的 GOOD 格式，也支持带角色 id 的简化格式。
              手机和电脑（网页版）都能用。
            </p>
          </div>

          <details className="manual">
            <summary>用米游社账号登录（备用，接口限制较多）</summary>
            <button className="btn wide" onClick={() => void startQr()} disabled={loading}>
              扫码登录米游社（能读全部角色）
            </button>
            {qrImage && (
              <div className="qr-box">
                <img src={qrImage} alt="登录二维码" width={220} height={220} />
                <p className="status">{qrState}</p>
              </div>
            )}
            <button className="btn wide" onClick={loginInApp} disabled={loading}>
              {loading ? '读取中…' : '用米游社网页登录'}
            </button>
            <ol className="bind-steps">
              <li>电脑浏览器打开 miyoushe.com 并登录</li>
              <li>按 F12 → Application（应用）→ Cookies → https://www.miyoushe.com</li>
              <li>找到 <code>ltuid_v2</code> 和 <code>ltoken_v2</code>（旧账号可能是 ltuid / ltoken）</li>
              <li>按 <code>ltuid_v2=xxx; ltoken_v2=yyy</code> 的格式粘到下面</li>
            </ol>
            <textarea
              className="cookie-input"
              value={cookieInput}
              onChange={(e) => setCookieInput(e.target.value)}
              placeholder="ltuid_v2=123456789; ltoken_v2=abcdef..."
              spellCheck={false}
            />
            <button
              className="btn wide"
              onClick={() => void bindWithCookie(cookieInput)}
              disabled={loading || !cookieInput.trim()}
            >
              用 Cookie 绑定
            </button>
          </details>

          {!isNativeApp() && (
            <p className="hint">网页版会被浏览器的跨域策略拦住，登录功能请用 Android App。</p>
          )}
        </div>
        <div className="tail-space" />
      </div>
    )
  }

  return (
    <div className="view">
      <div className="account-bar">
        <div>
          <b>{binding.nickname || binding.uid}</b>
          <span className="muted">
            {binding.uid} · {SERVERS[binding.server] ?? binding.server}
            {activeDays !== null ? ` · 活跃 ${activeDays} 天` : ''}
          </span>
        </div>
        <div className="account-actions">
          <button
            className="chip small"
            onClick={() => {
              syncOnNextLoad.current = true
              void loadData(binding)
            }}
            disabled={loading}
          >
            {loading ? '刷新中…' : '刷新并同步'}
          </button>
          <button className="chip small" onClick={unbind}>
            解绑
          </button>
        </div>
      </div>

      {error && (
        <div className="diag-box">
          <p className="status error">{error}</p>
          {binding.mode !== 'uid' && (
            <button
              className="chip small"
              onClick={async () => {
                if (!binding) return
                setDiagnostics([])
                setDiagnostics(await diagnose(binding.cookie, binding.uid, binding.server))
              }}
            >
              诊断接口
            </button>
          )}
          {diagnostics.length > 0 && (
            <>
              <ul className="diag-list">
                {diagnostics.map((d) => (
                  <li key={d.label}>
                    <b>{d.label}</b>
                    <span>
                      HTTP {d.status} · retcode {d.retcode ?? '—'} · {d.message || '（无 message）'}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="diag-cookie">
                拿到的 Cookie 字段：
                {binding?.cookie
                  .split(';')
                  .map((s) => s.split('=')[0].trim())
                  .filter(Boolean)
                  .join(', ')}
              </p>
            </>
          )}
        </div>
      )}

      {binding.mode === 'import' && bundle && (
        <div className="sub-tabs">
          {(
            [
              ['chars', `角色 ${avatars.length}`],
              ['weapons', `武器 ${bundle.weapons.length}`],
              ['artifacts', `圣遗物 ${bundle.artifacts.length}`],
              ['achievements', `成就 ${bundle.achievements.done}`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              className={`chip small${subTab === key ? ' on' : ''}`}
              onClick={() => setSubTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {subTab === 'weapons' && bundle && (
        <div className="list-block">
          <input
            className="search-box"
            placeholder="搜索武器名"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {weaponGroups.map(([type, items], gi) => (
            <details className="grp" key={type} open={query !== '' || gi === 0}>
              <summary>
                <span>{type}</span>
                <em>{items.length}</em>
              </summary>
              {items.map((w, i) => (
                <div className="list-row" key={w.key + i}>
                  {weaponIcon(w.key) && (
                    <span className={"wicon lg r" + (w.rarity ?? 5)}>
                      <LazyIcon src={weaponIcon(w.key)} />
                    </span>
                  )}
                  <span className="list-main">
                    {w.name}
                    <em>
                      R{w.rarity} · Lv.{w.level}
                      {w.refinement > 1 ? " · 精" + w.refinement : ""}
                    </em>
                  </span>
                  <span className="list-side">{byKeyName(w.location)}</span>
                </div>
              ))}
            </details>
          ))}
          <div className="tail-space" />
        </div>
      )}

      {subTab === 'artifacts' && bundle && (
        <div className="list-block">
          <input
            className="search-box"
            placeholder="搜索套装名"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {artifactGroups.map(([setName, items], gi) => (
            <details className="grp" key={setName} open={query !== '' || gi === 0}>
              <summary>
                {relicIcon(items[0]?.setKey, 'flower') && (
                  <LazyIcon className="relic-icon" src={relicIcon(items[0]?.setKey, 'flower')} />
                )}
                <span>{setName}</span>
                <em>{items.length}</em>
              </summary>
              {items.map((a, i) => (
                <div className="list-row" key={a.setName + a.slot + i}>
                  {relicIcon(a.setKey, (a.slotKey as 'flower') || 'flower') && (
                    <LazyIcon
                      className="relic-icon"
                      src={relicIcon(a.setKey, (a.slotKey as 'flower') || 'flower')}
                    />
                  )}
                  <span className="list-main">
                    <span className="relic-title">
                      {a.slot}
                      <em>+{a.level}</em>
                    </span>
                    <span className="sub-stats">
                      <span className="sub-stat main">
                        <StatGlyph name={a.mainStat} />
                        {a.mainStat}
                        <b>
                          {(a.mainKey ?? "").endsWith("_")
                            ? mainStatValue(a.mainKey, a.level, a.rarity).toFixed(1) + "%"
                            : Math.round(mainStatValue(a.mainKey, a.level, a.rarity))}
                        </b>
                      </span>
                      {(a.substats ?? []).map((s, si) => (
                        <span className="sub-stat" key={si}>
                          <StatGlyph name={s.name} />
                          {s.name}
                          <b>
                            {s.key.endsWith("_") ? s.value.toFixed(1) + "%" : Math.round(s.value)}
                          </b>
                          {s.rolls > 0 && <i>×{s.rolls}</i>}
                        </span>
                      ))}
                    </span>
                  </span>
                  <span className="list-side cv">{a.cv.toFixed(1)}</span>
                </div>
              ))}
            </details>
          ))}
          <div className="tail-space" />
        </div>
      )}

      {subTab === 'achievements' && bundle && (
        <div className="achieve-card">
          <b>{bundle.achievements.done}</b>
          <span>已解锁成就</span>
          <p className="hint">导入文件里共 {bundle.achievements.total} 条成就记录</p>
        </div>
      )}

      {subTab === 'chars' && avatars.length > 0 && (
        <>
          <div className="acct-card">
            <div className="acct-ava">
              {savedAvatar ? <img src={savedAvatar} alt="" /> : <span>?</span>}
            </div>
            <div className="acct-info">
              {binding?.nickname && !binding.nickname.startsWith('导入') && (
                <b>{binding.nickname}</b>
              )}
              <span className="acct-uid">UID {binding?.uid || '—'}</span>
            </div>
            <div className="acct-stats">
              <div>
                <b>{avatars.length}</b>
                <em>总角色数</em>
              </div>
              <div>
                <b>{avatars.filter((a) => a.rarity === 5).length}</b>
                <em>五星角色数</em>
              </div>
            </div>
          </div>

          <div className="tuner-toggle">
            <button className="chip small" onClick={() => setTunerOpen((v) => !v)}>
              UI 调参
            </button>
          </div>

          {tunerOpen && <UiTuner onClose={() => setTunerOpen(false)} />}

          <div className="list-head">
            <span>等级</span>
            <span>名称/技能</span>
            <span>武器</span>
            <span />
            <span>圣遗物</span>
            <span>面板</span>
          </div>

          <div className="char-list">
            {avatars.map((a) => {
              const d = details[a.id]
              const local = localOf(a.id)
              const charKey = characterKeyById(a.id)
              const pieces = d?.reliquaries ?? []
              const panel =
                d && charKey
                  ? computePanel({
                      charKey,
                      level: d.level ?? 1,
                      ascension: d.ascension ?? 0,
                      weaponKey: d.weapon?.key,
                      weaponLevel: d.weapon?.level,
                      weaponAscension: d.weapon?.ascension,
                      artifacts: pieces.map((p) => ({
                        mainKey: p.mainKey,
                        level: p.level,
                        rarity: p.rarity,
                        substats: (p.appendPropIdList ?? []).map((s) => ({ key: s.key ?? '', value: s.statValue })),
                      })),
                    })
                  : null
              const avgCv =
                pieces.length > 0
                  ? pieces.reduce((sum, p) => sum + (p.cv ?? artifactScore(p).cv), 0) / pieces.length
                  : 0
              const grade =
                pieces.length === 0 ? '' : avgCv >= 40 ? 'ACE' : avgCv >= 34 ? 'SSS' : avgCv >= 28 ? 'SS' : avgCv >= 22 ? 'S' : avgCv >= 14 ? 'A' : 'B'
              const setIcons: string[] = []
              const seenSet = new Set<string>()
              for (const p of pieces) {
                const name = p.setName ?? ''
                if (!name || seenSet.has(name)) continue
                seenSet.add(name)
                setIcons.push(relicIcon(p.setKey, 'flower'))
              }
              const skills = ['0', '1', '2'].map((k) => d?.skillLevelMap?.[k]).filter(Boolean)
              return (
                <div
                  className={"char-row r" + (a.rarity ?? 5)}
                  key={a.id}
                  onClick={() =>
                    setSelected(
                      d
                        ? { ...d, name: local?.name || d.name || String(a.id), splash: local?.splash }
                        : { ...a, name: local?.name ?? String(a.id), splash: local?.splash },
                    )
                  }
                >
                  <div className="cell-lv">
                    <span className={"ava-bg r" + (a.rarity ?? 5)}>
                      <LazyIcon className="row-ava" src={avatarUrl(a)} />
                      <b className="alv">{a.level}</b>
                    </span>
                    <div
                      className={"cons-pips r" + (a.rarity ?? 5)}
                      title={"命座 " + (a.actived_constellation_num ?? 0)}
                    >
                      {[0, 1, 2, 3, 4, 5].map((i) => {
                        const lit = i < (a.actived_constellation_num ?? 0)
                        return (
                          <i
                            key={i}
                            className={lit ? 'on' : ''}
                            style={
                              lit
                                ? { background: 'var(--ava-bg-' + (a.rarity ?? 5) + ')' }
                                : undefined
                            }
                          />
                        )
                      })}
                    </div>
                  </div>
                  <div className="cell-name">
                    <span className="row-name">{d?.name ?? local?.name ?? a.id}</span>
                    <span className="row-skills">
                      {skills.length > 0 && <span>技能 {skills.join(' ')}</span>}
                    </span>
                  </div>
                  <div className="cell-weapon">
                    {d?.weapon ? (
                      <>
                        <span className={"wicon r" + (d.weapon.rarity ?? 5)}>
                          <LazyIcon src={weaponIcon(d.weapon.key)} />
                          <b className="wlv">{d.weapon.level}</b>
                        </span>
                      </>
                    ) : (
                      <i className="ph" />
                    )}
                  </div>
                  <div
                    className={"refine-pips r" + (d?.weapon?.rarity ?? 5)}
                    title={"精炼 " + (d?.weapon?.affixLevel ?? 1)}
                  >
                    {[0, 1, 2, 3, 4].map((i) => (
                      <i key={i} className={i < (d?.weapon?.affixLevel ?? 1) ? 'on' : ''} />
                    ))}
                  </div>
                  <div className="cell-relic">
                    <div className="relic-icons">
                      {setIcons.slice(0, 2).map((src, i) => (
                        <LazyIcon key={i} src={src} />
                      ))}
                    </div>
                    {grade && <b className={`list-grade g-${grade.toLowerCase()}`}>{grade}</b>}
                  </div>
                  <div className="cell-panel">
                    <span>
                      <StatIcon kind="atk" />
                      {panel ? panel.atk : '—'}
                    </span>
                    <span>
                      <StatIcon kind="crit" />
                      {panel ? `${panel.critRate}/${panel.critDmg}` : '—'}
                    </span>
                    <span>
                      <StatIcon kind="er" />
                      {panel ? `${panel.er}%` : '—'}
                    </span>
                  </div>
                  <span className="chev">›</span>
                </div>
              )
            })}
          </div>
        </>
      )}

      {!loading && avatars.length === 0 && !error && <div className="empty">还没有数据，点右上角刷新试试</div>}

      {selected && (
        <MyCharSheet
          detail={selected}
          onClose={() => setSelected(null)}
          avatarSrc={avatarUrl(selected)}
          others={avatars
            .filter((a) => a.id !== selected.id)
            .slice(0, 16)
            .map((a) => ({ id: a.id, icon: avatarUrl(a), level: a.level }))}
          onPick={(id) => {
            const d = details[id]
            const local = localOf(id)
            if (!d) return
            setSelected({ ...d, name: local?.name || d.name, splash: local?.splash })
          }}
        />
      )}
      <div className="tail-space" />
    </div>
  )
}

function MyCharSheet({
  detail,
  avatarSrc,
  others,
  onPick,
  onClose,
}: {
  detail: CharacterDetail
  avatarSrc: string
  /** 同账号其他角色（顶部头像条） */
  others: { id: number; icon: string; level: number }[]
  onPick: (id: number) => void
  onClose: () => void
}) {
  const pieces = [...(detail.reliquaries ?? [])].sort((a, b) => a.pos - b.pos)
  const charKey = characterKeyById(detail.id)
  const panel = charKey
    ? computePanel({
        charKey,
        level: detail.level ?? 1,
        ascension: detail.ascension ?? 0,
        weaponKey: detail.weapon?.key,
        weaponLevel: detail.weapon?.level,
        weaponAscension: detail.weapon?.ascension,
        artifacts: pieces.map((p) => ({
          mainKey: p.mainKey,
          level: p.level,
          rarity: p.rarity,
          substats: (p.appendPropIdList ?? []).map((s) => ({ key: s.key ?? '', value: s.statValue })),
        })),
      })
    : null
  const panelRows: [string, string][] = panel
    ? [
        ['生命值', panel.hp.toLocaleString()],
        ['攻击力', panel.atk.toLocaleString()],
        ['防御力', panel.def.toLocaleString()],
        ['元素精通', String(panel.em)],
        ['暴击率', `${panel.critRate}%`],
        ['暴击伤害', `${panel.critDmg}%`],
        ['元素充能', `${panel.er}%`],
        ['伤害加成', `${panel.dmgBonus}%`],
      ]
    : []
  const SLOT_KEY: Record<number, 'flower' | 'plume' | 'sands' | 'goblet' | 'circlet'> = {
    1: 'flower',
    2: 'plume',
    3: 'sands',
    4: 'goblet',
    5: 'circlet',
  }
  const splash = detail.splash ? `https://enka.network/ui/${detail.splash}.png` : ''
  const talentValues = ['0', '1', '2'].map((k) => detail.skillLevelMap?.[k])
  const rollCount = (key: string) =>
    pieces.reduce(
      (sum, p) =>
        sum +
        (p.appendPropIdList ?? [])
          .filter((s) => (s.key ?? '').toLowerCase() === key)
          .reduce((acc, s) => acc + (s.rolls ?? 0), 0),
      0,
    )
  const critRateRolls = rollCount('critrate_')
  const critDmgRolls = rollCount('critdmg_')
  const barWidth = (n: number) => Math.min(100, Math.round((n / 16) * 100)) + '%'
  const talentIconMap = talentIcons(charKey)
  const consIcons = constellationIcons(charKey)
  const consCount = detail.actived_constellation_num ?? 0
  const roman = ['', 'I', 'II', 'III', 'IV', 'V', 'VI']
  const setCounts = new Map<string, number>()
  for (const p of pieces) {
    const key = p.setName ?? p.name
    setCounts.set(key, (setCounts.get(key) ?? 0) + 1)
  }
  const avgCv =
    pieces.length > 0
      ? pieces.reduce((sum, p) => sum + (p.cv ?? artifactScore(p).cv), 0) / pieces.length
      : 0
  const overallGrade = avgCv >= 45 ? 'SS' : avgCv >= 35 ? 'S' : avgCv >= 25 ? 'A' : avgCv >= 15 ? 'B' : 'C'
  const overallTone = avgCv >= 35 ? 'great' : avgCv >= 25 ? 'good' : 'mid'


  return (
    <div className="sheet-mask" onClick={onClose}>
      <div className="detail my-sheet v2" onClick={(e) => e.stopPropagation()}>
        <div className="avatar-strip">
          {others.map((o) => (
            <button key={o.id} className="strip-item" onClick={() => onPick(o.id)}>
              <img src={o.icon} alt="" />
              <em>{o.level}</em>
            </button>
          ))}
        </div>

        <div className="sheet-head2">
          <div className="head-text">
            <h2>{detail.name}</h2>
            <div className="hero-meta">
              <span className="hero-lv">Lv.{detail.level ?? '?'}</span>
              {typeof detail.actived_constellation_num === 'number' && (
                <span>命座 {detail.actived_constellation_num}</span>
              )}
            </div>
          </div>
          <button className="detail-close inline" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>

        <div className="hero2">
          <div className="hero-left">
            {splash || avatarSrc ? (
              <img className="hero-splash" src={splash || avatarSrc} alt="" />
            ) : null}
            <div className="cons-row">
              {consIcons.length > 0
                ? consIcons.map((url, i) => (
                    <span className={`cons-cell${i < consCount ? ' on' : ''}`} key={url || i}>
                      <img src={url} alt="" />
                      {i >= consCount && <b className="lock">🔒</b>}
                    </span>
                  ))
                : null}
            </div>
          </div>
          <div className="hero-right">
            <div className="skill-row">
              {(['auto', 'skill', 'burst'] as const).map((k, i) => (
                <div className="skill-cell" key={k}>
                  {talentIconMap?.[k] ? <img src={talentIconMap[k]} alt="" /> : <i className="skill-ph" />}
                  <b>{talentValues[i] ?? '—'}</b>
                </div>
              ))}
            </div>
            <div className="stat-list">
              {panelRows.map(([label, value]) => (
                <div className="stat-line" key={label}>
                  <span>{label}</span>
                  <b>{value}</b>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="my-sheet-body">
          <div className="crit-bars">
            <div className="crit-cell">
              <div className="crit-head">
                <span>暴击</span>
                <b>{critRateRolls}</b>
              </div>
              <div className="bar">
                <i style={{ width: barWidth(critRateRolls) }} />
              </div>
            </div>
            <div className="crit-cell">
              <div className="crit-head">
                <span>爆伤</span>
                <b>{critDmgRolls}</b>
              </div>
              <div className="bar">
                <i style={{ width: barWidth(critDmgRolls) }} />
              </div>
            </div>
          </div>

          <div className="board">
            <div className="board-side">
              {detail.weapon && (
                <div className="weapon-card compact">
                  {weaponIcon(detail.weapon.key) && (
                    <img className="weapon-art sm" src={weaponIcon(detail.weapon.key)} alt="" />
                  )}
                  <b>{detail.weapon.name}</b>
                  <span className="weapon-stars">
                    {'★'.repeat(Math.max(0, Math.min(5, detail.weapon.rarity ?? 0)))}
                  </span>
                  <em>
                    Lv.{detail.weapon.level}
                    {detail.weapon.affixLevel ? ` 精${detail.weapon.affixLevel}` : ''}
                  </em>
                </div>
              )}

              {pieces.length > 0 && (
                <>
                  <div className="board-rating">
                    <span>圣遗物评级</span>
                    <b className={`relic-grade ${overallTone}`}>{overallGrade}</b>
                  </div>
                  <div className="board-rating muted">
                    <span>流派选择</span>
                    <b className="ph">—</b>
                  </div>
                  <div className="board-rating muted">
                    <span>总分</span>
                    <b className="ph">—</b>
                  </div>
                  <div className="board-sets">
                    {[...setCounts.entries()].map(([name, count]) => {
                      const first = pieces.find((p) => (p.setName ?? p.name) === name)
                      const icon = first ? relicIcon(first.setKey, 'flower') : ''
                      return (
                        <span className="set-line" key={name}>
                          {icon ? <img src={icon} alt="" /> : null}
                          <em>×{count}</em>
                        </span>
                      )
                    })}
                  </div>
                </>
              )}
            </div>

            {pieces.map((p) => {
              const score = artifactScore(p)
              const mainValue = mainStatValue(p.mainKey, p.level, p.rarity)
              const mainPct = (p.mainKey ?? '').endsWith('_')
              return (
                <div className="relic-tile compact" key={`${p.pos}-${p.name}`}>
                  <div className="tile-head">
                    {relicIcon(p.setKey, SLOT_KEY[p.pos] ?? 'flower') && (
                      <img
                        className="relic-icon sm"
                        src={relicIcon(p.setKey, SLOT_KEY[p.pos] ?? 'flower')}
                        alt=""
                      />
                    )}
                    <span>{p.setName ?? p.name}</span>
                  </div>
                  <div className="tile-sub">
                    <b>+{p.level}</b> · {score.cv.toFixed(1)}
                  </div>
                  <div className="tile-main">
                    <span>
                      <StatGlyph name={propName(p.mainPropId)} />
                      {propName(p.mainPropId)}
                    </span>
                    <b>{mainPct ? `${mainValue.toFixed(1)}%` : Math.round(mainValue)}</b>
                  </div>
                  {(p.appendPropIdList ?? []).map((s, i) => (
                    <div className="tile-line" key={i}>
                      <span>
                        <StatGlyph name={s.appendPropId} />
                        {s.appendPropId}
                        {s.rolls ? <em className="roll">{roman[s.rolls] ?? s.rolls}</em> : null}
                      </span>
                      <b>
                        {(s.key ?? '').endsWith('_')
                          ? `${s.statValue.toFixed(1)}%`
                          : Math.round(s.statValue)}
                      </b>
                    </div>
                  ))}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
