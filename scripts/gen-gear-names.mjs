// 从 genshin-db 生成「GOOD key → 中文名」映射，供导入功能使用
//   node scripts/gen-gear-names.mjs
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const SOURCE = path.join(ROOT, 'node_modules/genshin-db/src/min/data.min.json')
const OUT = path.join(ROOT, 'src/data/gear.json')

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '')

const raw = JSON.parse(fs.readFileSync(SOURCE, 'utf8'))
const zh = raw.data.ChineseSimplified

const out = { characters: {}, weapons: {}, artifacts: {}, weaponRarity: {}, weaponType: {} }
for (const [key, value] of Object.entries(zh.characters)) {
  out.characters[norm(key)] = { id: value.id, name: value.name }
}
for (const [key, value] of Object.entries(zh.weapons)) {
  out.weapons[norm(key)] = value.name
  if (value.rarity) out.weaponRarity[norm(key)] = value.rarity
  if (value.weaponText) out.weaponType[norm(key)] = value.weaponText
}
for (const [key, value] of Object.entries(zh.artifacts)) {
  out.artifacts[norm(key)] = value.name
}

fs.writeFileSync(OUT, JSON.stringify(out))
console.log(
  'characters', Object.keys(out.characters).length,
  'weapons', Object.keys(out.weapons).length,
  'artifact sets', Object.keys(out.artifacts).length,
  '->', path.relative(ROOT, OUT),
)
