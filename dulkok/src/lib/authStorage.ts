/** Supabase auth 가 받는 동기 저장소 모양 */
type SupportedStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

// 로그인 유지 · 이메일 저장 (기기별 설정)
// - 로그인 유지 ON(기본): 세션을 localStorage 에 → 앱을 닫아도 로그인 유지
// - 로그인 유지 OFF: 세션을 sessionStorage 에 → 이 탭·앱을 닫으면 로그아웃
// 플래그 자체는 localStorage 에 둔다 (카카오·구글로 다녀오는 동안에도 유지되게)

const REMEMBER_KEY = 'ttogallae.remember'
const SAVED_EMAIL_KEY = 'ttogallae.savedEmail'

function local(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function session(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

function safeGet(s: Storage | null, key: string): string | null {
  try {
    return s?.getItem(key) ?? null
  } catch {
    return null
  }
}

function safeSet(s: Storage | null, key: string, value: string) {
  try {
    s?.setItem(key, value)
  } catch {
    /* 저장소가 막혀 있으면 무시 (시크릿 모드 등) */
  }
}

function safeRemove(s: Storage | null, key: string) {
  try {
    s?.removeItem(key)
  } catch {
    /* 무시 */
  }
}

/** 로그인 유지 여부. 값이 없으면(기존 사용자 포함) 켜진 것으로 본다 */
export function isRememberEnabled(): boolean {
  return safeGet(local(), REMEMBER_KEY) !== '0'
}

/** 로그인 버튼을 누르기 직전에 부른다. 반대쪽 저장소에 남은 옛 세션(sb- 키)은 지운다 */
export function setRememberEnabled(on: boolean) {
  safeSet(local(), REMEMBER_KEY, on ? '1' : '0')
  const other = on ? session() : local()
  if (!other) return
  try {
    const stale: string[] = []
    for (let i = 0; i < other.length; i++) {
      const k = other.key(i)
      if (k?.startsWith('sb-')) stale.push(k)
    }
    stale.forEach((k) => safeRemove(other, k))
  } catch {
    /* 무시 */
  }
}

/** Supabase 세션 저장소: 로그인 유지 설정에 따라 localStorage / sessionStorage 를 고른다 */
export const authStorage: SupportedStorage = {
  getItem(key) {
    return safeGet(isRememberEnabled() ? local() : session(), key)
  },
  setItem(key, value) {
    const on = isRememberEnabled()
    safeSet(on ? local() : session(), key, value)
    safeRemove(on ? session() : local(), key) // 양쪽에 같은 세션이 남지 않게
  },
  removeItem(key) {
    safeRemove(local(), key)
    safeRemove(session(), key)
  },
}

/** 지금 쓰는 저장소에 Supabase 로그인 토큰(sb-…-auth-token)이 실제로 들어 있는지 */
export function hasSessionInActiveStorage(): boolean {
  const s = isRememberEnabled() ? local() : session()
  if (!s) return false
  try {
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i)
      if (k?.startsWith('sb-') && k.endsWith('-auth-token')) return true
    }
  } catch {
    /* 무시 */
  }
  return false
}

/** 저장해 둔 이메일 (비밀번호는 절대 저장하지 않는다) */
export function getSavedEmail(): string {
  return safeGet(local(), SAVED_EMAIL_KEY) ?? ''
}

export function setSavedEmail(email: string | null) {
  if (email) safeSet(local(), SAVED_EMAIL_KEY, email)
  else safeRemove(local(), SAVED_EMAIL_KEY)
}
