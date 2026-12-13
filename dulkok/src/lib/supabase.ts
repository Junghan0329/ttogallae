import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

/** .env.local 에 Supabase 키가 들어있는지 */
export const isSupabaseConfigured = !!(url && anonKey && /^https:\/\/.+/.test(url))

/** 개발 서버에서 키가 없으면 가짜 데이터로 화면을 보여주는 미리보기 모드 (src/dev/demo.ts). 배포 빌드에선 항상 false */
export const isDemo = import.meta.env.DEV && !isSupabaseConfigured

/**
 * 미리보기에서 볼 단계 (처음 연 주소의 ?demo= 값, 새로고침 전까지 유지)
 * signedout: 로그인 화면 / noprofile: 온보딩 1단계 / nocouple: 온보딩 2단계 / 없음: 연결된 커플
 */
export const demoView: string | null = isDemo ? new URLSearchParams(window.location.search).get('demo') : null

/** 키가 없으면 앱이 설정 안내 화면만 보여주므로 실제로 호출되지 않는다 */
export const supabase: SupabaseClient = createClient(
  isSupabaseConfigured ? url! : 'https://placeholder.supabase.co',
  isSupabaseConfigured ? anonKey! : 'placeholder',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } },
)

export const PHOTO_BUCKET = 'photos'

export type OAuthProvider = 'google' | 'kakao'

/**
 * Supabase 에서 켜 둔 소셜 로그인 공급자 목록 (공개 설정 API).
 * 꺼진 공급자 버튼을 누르면 앱 밖 JSON 오류 화면으로 튕기므로, 켜진 것만 버튼을 보여주려고 쓴다.
 * 못 읽으면 빈 목록 = 버튼 숨김.
 */
export async function fetchEnabledOAuthProviders(): Promise<OAuthProvider[]> {
  if (!isSupabaseConfigured) return []
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonKey! } })
    if (!res.ok) return []
    const json = (await res.json()) as { external?: Record<string, boolean> }
    return (['kakao', 'google'] as const).filter((p) => json.external?.[p] === true)
  } catch {
    return []
  }
}

/** Supabase/PostgREST 오류를 사용자에게 보여줄 한국어 문장으로 */
export function errorMessage(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e)
  if (/Invalid login credentials/i.test(msg)) return '이메일이나 비밀번호가 맞지 않아'
  if (/User already registered/i.test(msg)) return '이미 가입된 이메일이야. 로그인해줘'
  if (/Password should be at least/i.test(msg)) return '비밀번호는 6자 이상이어야 해'
  if (/Email not confirmed/i.test(msg)) return '메일함에서 가입 인증 링크를 먼저 눌러줘'
  if (/rate limit/i.test(msg)) return '요청이 너무 많아. 잠깐 뒤에 다시 해줘'
  if (/Failed to fetch|NetworkError/i.test(msg)) return '인터넷 연결을 확인해줘'
  return msg
}
