import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { registerServiceWorker } from './lib/notifications'
import { isDemo } from './lib/supabase'

/** iOS 사파리·모바일 크롬에서 페이지 핀치 확대/축소 차단 (지도 캔버스 내부는 예외) */
function lockMobileZoom() {
  if (typeof document === 'undefined') return
  const isInsideMap = (target: EventTarget | null) =>
    target instanceof Element && Boolean(target.closest('[data-allow-map-zoom="true"]'))

  const preventGesture = (e: Event) => {
    if (!isInsideMap(e.target)) e.preventDefault()
  }
  document.addEventListener('gesturestart', preventGesture, { passive: false })
  document.addEventListener('gesturechange', preventGesture, { passive: false })
  document.addEventListener('gestureend', preventGesture, { passive: false })

  document.addEventListener(
    'touchmove',
    (e: TouchEvent) => {
      if (e.touches.length > 1 && !isInsideMap(e.target)) {
        e.preventDefault()
      }
    },
    { passive: false },
  )
}

async function start() {
  // 개발 서버 + 키 없음 → 가짜 데이터 미리보기 (배포 빌드에선 이 분기가 통째로 빠진다)
  if (import.meta.env.DEV && isDemo) {
    const { seedDemo } = await import('./dev/demo')
    seedDemo()
  }
  lockMobileZoom()
  registerServiceWorker()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

start()
