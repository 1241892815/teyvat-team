// 生成 src/data/roster.json —— 角色图鉴数据（中文名 / 元素 / 星级 / 头像与立绘资源名）
//
// 数据来源：gi.yatta.moe（原 ambr.top 的镜像，按版本更新）
//   用法： node scripts/gen-roster.mjs [--verify]
//     --verify  逐个 HEAD 校验头像与立绘资源（enka.network），剔除 404 的条目
//
// 数据落后于游戏版本时，重新跑一次即可；也可以在同目录的 roster.overlay.json
// 里手写补充条目（字段同 roster.json），生成时会合并进来。
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const TMP = path.join(ROOT, '.tmp')
const OUT = path.join(ROOT, 'src/data/roster.json')
const OVERLAY = path.join(ROOT, 'scripts/roster.overlay.json')
const SOURCE = 'https://gi.yatta.moe/api/v2/chs/avatar'

const ELEMENT = {
  Fire: 'pyro',
  Water: 'hydro',
  Wind: 'anemo',
  Electric: 'electro',
  Grass: 'dendro',
  Ice: 'cryo',
  Rock: 'geo',
}

const WEAPON = {
  WEAPON_SWORD_ONE_HAND: '单手剑',
  WEAPON_CLAYMORE: '双手剑',
  WEAPON_POLE: '长柄武器',
  WEAPON_BOW: '弓',
  WEAPON_CATALYST: '法器',
}

/** 旅行者在数据源里统一叫「旅行者」，这里按形象区分 */
const NAME_OVERRIDE = { PlayerBoy: '旅行者·空', PlayerGirl: '旅行者·荧' }

async function loadSource() {
  const cache = path.join(TMP, 'yatta.json')
  if (process.argv.includes('--refresh') || !fs.existsSync(cache)) {
    console.log('下载', SOURCE)
    const res = await fetch(SOURCE, { signal: AbortSignal.timeout(60000) })
    if (!res.ok) throw new Error(`数据源返回 ${res.status}`)
    fs.mkdirSync(TMP, { recursive: true })
    fs.writeFileSync(cache, await res.text())
  }
  return JSON.parse(fs.readFileSync(cache, 'utf8')).data.items
}

const items = await loadSource()
const byAsset = new Map()
const skipped = []

// 「10000005-anemo」这类是旅行者按元素拆分的条目：同一形象只留一条，
// 元素在 App 里由用户切换，所以这里取最早的那条当基准
const travelers = new Map()

for (const [key, c] of Object.entries(items)) {
  const variant = /^(\d+)-/.exec(String(key))
  if (variant) {
    const base = variant[1]
    const prev = travelers.get(base)
    if (!prev || (c.release ?? 0) < (prev.c.release ?? 0)) travelers.set(base, { key, c })
    skipped.push({ id: key, reason: 'traveler variant' })
    continue
  }
  const rarity = c.rank
  const element = ELEMENT[c.element]
  const weapon = WEAPON[c.weaponType]
  const icon = c.icon

  if (!element || !weapon || (rarity !== 4 && rarity !== 5) || !icon?.startsWith('UI_AvatarIcon_')) {
    skipped.push({ id: key, name: c.name, reason: 'field mismatch', element: c.element, weapon: c.weaponType, rank: rarity })
    continue
  }

  const asset = icon.replace('UI_AvatarIcon_', '')
  const prev = byAsset.get(asset)
  if (prev) {
    skipped.push({ id: key, name: c.name, reason: 'duplicate asset', asset })
    continue
  }

  byAsset.set(asset, {
    id: String(key),
    name: NAME_OVERRIDE[asset] || c.name,
    asset,
    element,
    weapon,
    rarity,
    icon: `UI_AvatarIcon_${asset}`,
    splash: `UI_Gacha_AvatarImg_${asset}`,
    release: c.release ?? 0,
  })
}

for (const [base, { c }] of travelers) {
  const icon = c.icon
  if (!icon || !icon.startsWith('UI_AvatarIcon_')) {
    skipped.push({ id: base, reason: 'traveler without icon' })
    continue
  }
  const asset = icon.replace('UI_AvatarIcon_', '')
  if (byAsset.has(asset)) continue
  byAsset.set(asset, {
    id: base,
    name: NAME_OVERRIDE[asset] || c.name,
    asset,
    element: ELEMENT[c.element] || 'anemo',
    weapon: WEAPON[c.weaponType] || '单手剑',
    rarity: c.rank === 4 ? 4 : 5,
    icon,
    splash: `UI_Gacha_AvatarImg_${asset}`,
    release: c.release ?? 0,
    special: 'traveler',
  })
}

if (fs.existsSync(OVERLAY)) {
  const extra = JSON.parse(fs.readFileSync(OVERLAY, 'utf8'))
  for (const c of extra) {
    if (!byAsset.has(c.asset)) byAsset.set(c.asset, c)
  }
}

// 新角色在前；release 缺失的（多是 1.0 时期的老角色）按 id 升序垫底
const list = [...byAsset.values()].sort(
  (a, b) => (b.release || 0) - (a.release || 0) || Number(a.id) - Number(b.id),
)

if (process.argv.includes('--verify')) {
  const head = async (url) => {
    try {
      const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(20000) })
      return res.ok
    } catch {
      return false
    }
  }
  const verified = []
  for (let i = 0; i < list.length; i += 6) {
    const batch = list.slice(i, i + 6)
    const checks = await Promise.all(
      batch.map(async (c) => ({
        icon: await head(`https://enka.network/ui/${c.icon}.png`),
        splash: await head(`https://enka.network/ui/${c.splash}.png`),
      })),
    )
    batch.forEach((c, k) => {
      const { icon, splash } = checks[k]
      if (icon && splash) verified.push(c)
      else if (icon) {
        // 立绘缺失时退回头像，图鉴仍然可用
        verified.push({ ...c, splash: c.icon })
        skipped.push({ id: c.id, name: c.name, reason: 'splash 404, fallback to icon' })
      } else skipped.push({ id: c.id, name: c.name, reason: 'icon 404' })
    })
    process.stdout.write(`\rverify ${Math.min(i + 6, list.length)}/${list.length}`)
  }
  process.stdout.write('\n')
  list.length = 0
  list.push(...verified)
}

fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, JSON.stringify(list, null, 1) + '\n')
console.log(`写出 ${list.length} 名角色 -> src/data/roster.json`)
const byReason = skipped.reduce((m, s) => ((m[s.reason] = (m[s.reason] || 0) + 1), m), {})
console.log('跳过', JSON.stringify(byReason))
const odd = skipped.filter((s) => !['traveler variant', 'duplicate asset'].includes(s.reason))
if (odd.length) console.log(JSON.stringify(odd, null, 1))
console.log('最新 8：', list.slice(0, 8).map((c) => c.name).join(' '))
console.log('最早 8：', list.slice(-8).map((c) => c.name).join(' '))
