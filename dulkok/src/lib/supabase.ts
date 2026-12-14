import { createClient, type SupabaseClient } from '@supabase/supabase-js'
// 재설정 링크 주소를 Supabase 가 지우기 전에 기억해 두도록 클라이언트보다 먼저 평가한다
import './authLinkError'
import { authStorage } from './authStorage'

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

/** 일반 요청 / 사진 업로드 / 서버 함수(알림 발송) 시간 제한 */
const API_TIMEOUT_MS = 12_000
const STORAGE_TIMEOUT_MS = 60_000
const FUNCTIONS_TIMEOUT_MS = 30_000

function requestUrl(input: RequestInfo | URL): string {
  return typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
}

/**
 * 시간 제한이 있는 fetch.
 * 폰에서 요청 도중 앱을 나가면 OS 가 연결을 몰래 끊는데, 그냥 fetch 는 답을 영원히 기다린다.
 * 그러면 로그인 버튼·세션 확인·내 정보 조회가 전부 멈춰 무한 로딩이 된다. 그래서 일정 시간이 지나면 끊는다.
 * AbortSignal.any 는 iOS 17.4 부터라 직접 AbortController 로 묶는다.
 * 응답 본문을 읽는 도중 끊겨도 잡히게 성공했을 땐 타이머를 일부러 남겨 둔다 (다 읽은 뒤 abort 는 아무 일도 안 한다)
 */
export function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit, timeoutMs?: number): Promise<Response> {
  const target = requestUrl(input)
  const ms =
    timeoutMs ??
    (target.includes('/storage/v1/')
      ? STORAGE_TIMEOUT_MS
      : target.includes('/functions/v1/')
        ? FUNCTIONS_TIMEOUT_MS
        : API_TIMEOUT_MS)
  const controller = new AbortController()
  const outer = init?.signal ?? (input instanceof Request ? input.signal : undefined)
  const forward = () => controller.abort(outer?.reason)
  if (outer?.aborted) controller.abort(outer.reason)
  else outer?.addEventListener('abort', forward, { once: true })
  const timer = setTimeout(() => {
    outer?.removeEventListener('abort', forward)
    // 이름을 AbortError 로: DB 조회 라이브러리(postgrest)가 TimeoutError 는 최대 3번 다시 시도해서 12초가 55초가 된다
    controller.abort(new DOMException('Request timed out', 'AbortError'))
  }, ms)
  return fetch(input, { ...init, signal: controller.signal }).catch((e: unknown) => {
    clearTimeout(timer)
    outer?.removeEventListener('abort', forward)
    throw e
  })
}

/** 키가 없으면 앱이 설정 안내 화면만 보여주므로 실제로 호출되지 않는다 */
export const supabase: SupabaseClient = createClient(
  isSupabaseConfigured ? url! : 'https://placeholder.supabase.co',
  isSupabaseConfigured ? anonKey! : 'placeholder',
  {
    // 로그인 유지 설정에 따라 세션을 localStorage / sessionStorage 에 둔다 (lib/authStorage.ts)
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: authStorage },
    global: { fetch: (input, init) => fetchWithTimeout(input, init) },
  },
)

/**
 * 저장하지 않는 일회용 클라이언트 (계정 합치기에서 다른 계정의 비밀번호를 확인할 때만).
 * 세션은 메모리에만 있고, 주소창의 로그인 결과도 읽지 않아 주 클라이언트와 섞이지 않는다
 */
export function createEphemeralClient(): SupabaseClient {
  return createClient(url!, anonKey!, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: `ttogallae-ephemeral-${crypto.randomUUID()}`, // 다시 시도할 때 같은 이름 경고가 나지 않게
    },
    global: { fetch: (input, init) => fetchWithTimeout(input, init) },
  })
}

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
    const res = await fetchWithTimeout(`${url}/auth/v1/settings`, { headers: { apikey: anonKey! } }, 6_000)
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
  const code = (e as { code?: string })?.code
  if (code === 'over_email_send_rate_limit' || /only request this after/i.test(msg))
    return '메일을 너무 자주 요청했어. 1분쯤 뒤에 다시 해줘'
  if (code === 'email_not_confirmed') return '메일함에서 가입 인증 링크를 먼저 눌러줘'
  if (code === 'same_password') return '전에 쓰던 비밀번호와 다른 걸로 정해줘'
  if (code === 'weak_password') return '비밀번호가 너무 쉬워. 더 길고 섞인 걸로 정해줘'
  if (/Invalid login credentials/i.test(msg)) return '이메일이나 비밀번호가 맞지 않아'
  if (/User already registered/i.test(msg)) return '이미 가입된 이메일이야. 로그인해줘'
  if (/Password should be at least/i.test(msg)) return '비밀번호는 6자 이상이어야 해'
  if (/different from the old password|same_password/i.test(msg)) return '전에 쓰던 비밀번호와 다른 걸로 정해줘'
  if (/reauthenticat/i.test(msg)) return '보안을 위해 로그아웃했다가 다시 로그인한 뒤에 해줘'
  if (/Email not confirmed/i.test(msg)) return '메일함에서 가입 인증 링크를 먼저 눌러줘'
  if (/manual linking is disabled|manual_linking_disabled/i.test(msg))
    return '서버에 소셜 계정 연결 설정이 아직 꺼져 있어'
  if (/identity is already linked|identity_already_exists/i.test(msg))
    return '이 소셜 계정은 이미 다른 계정에 연결돼 있어'
  if (/at least 2 identities|single_identity_not_deletable/i.test(msg))
    return '로그인 수단이 하나뿐이라 연결을 끊을 수 없어'
  if (/getting user email|email.*external provider/i.test(msg))
    return '카카오에서 이메일 정보를 받지 못했어. 동의 화면에서 이메일 제공을 허용해줘'
  if (/rate limit/i.test(msg)) return '요청이 너무 많아. 잠깐 뒤에 다시 해줘'
  if (/Failed to fetch|fetch failed|NetworkError|Load failed/i.test(msg)) return '인터넷 연결을 확인해줘'
  if (/abort|timeout|timed out/i.test(msg)) return '서버 응답이 늦어지고 있어. 연결을 확인하고 다시 눌러줘'
  return msg
}
