import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { registerServiceWorker } from './lib/notifications'
import { isDemo } from './lib/supabase'

async function start() {
  // 개발 서버 + 키 없음 → 가짜 데이터 미리보기 (배포 빌드에선 이 분기가 통째로 빠진다)
  if (import.meta.env.DEV && isDemo) {
    const { seedDemo } = await import('./dev/demo')
    seedDemo()
  }
  registerServiceWorker()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

start()
