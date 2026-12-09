import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core'

export interface UpdaterPlugin {
  getInfo(): Promise<{ version: string; versionCode: number }>
  canInstall(): Promise<{ granted: boolean }>
  openInstallSettings(): Promise<void>
  openUrl(options: { url: string }): Promise<void>
  installCached(): Promise<{ method: string }>
  downloadAndInstall(options: {
    url: string
    fileName?: string
  }): Promise<{ path: string; needsPermission?: boolean; size?: number; method?: string }>
  addListener(
    eventName: 'progress',
    listener: (data: { percent: number; downloaded: number; total: number }) => void,
  ): Promise<{ remove: () => void }>
}

const Updater = registerPlugin<UpdaterPlugin>('Updater')

/** 是否运行在 Android App 里（浏览器里打开时为 false） */
export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform()
}

export async function nativeVersion(): Promise<string | null> {
  if (!isNativeApp()) return null
  try {
    return (await Updater.getInfo()).version
  } catch {
    return null
  }
}

export interface ReleaseInfo {
  version: string
  apkUrl: string
  size: number
  notes: string
  publishedAt: string
}

function cleanRepo(repo: string): string {
  return repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/$/, '')
}

/**
 * 备用方案：不走 api.github.com（共享出口 IP 常被限流 403），
 * 直接看 releases/latest 的跳转地址拿版本号，再读资源列表页拿 apk 链接。
 */
async function fetchLatestReleaseByHtml(clean: string): Promise<ReleaseInfo> {
  const latest = await CapacitorHttp.get({
    url: `https://github.com/${clean}/releases/latest`,
    responseType: 'text',
    connectTimeout: 15000,
    readTimeout: 20000,
  })
  const finalUrl = String((latest as { url?: string }).url ?? '')
  const tagMatch = finalUrl.match(/\/releases\/tag\/([^/?#]+)/)
  if (!tagMatch) throw new Error('无法解析最新版本')
  const tag = decodeURIComponent(tagMatch[1])

  const assets = await CapacitorHttp.get({
    url: `https://github.com/${clean}/releases/expanded_assets/${tag}`,
    responseType: 'text',
    connectTimeout: 15000,
    readTimeout: 20000,
  })
  const html = String(assets.data ?? '')
  const apkMatch = html.match(/href="([^"]+\/releases\/download\/[^"]+\.apk)"/i)
  if (!apkMatch) throw new Error('最新 Release 里没有 .apk 文件')
  const apkUrl = apkMatch[1].startsWith('http') ? apkMatch[1] : `https://github.com${apkMatch[1]}`

  return {
    version: tag.replace(/^v/i, ''),
    apkUrl,
    size: 0,
    notes: '',
    publishedAt: '',
  }
}

/** 读取 GitHub 仓库最新的 Release */
export async function fetchLatestRelease(repo: string): Promise<ReleaseInfo> {
  const clean = cleanRepo(repo)
  if (!clean || !clean.includes('/')) {
    throw new Error('还没填写更新仓库，形如 用户名/仓库名')
  }
  try {
    const res = await fetch(`https://api.github.com/repos/${clean}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
    })
    if (res.status === 404) throw new Error('仓库或 Release 不存在')
    if (!res.ok) throw new Error(`GitHub 接口返回 ${res.status}`)
    const data = (await res.json()) as {
      tag_name?: string
      body?: string
      published_at?: string
      assets?: { name: string; browser_download_url: string; size: number }[]
    }
    const apk = (data.assets ?? []).find((a) => a.name.toLowerCase().endsWith('.apk'))
    if (!apk) throw new Error('最新 Release 里没有 .apk 文件')
    return {
      version: String(data.tag_name ?? '').replace(/^v/i, ''),
      apkUrl: apk.browser_download_url,
      size: apk.size ?? 0,
      notes: data.body ?? '',
      publishedAt: data.published_at ?? '',
    }
  } catch (e) {
    // 接口被限流 / 网络受限时换一条路（只读 github.com 页面，不走 API）
    if (isNativeApp()) {
      try {
        return await fetchLatestReleaseByHtml(clean)
      } catch {
        // 落到下面统一报错
      }
    }
    const msg = (e as Error).message
    if (msg.includes('403')) {
      throw new Error('GitHub 接口被限流（开着 VPN 时常见），关掉 VPN 再试，或直接去 Releases 页面下载')
    }
    throw e instanceof Error ? e : new Error(msg)
  }
}

/** a > b 返回正数 */
export function compareVersion(a: string, b: string): number {
  const pa = a.split(/[.\-+]/).map((x) => parseInt(x, 10) || 0)
  const pb = b.split(/[.\-+]/).map((x) => parseInt(x, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

export async function canInstallPackages(): Promise<boolean> {
  if (!isNativeApp()) return false
  try {
    return (await Updater.canInstall()).granted
  } catch {
    return false
  }
}

export async function openInstallSettings(): Promise<void> {
  if (isNativeApp()) await Updater.openInstallSettings()
}

/** 下载失败时的兜底：交给系统浏览器去下 */
export async function openInBrowser(url: string): Promise<void> {
  if (isNativeApp()) {
    await Updater.openUrl({ url })
  } else {
    window.open(url, '_blank', 'noopener')
  }
}

/** 下载并拉起系统安装界面（用户仍需在系统弹窗里点“安装”） */
export async function downloadAndInstall(
  url: string,
  onProgress?: (percent: number) => void,
): Promise<{ method: string }> {
  let handle: { remove: () => void } | undefined
  if (onProgress) {
    handle = await Updater.addListener('progress', (d) => onProgress(d.percent))
  }
  try {
    const res = await Updater.downloadAndInstall({ url, fileName: 'teyvat-team-update.apk' })
    return { method: res?.method ?? '' }
  } finally {
    handle?.remove()
  }
}

/** 重试安装上次下载的包，返回走的是哪条安装通道 */
export async function retryInstallCached(): Promise<string> {
  if (!isNativeApp()) throw new Error('只有 App 里能用')
  const res = await Updater.installCached()
  return res?.method ?? ''
}

export function formatSize(bytes: number): string {
  if (!bytes) return ''
  const mb = bytes / 1024 / 1024
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${(bytes / 1024).toFixed(0)} KB`
}
