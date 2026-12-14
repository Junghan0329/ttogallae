import { appUrl } from './invite'
import { supabase, type OAuthProvider } from './supabase'

/**
 * 계정 합치기 (schema.sql 7장)
 * 이메일 계정(남길 계정)에 구글을 연결하려는데 그 구글로 이미 다른 또갈래 계정이 있을 때:
 * ① 남길 계정에서 표를 받고 → ② 그 구글로 로그인해 합치기 실행 → ③ 남길 계정으로 돌아와 구글 연결.
 * ②에서 로그인 계정이 바뀌므로 ③에서 돌아올 수 있게 남길 계정의 리프레시 토큰을 잠깐(최대 15분) 보관한다.
 * 구글·카카오로 다녀오는 동안 sessionStorage 는 비워질 수 있어서 localStorage 에 둔다.
 */
const KEY = 'ttogallae.accountMerge'
const TTL_MS = 14 * 60_000 // 서버 표(15분)보다 조금 짧게

export interface PendingMerge {
  token: string
  keeperId: string
  keeperEmail?: string
  provider: OAuthProvider
  refreshToken: string
  expiresAt: number
}

export function readPendingMerge(): PendingMerge | null {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return null
    const p = JSON.parse(raw) as PendingMerge
    if (!p?.token || !p.keeperId || !p.refreshToken || !(p.expiresAt > Date.now())) {
      clearPendingMerge()
      return null
    }
    return p
  } catch {
    clearPendingMerge()
    return null
  }
}

export function clearPendingMerge() {
  try {
    window.localStorage.removeItem(KEY)
  } catch {
    /* 저장소가 막혀 있으면 무시 */
  }
}

/** ① 남길 계정으로 로그인한 상태에서: 표를 받고 그 소셜 계정으로 로그인하러 간다 */
export async function startAccountMerge(provider: OAuthProvider): Promise<void> {
  const { data: s } = await supabase.auth.getSession()
  const session = s.session
  if (!session) throw new Error('로그인이 필요해')
  const { data: token, error } = await supabase.rpc('start_account_merge')
  if (error) throw error
  const pending: PendingMerge = {
    token: token as string,
    keeperId: session.user.id,
    keeperEmail: session.user.email,
    provider,
    refreshToken: session.refresh_token,
    expiresAt: Date.now() + TTL_MS,
  }
  try {
    window.localStorage.setItem(KEY, JSON.stringify(pending))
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

/** ② 없어질 계정으로 로그인한 상태에서: 합치기 실행 (이 계정은 지워진다) */
export async function finishAccountMerge(p: PendingMerge): Promise<'moved_couple' | 'merged'> {
  const { data, error } = await supabase.rpc('finish_account_merge', { merge_token: p.token })
  if (error) throw error
  return data as 'moved_couple' | 'merged'
}

/** 남길 계정으로 돌아온다. 실패하면 false (그땐 직접 로그인해야 한다) */
export async function returnToKeeper(p: PendingMerge): Promise<boolean> {
  // 지금 세션(없어질 계정)은 이 기기에서만 지운다. 서버 쪽은 계정이 지워졌거나 취소라면 그대로 둬도 된다
  await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
  const { data, error } = await supabase.auth.refreshSession({ refresh_token: p.refreshToken })
  return !error && data.session?.user.id === p.keeperId
}

/** ③ 남길 계정에 소셜 계정 연결 (구글·카카오 화면으로 이동) */
export async function linkAfterMerge(provider: OAuthProvider): Promise<void> {
  const { error } = await supabase.auth.linkIdentity({ provider, options: { redirectTo: `${appUrl()}profile` } })
  if (error) throw error
}
