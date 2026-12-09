import type { ElementKey } from '../lib/types'
import { elementMeta } from '../lib/elements'

/** 手绘的七元素小图标，省掉一次网络请求，也没有版权素材问题 */
export function ElementIcon({ element, size = 14 }: { element: ElementKey; size?: number }) {
  const meta = elementMeta(element)
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    xmlns: 'http://www.w3.org/2000/svg',
    'aria-hidden': true,
  } as const

  switch (element) {
    case 'pyro':
      return (
        <svg {...common} fill={meta.color}>
          <path d="M12.6 2.2c.6 3.2-.4 4.9-1.9 6.6-1.7 1.9-3.6 3.5-3.6 6.3A5.9 5.9 0 0 0 12.9 21a5.6 5.6 0 0 0 5.5-5.6c0-2.4-1.2-4.2-2.7-5.9-.4 1.6-1.1 2.5-2.2 3.1.2-3.6-.2-7.3-.9-10.4z" />
        </svg>
      )
    case 'hydro':
      return (
        <svg {...common} fill={meta.color}>
          <path d="M12 2.7c3.2 4.1 6.2 7 6.2 10.1a6.2 6.2 0 1 1-12.4 0c0-3.1 3-6 6.2-10.1z" />
        </svg>
      )
    case 'anemo':
      return (
        <svg {...common} stroke={meta.color} strokeWidth="2" strokeLinecap="round">
          <path d="M3.8 9.4c2-3.7 6.8-5.2 10.8-3.3" />
          <path d="M20.2 14.6c-2 3.7-6.8 5.2-10.8 3.3" />
          <circle cx="12" cy="12" r="1.7" fill={meta.color} stroke="none" />
        </svg>
      )
    case 'electro':
      return (
        <svg {...common} fill={meta.color}>
          <path d="M13.8 2 5.4 13.2h4.6L9.2 22l8.4-11.6h-4.7z" />
        </svg>
      )
    case 'dendro':
      return (
        <svg {...common} fill={meta.color}>
          <path d="M20.6 3.4C10 3.8 4 8.6 4 14.9c0 2.6 1.7 4.6 4.3 4.6 6 0 11.4-5.6 12.3-16.1z" />
          <path d="M5.2 19.4C8 14.4 12 10.4 17 7.4" stroke="#151824" strokeWidth="1.1" strokeLinecap="round" fill="none" />
        </svg>
      )
    case 'cryo':
      return (
        <svg {...common} stroke={meta.color} strokeWidth="1.9" strokeLinecap="round">
          <path d="M12 3.2v17.6" />
          <path d="M4.4 7.6 19.6 16.4" />
          <path d="M19.6 7.6 4.4 16.4" />
          <path d="m9.6 4.4 2.4 2.3 2.4-2.3M9.6 19.6l2.4-2.3 2.4 2.3" />
        </svg>
      )
    case 'geo':
      return (
        <svg {...common} fill={meta.color}>
          <path d="M12 2.6 19.4 10 12 21.4 4.6 10z" />
          <path d="M12 6.6 16 10l-4 6.4L8 10z" fill="#151824" opacity="0.55" />
        </svg>
      )
  }
}
