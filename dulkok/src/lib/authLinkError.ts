// 메일 링크(가입 인증·비밀번호 재설정)가 만료됐거나 이미 쓴 링크라서 오류와 함께 돌아온 경우.
// 로그인 안 된 채로 앱에 들어오면 로그인 화면으로 옮겨 가면서 주소의 #error=… 가 사라지므로,
// 앱이 그려지기 전에 오류를 sessionStorage 로 옮겨 두고 주소는 깨끗하게 만든다.
// (정보 탭의 소셜 계정 연결 오류는 ProfilePage 가 주소에서 직접 읽으니 /profile 은 건드리지 않는다)

const KEY = 'ttogallae.authLinkError'

// 이 탭이 비밀번호 재설정 링크(#access_token=…&type=recovery)로 열렸는지.
// Supabase 가 주소를 읽고 지우기 전에 남겨 두려고, 이 파일은 lib/supabase.ts 가 클라이언트를 만들기 전에 불러온다
const RECOVERY_ARRIVAL = typeof window !== 'undefined' && /(?:^#|&)type=recovery(?:&|$)/.test(window.location.hash)

export function arrivedViaRecoveryLink(): boolean {
  return RECOVERY_ARRIVAL
}

export type AuthLinkError = 'expired' | 'denied'

export function captureAuthLinkError(): void {
  if (typeof window === 'undefined') return
  try {
    const { hash, search, pathname } = window.location
    if (pathname.replace(/\/+$/, '').endsWith('/profile')) return
    const h = new URLSearchParams(hash.replace(/^#/, ''))
    const q = new URLSearchParams(search)
    const code = h.get('error_code') ?? q.get('error_code')
    const err = h.get('error') ?? q.get('error')
    if (!code && !err) return
    const kind: AuthLinkError | null = code === 'otp_expired' ? 'expired' : err === 'access_denied' ? 'denied' : null
    if (!kind) return
    window.sessionStorage.setItem(KEY, kind)
    for (const k of ['error', 'error_code', 'error_description', 'sb']) q.delete(k)
    const rest = q.toString()
    window.history.replaceState(window.history.state, '', `${pathname}${rest ? `?${rest}` : ''}`)
  } catch {
    /* 저장소가 막혀 있으면 안내만 못 할 뿐 앱은 그대로 쓴다 */
  }
}

// 저장소에서 한 번 꺼낸 값은 여기 들고 있는다 (StrictMode 가 초기값 함수를 두 번 불러도 같은 값을 주게)
let taken: AuthLinkError | null | undefined

/** 저장소에서는 한 번 읽으면 지운다 (새로고침해도 같은 안내가 계속 뜨지 않게) */
export function takeAuthLinkError(): AuthLinkError | null {
  if (taken !== undefined) return taken
  try {
    const v = window.sessionStorage.getItem(KEY)
    window.sessionStorage.removeItem(KEY)
    taken = v === 'expired' || v === 'denied' ? v : null
  } catch {
    taken = null
  }
  return taken
}

/** 안내를 닫거나 처리했으면 다시 뜨지 않게 */
export function clearAuthLinkError(): void {
  taken = null
}

/** 로그인된 상태면 만료 링크 안내는 필요 없다 (나중에 로그아웃했을 때 엉뚱하게 뜨지 않게 지운다) */
export function discardAuthLinkError(): void {
  taken = null
  try {
    window.sessionStorage.removeItem(KEY)
  } catch {
    /* 무시 */
  }
}
