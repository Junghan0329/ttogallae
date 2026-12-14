import { useEffect, useRef } from 'react'

/**
 * 카카오·구글 화면으로 이동했다가 뒤로가기로 돌아오거나(iOS 홈 화면 앱은 창을 닫고) 돌아왔을 때
 * "이동 중…" 으로 잠긴 버튼을 풀어 준다. LoginPage(로그인)와 ProfilePage(계정 연결)가 같이 쓴다.
 * 반환값 start() 를 이동 직전에 불러 두면, 막 이동을 시작한 1초 안에는 건드리지 않는다.
 */
export function useOAuthRelease(release: () => void): () => void {
  const startedAt = useRef(0)
  const releaseRef = useRef(release)
  useEffect(() => {
    releaseRef.current = release
  })

  useEffect(() => {
    const releaseIfStale = () => {
      if (Date.now() - startedAt.current > 1000) releaseRef.current()
    }
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) releaseRef.current() // 뒤로가기로 예전 화면이 그대로 복원된 경우
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') releaseIfStale()
    }
    window.addEventListener('pageshow', onPageShow)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', releaseIfStale)
    return () => {
      window.removeEventListener('pageshow', onPageShow)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', releaseIfStale)
    }
  }, [])

  return () => {
    startedAt.current = Date.now()
  }
}
