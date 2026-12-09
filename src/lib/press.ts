import { useCallback, useRef } from 'react'

interface PressOptions {
  onTap?: () => void
  onLongPress?: () => void
  /** 长按判定时长（毫秒） */
  delay?: number
}

/**
 * 手机上的“点按 / 长按”判定：移动超过 10px 视为滚动，直接放弃。
 * 用 Pointer Events，桌面端鼠标同样可用。
 */
export function usePress({ onTap, onLongPress, delay = 420 }: PressOptions) {
  const state = useRef({
    x: 0,
    y: 0,
    timer: 0,
    fired: false,
    down: false,
  })

  const clear = useCallback(() => {
    if (state.current.timer) {
      window.clearTimeout(state.current.timer)
      state.current.timer = 0
    }
  }, [])

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return
      state.current = { x: e.clientX, y: e.clientY, timer: 0, fired: false, down: true }
      if (onLongPress) {
        state.current.timer = window.setTimeout(() => {
          state.current.fired = true
          state.current.timer = 0
          onLongPress()
        }, delay)
      }
    },
    [onLongPress, delay],
  )

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!state.current.down) return
      const dx = e.clientX - state.current.x
      const dy = e.clientY - state.current.y
      if (dx * dx + dy * dy > 100) {
        clear()
        state.current.down = false
      }
    },
    [clear],
  )

  const onPointerUp = useCallback(() => {
    if (!state.current.down) return
    state.current.down = false
    const wasLong = state.current.fired
    clear()
    if (!wasLong) onTap?.()
  }, [clear, onTap])

  const onPointerCancel = useCallback(() => {
    state.current.down = false
    clear()
  }, [clear])

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel }
}
