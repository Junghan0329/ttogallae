import type { Session } from '@supabase/supabase-js'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { discardAuthLinkError } from '../lib/authLinkError'
import { hasSessionInActiveStorage, isRememberEnabled } from '../lib/authStorage'
import { disableDeviceNotifications } from '../lib/notifications'
import { queryClient } from '../lib/queryClient'
import { demoView, isDemo, isSupabaseConfigured, supabase } from '../lib/supabase'
import { syncRecovery } from './recovery'

interface AuthState {
  /** undefined = 아직 확인 중, null = 로그아웃 상태 */
  session: Session | null | undefined
}

const AuthContext = createContext<AuthState>({ session: undefined })

/** 데모 모드용 가짜 로그인 */
const DEMO_SESSION = { user: { id: 'demo-user-a', email: 'demo@ttogallae.app' } } as Session

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(
    isDemo ? (demoView === 'signedout' ? null : DEMO_SESSION) : isSupabaseConfigured ? undefined : null,
  )

  useEffect(() => {
    if (!isSupabaseConfigured) return
    // 구독하자마자 INITIAL_SESSION 이벤트로 저장된 세션이 오므로 getSession 을 따로 부르지 않는다 (경합 방지)
    let initialized = false
    let lastUserId: string | undefined
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      // 로그인 유지 OFF(sessionStorage)일 때 다른 탭에서 로그인하면 그 소식(BroadcastChannel)이 이 탭에도 오는데,
      // 이 탭 저장소엔 토큰이 없어 요청이 로그인 안 된 채로 나가 온보딩으로 잘못 튕긴다. 그런 소식은 무시한다
      if (s && !isRememberEnabled() && !hasSessionInActiveStorage()) return
      // 재설정 링크로 열린 탭이면 새 비밀번호 화면 시작, 다른 계정·로그아웃이면 지움
      syncRecovery(s?.user.id)
      if (s) discardAuthLinkError()
      // 다른 계정으로 바뀌거나 로그아웃하면 이전 사람 데이터가 화면에 남지 않게 캐시를 비운다 (첫 세션 확정 뒤부터)
      if (initialized && s?.user.id !== lastUserId) queryClient.clear()
      initialized = true
      lastUserId = s?.user.id
      setSession(s)
    })
    return () => {
      sub.subscription.unsubscribe()
    }
  }, [])

  return <AuthContext.Provider value={{ session }}>{children}</AuthContext.Provider>
}

export function useSession(): Session | null | undefined {
  return useContext(AuthContext).session
}

/** 로그아웃. 오프라인이라 서버 세션을 못 끊으면 이 기기에서만이라도 로그아웃한다 */
export async function signOut() {
  // 이 기기의 푸시 구독을 먼저 지운다. 안 그러면 같은 폰에서 다른 계정으로 바꿔도
  // 이전 계정 짝꿍의 알림이 계속 오고, 새 계정은 같은 endpoint 행을 못 덮어써서 알림 켜기가 실패한다
  // 인터넷이 불안정해도 로그아웃이 오래 멈추지 않게 최대 2.5초만 기다린다
  const cleanup = (async () => {
    const userId = (await supabase.auth.getSession()).data.session?.user.id
    if (userId) await disableDeviceNotifications(userId)
  })().catch(() => undefined)
  await Promise.race([cleanup, new Promise((resolve) => setTimeout(resolve, 2500))])
  const { error } = await supabase.auth.signOut()
  if (error) await supabase.auth.signOut({ scope: 'local' })
}
