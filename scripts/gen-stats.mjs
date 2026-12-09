// 生成面板计算所需的角色/武器成长数据与图标名
//   node scripts/gen-stats.mjs
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const SOURCE = path.join(ROOT, 'node_modules/genshin-db/src/min/data.min.json')
const OUT = path.join(ROOT, 'src/data/stats.json')

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '')
const raw = JSON.parse(fs.readFileSync(SOURCE, 'utf8'))
const zh = raw.data.ChineseSimplified

const charCurves = new Set()
const weaponCurves = new Set()
const pickCurves = (set, curve) => Object.values(curve || {}).forEach((c) => c && set.add(c))
const promotion = (list, keys) =>
  (list || []).map((p) => {
    const out = {}
    for (const k of keys) out[k] = p[k] ?? 0
    return out
  })

const characters = {}
for (const [key, st] of Object.entries(raw.stats.characters)) {
  pickCurves(charCurves, st.curve)
  characters[norm(key)] = {
    base: { hp: st.base.hp, attack: st.base.attack, defense: st.base.defense },
    curve: st.curve,
    specialized: st.specialized || '',
    promotion: promotion(st.promotion, ['hp', 'attack', 'defense', 'specialized']),
  }
}

const weapons = {}
for (const [key, st] of Object.entries(raw.stats.weapons)) {
  pickCurves(weaponCurves, st.curve)
  weapons[norm(key)] = {
    base: { attack: st.base?.attack ?? 0 },
    curve: st.curve,
    specialized: st.specialized || '',
    promotion: promotion(st.promotion, ['attack', 'specialized']),
  }
}

const curves = { characters: {}, weapons: {} }
for (const [ns, names] of [
  ['characters', charCurves],
  ['weapons', weaponCurves],
]) {
  for (const name of names) {
    const series = {}
    for (const [level, row] of Object.entries(raw.curve[ns])) {
      const v = row[name]
      if (v !== undefined) series[level] = v
    }
    if (Object.keys(series).length > 0) curves[ns][name] = series
  }
}

// 角色 id → 名字 key（面板查表用）
const characterIds = {}
for (const [key, value] of Object.entries(zh.characters)) {
  if (value?.id) characterIds[String(value.id)] = norm(key)
}

// 技能图标与命之座图标（文件名直接拼 enka.network/ui/<name>.png）
const characterIcons = {}
for (const key of Object.keys(zh.characters)) {
  const normKey = norm(key)
  const talent = raw.image.talents?.[key] ?? raw.image.talents?.[normKey]
  const cons = raw.image.constellations?.[key] ?? raw.image.constellations?.[normKey]
  if (!talent && !cons) continue
  characterIcons[normKey] = {
    talents: {
      auto: talent?.filename_combat1 ?? '',
      skill: talent?.filename_combat2 ?? '',
      burst: talent?.filename_combat3 ?? '',
    },
    constellations: cons ? [1, 2, 3, 4, 5, 6].map((i) => cons[`filename_c${i}`] ?? '') : [],
  }
}

const weaponIcons = {}
for (const [key, img] of Object.entries(raw.image.weapons)) {
  if (img.filename_icon) weaponIcons[norm(key)] = img.filename_icon
}

// 圣遗物图标固定格式：UI_RelicIcon_<套装id>_<部位序号>
// 部位序号：生之花 4 / 死之羽 2 / 时之沙 5 / 空之杯 1 / 理之冠 3
const SLOT_SUFFIX = { flower: '4', plume: '2', sands: '5', goblet: '1', circlet: '3' }
const artifactIcons = {}
for (const [key, value] of Object.entries(zh.artifacts)) {
  if (!value?.id) continue
  artifactIcons[norm(key)] = { id: String(value.id), slots: SLOT_SUFFIX }
}

fs.writeFileSync(
  OUT,
  JSON.stringify({ characters, weapons, curves, characterIds, characterIcons, weaponIcons, artifactIcons }),
)
console.log(
  'characters', Object.keys(characters).length,
  'weapons', Object.keys(weapons).length,
  'curves', Object.keys(curves.characters).length + '/' + Object.keys(curves.weapons).length,
  'weaponIcons', Object.keys(weaponIcons).length,
  'artifactIcons', Object.keys(artifactIcons).length,
  'characterIcons', Object.keys(characterIcons).length,
  'bytes', fs.statSync(OUT).size,
)
