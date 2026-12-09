import { Capacitor, registerPlugin } from '@capacitor/core'

export interface UpdaterPlugin {
  getInfo(): Promise<{ version: string; versionCode: number }>
  canInstall(): Promise<{ granted: boolean }>
  openInstallSettings(): Promise<void>
  openUrl(options: { url: string }): Promise<void>
  downloadAndInstall(options: { url: string; fileName?: string }): Promise<{ path: string }>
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

/** 读取 GitHub 仓库最新的 Release */
export async function fetchLatestRelease(repo: string): Promise<ReleaseInfo> {
  const clean = repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/$/, '')
  if (!clean || !clean.includes('/')) {
    throw new Error('还没填写更新仓库，形如 用户名/仓库名')
  }
  const res = await fetch(`https://api.github.com/repos/${clean}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
  })
  if (res.status === 404) throw new Error('仓库或 Release 不存在')
  if (res.status === 403) throw new Error('GitHub 访问受限（稍后再试）')
  if (!res.ok) throw new Error(`GitHub 返回 ${res.status}`)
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
): Promise<void> {
  let handle: { remove: () => void } | undefined
  if (onProgress) {
    handle = await Updater.addListener('progress', (d) => onProgress(d.percent))
  }
  try {
    await Updater.downloadAndInstall({ url, fileName: 'teyvat-team-update.apk' })
  } finally {
    handle?.remove()
  }
}

export function formatSize(bytes: number): string {
  if (!bytes) return ''
  const mb = bytes / 1024 / 1024
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${(bytes / 1024).toFixed(0)} KB`
}
