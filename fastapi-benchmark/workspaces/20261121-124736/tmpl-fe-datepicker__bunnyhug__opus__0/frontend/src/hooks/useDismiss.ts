import { type RefObject, useEffect, useRef } from "react"

export type DismissReason = "outside" | "escape"

/**
 * Calls `onDismiss` when the user presses Escape or points outside `ref`
 * while `enabled` is true.
 */
export function useDismiss(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
  onDismiss: (reason: DismissReason) => void,
) {
  const callback = useRef(onDismiss)
  callback.current = onDismiss

  useEffect(() => {
    if (!enabled) return

    const onPointerDown = (e: PointerEvent) => {
      const el = ref.current
      if (el && e.target instanceof Node && !el.contains(e.target)) {
        callback.current("outside")
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") callback.current("escape")
    }

    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [ref, enabled])
}
