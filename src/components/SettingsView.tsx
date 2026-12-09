import { useState } from 'react'
import type { AppState } from '../lib/types'
import {
  canInstallPackages,
  compareVersion,
  downloadAndInstall,
  fetchLatestRelease,
  formatSize,
  isNativeApp,
  openInBrowser,
  openInstallSettings,
  retryInstallCached,
  type ReleaseInfo,
} from '../lib/updater'

interface Props {
  version: string
  state: AppState
  setAutoCheck: (v: boolean) => void
  setUpdateRepo: (v: string) => void
  setAllOwned: (owned: boolean) => void
  setTravelerGender: (v: 'boy' | 'girl') => void
  resetAll: () => void
  notify: (msg: string) => void
  charCount: number
}

export function SettingsView({
  version,
  state,
  setAutoCheck,
  setUpdateRepo,
  setAllOwned,
  setTravelerGender,
  resetAll,
  notify,
  charCount,
}: Props) {
  const native = isNativeApp()
  const [checking, setChecking] = useState(false)
  const [status, setStatus] = useState('')
  const [release, setRelease] = useState<ReleaseInfo | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)

  const ownedCount = charCount - state.unowned.length
  const newer = release ? compareVersion(release.version, version) > 0 : false

  const check = async () => {
    setChecking(true)
    setStatus('检查中…')
    setRelease(null)
    try {
      const r = await fetchLatestRelease(state.updateRepo)
      setRelease(r)
      setStatus(compareVersion(r.version, version) > 0 ? `发现新版本 v${r.version}` : '已是最新版本')
    } catch (e) {
      setStatus((e as Error).message)
    } finally {
      setChecking(false)
    }
  }

  const install = async () => {
    if (!release) return
    try {
      const granted = await canInstallPackages()
      if (!granted) {
        setStatus('需要先允许「安装未知应用」')
        await openInstallSettings()
        return
      }
      setProgress(0)
      setFailed(false)
      const res = await downloadAndInstall(release.apkUrl, (p) => setProgress(p))
      if (res.method.startsWith('intent-fallback')) {
        const reason = res.method.split('|')[1] ?? ''
        setStatus(`下载完成，但系统会话安装失败，已回退兼容方式。原因：${reason}`)
      } else {
        setStatus('下载完成，请在系统弹窗里点「安装」')
      }
    } catch (e) {
      setFailed(true)
      setStatus(`更新失败：${(e as Error).message}`)
    } finally {
      setProgress(null)
    }
  }

  return (
    <div className="view settings">
      <section className="group">
        <h3>版本</h3>
        <div className="row">
          <span>当前版本</span>
          <b>v{version}</b>
        </div>
        <div className="row">
          <span>运行环境</span>
          <b>{native ? 'Android App' : '浏览器（网页版）'}</b>
        </div>
        <div className="row">
          <span>角色数据</span>
          <b>
            {charCount} 名 · 已拥有 {ownedCount}
          </b>
        </div>
      </section>

      <section className="group">
        <h3>应用内更新</h3>
        <label className="field">
          <span>GitHub 仓库</span>
          <input
            value={state.updateRepo}
            onChange={(e) => setUpdateRepo(e.target.value)}
            placeholder="用户名/仓库名"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
        </label>
        <label className="row switch">
          <span>启动时自动检查</span>
          <input type="checkbox" checked={state.autoCheckUpdate} onChange={(e) => setAutoCheck(e.target.checked)} />
        </label>

        <div className="row">
          <button className="btn" onClick={check} disabled={checking}>
            {checking ? '检查中…' : '检查更新'}
          </button>
          {release && newer && (
            <button className="btn primary" onClick={install} disabled={progress !== null}>
              {progress === null ? `更新到 v${release.version}` : `下载中 ${Math.round(progress)}%`}
            </button>
          )}
        </div>

        {progress !== null && (
          <div className="progress">
            <i style={{ width: `${Math.max(2, progress)}%` }} />
          </div>
        )}
        {failed && release && (
          <button className="btn wide" onClick={() => openInBrowser(release.apkUrl)}>
            改用浏览器下载这一版
          </button>
        )}
        {native && (
          <button
            className="btn wide"
            onClick={async () => {
              try {
                const method = await retryInstallCached()
                setStatus(
                  method.startsWith('intent-fallback')
                    ? `系统会话安装失败：${method.split('|')[1] ?? ''}`
                    : '已用系统会话唤起安装，请在弹窗里确认',
                )
              } catch (e) {
                setStatus((e as Error).message)
              }
            }}
          >
            重试安装（用已下载的包）
          </button>
        )}
        {status && <p className="status">{status}</p>}
        {release && (
          <p className="status dim">
            v{release.version} · {formatSize(release.size)} · {release.publishedAt.slice(0, 10)}
          </p>
        )}
        {!native && (
          <p className="hint">
            网页版没法自我更新。装成 APK 之后，这里会直接下载新版本并在应用内安装，不用再去浏览器。
          </p>
        )}
        <p className="hint">
          自更新要求每次发布用同一份签名证书，否则系统会拒绝覆盖安装。
        </p>
      </section>

      <section className="group">
        <h3>旅行者</h3>
        <div className="row">
          <button
            className={`btn${state.travelerGender === 'girl' ? ' primary' : ''}`}
            onClick={() => setTravelerGender('girl')}
          >
            荧
          </button>
          <button
            className={`btn${state.travelerGender === 'boy' ? ' primary' : ''}`}
            onClick={() => setTravelerGender('boy')}
          >
            空
          </button>
        </div>
        <p className="hint">导入的数据里旅行者只有一条记录，这里决定显示哪一张卡。</p>
      </section>

      <section className="group">
        <h3>收集进度</h3>
        <div className="row">
          <button className="btn" onClick={() => setAllOwned(true)}>
            全部标为已拥有
          </button>
          <button className="btn" onClick={() => setAllOwned(false)}>
            全部标为未拥有
          </button>
        </div>
        <p className="hint">在「图鉴」里点一下角色头像就能单独切换。</p>
      </section>

      <section className="group">
        <h3>数据</h3>
        <div className="row">
          <button
            className="btn danger"
            onClick={() => {
              resetAll()
              notify('已清空本地数据')
            }}
          >
            清空所有本地数据
          </button>
        </div>
        <p className="hint">拥有状态与配队保存在本机，清空后不可恢复。</p>
      </section>

      <section className="group about">
        <h3>关于</h3>
        <p>
          提瓦特小助手 · 角色图鉴与配队工具。角色头像与立绘来自 Enka.Network 的公开资源，仅供个人查看使用；《原神》及其角色美术版权归
          HoYoverse 所有，本项目与其无关。
        </p>
        <p className="dim">构建版本 v{version}</p>
      </section>

      <div className="tail-space" />
    </div>
  )
}
