import type { Session } from '@supabase/supabase-js'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { queryClient } from '../lib/queryClient'
import { demoView, isDemo, isSupabaseConfigured, supabase } from '../lib/supabase'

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
  const { error } = await supabase.auth.signOut()
  if (error) await supabase.auth.signOut({ scope: 'local' })
}
