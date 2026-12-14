import { useEffect } from 'react'

/** 시트·확대 화면이 떠 있는 동안 뒤 화면이 같이 스크롤되지 않게 잠근다 (닫히면 원래대로) */
export function useBodyScrollLock(active = true) {
  useEffect(() => {
    if (!active) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [active])
}
