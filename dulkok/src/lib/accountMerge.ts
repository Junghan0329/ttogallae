import { appUrl } from './invite'
import { supabase, type OAuthProvider } from './supabase'

/**
 * 계정 합치기 (schema.sql 7장)
 * 이메일 계정(남길 계정)에 구글을 연결하려는데 그 구글로 이미 다른 또갈래 계정이 있을 때:
 * ① 남길 계정에서 일회용 표를 받고 그 구글로 로그인하러 간다
 * ② 구글 쪽 계정(없어질 계정)으로 돌아와 [합치기] → 서버가 옮기고 지운다 → 이 기기에서 로그아웃
 * ③ 남길 계정으로 직접 다시 로그인하면 구글 연결을 이어서 한다
 * 남길 계정의 토큰은 기기에 따로 보관하지 않는다. 공용 기기에서 다른 사람이 이어받아 남길 계정으로 들어가지 못하게,
 * 돌아갈 때는 반드시 남길 계정의 비밀번호로 로그인해야 한다. 여기 저장하는 값은 비밀이 아니다 (표는 남길 계정만 쓸모없고, 서버가 15분 뒤 버린다).
 * 구글·카카오로 다녀오는 동안 sessionStorage 는 비워질 수 있어서 localStorage 에 둔다.
 */
const PENDING_KEY = 'ttogallae.accountMerge'
const LINK_KEY = 'ttogallae.linkAfterMerge'
const TTL_MS = 14 * 60_000 // 서버 표(15분)보다 조금 짧게
const STALE_MS = 60 * 60_000 // 시간이 지났다고 알려 줄 수 있게 한 시간은 남겨 둔다

export interface PendingMerge {
  token: string
  keeperId: string
  keeperEmail?: string
  provider: OAuthProvider
  startedAt: number
  expiresAt: number
  expired: boolean
  /** 표를 받은 지 10초가 안 됐다 (소셜 화면으로 넘어가는 중) */
  justStarted: boolean
}

export interface LinkAfterMerge {
  keeperId: string
  provider: OAuthProvider
}

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function remove(key: string) {
  try {
    window.localStorage.removeItem(key)
  } catch {
    /* 저장소가 막혀 있으면 무시 */
  }
}

function write(key: string, value: unknown) {
  window.localStorage.setItem(key, JSON.stringify(value))
}

function isProvider(v: unknown): v is OAuthProvider {
  return v === 'google' || v === 'kakao'
}

export function readPendingMerge(): PendingMerge | null {
  const p = readJson<Omit<PendingMerge, 'expired' | 'justStarted'>>(PENDING_KEY)
  if (!p) return null
  if (
    !p.token ||
    !p.keeperId ||
    !isProvider(p.provider) ||
    typeof p.startedAt !== 'number' ||
    !(p.expiresAt + STALE_MS > Date.now())
  ) {
    remove(PENDING_KEY)
    return null
  }
  const now = Date.now()
  return { ...p, expired: p.expiresAt <= now, justStarted: now - p.startedAt < 10_000 }
}

export function clearPendingMerge() {
  remove(PENDING_KEY)
}

export function readLinkAfterMerge(): LinkAfterMerge | null {
  const v = readJson<LinkAfterMerge & { expiresAt: number }>(LINK_KEY)
  if (!v) return null
  if (!v.keeperId || !isProvider(v.provider) || !(v.expiresAt > Date.now())) {
    remove(LINK_KEY)
    return null
  }
  return { keeperId: v.keeperId, provider: v.provider }
}

export function clearLinkAfterMerge() {
  remove(LINK_KEY)
}

/** 로그아웃할 때 남은 합치기 진행 상태를 모두 지운다 (다음 사람이 이어받지 않게) */
export function clearAccountMergeState() {
  remove(PENDING_KEY)
  remove(LINK_KEY)
}

/** ① 남길 계정으로 로그인한 상태에서: 표를 받고 그 소셜 계정으로 로그인하러 간다 */
export async function startAccountMerge(provider: OAuthProvider): Promise<void> {
  const { data: s } = await supabase.auth.getSession()
  const user = s.session?.user
  if (!user) throw new Error('로그인이 필요해')
  const { data: token, error } = await supabase.rpc('start_account_merge')
  if (error) throw error
  try {
    write(PENDING_KEY, {
      token: token as string,
      keeperId: user.id,
      keeperEmail: user.email,
      provider,
      startedAt: Date.now(),
      expiresAt: Date.now() + TTL_MS,
    })
  } catch {
    throw new Error('이 브라우저에선 저장 공간을 쓸 수 없어서 합치기를 할 수 없어')
  }
  const { error: oauthError } = await supabase.auth.signInWithOAuth({
    provider,
    // 구글에 계정이 여러 개면 어느 걸로 갈지 고르게 한다
    options: { redirectTo: appUrl(), queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined },
  })
  if (oauthError) {
    clearPendingMerge()
    throw oauthError
  }
}

/** ② 없어질 계정으로 로그인한 상태에서: 합치기 실행 (이 계정은 지워지고 이 기기에서 로그아웃된다) */
export async function finishAccountMerge(p: PendingMerge): Promise<void> {
  const { error } = await supabase.rpc('finish_account_merge', { merge_token: p.token })
  if (error) throw error
  clearPendingMerge()
  try {
    write(LINK_KEY, { keeperId: p.keeperId, provider: p.provider, expiresAt: Date.now() + 30 * 60_000 })
  } catch {
    /* 못 남겨도 정보 탭에서 직접 연결하면 된다 */
  }
  // 계정이 지워졌으니 서버 로그아웃은 필요 없고, 이 기기의 세션만 지운다
  await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
}

/** ③ 남길 계정에 소셜 계정 연결 (구글·카카오 화면으로 이동) */
export async function linkAfterMerge(provider: OAuthProvider): Promise<void> {
  const { error } = await supabase.auth.linkIdentity({
    provider,
    options: {
      redirectTo: `${appUrl()}profile`,
      queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined,
    },
  })
  if (error) throw error
}
