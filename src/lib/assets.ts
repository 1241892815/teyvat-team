import type { Character } from './types'

const UI = 'https://enka.network/ui'

/** 头像（小图，约 30KB） */
export function iconUrl(c: Character): string {
  return `${UI}/${c.icon}.png`
}

/** 立绘（大图，0.5~2.6MB） */
export function splashUrl(c: Character): string {
  return `${UI}/${c.splash}.png`
}

/**
 * 立绘的缩略版本：借 weserv 图片代理在线缩放并转 webp，
 * 手机上首屏快得多。请求失败时调用方应回退到 splashUrl。
 */
export function splashPreviewUrl(c: Character): string {
  return `https://images.weserv.nl/?url=enka.network/ui/${c.splash}.png&w=900&output=webp&q=82`
}
