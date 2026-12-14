import { appUrl } from './invite'
import { createEphemeralClient, supabase, type OAuthProvider } from './supabase'

/**
 * 계정 합치기 (schema.sql 7장)
 * 구글·카카오로 로그인했더니 또갈래 계정이 하나 더 생긴 경우, 지금 로그인한 계정(없어질 계정)에서
 * 원래 이메일 계정의 이메일·비밀번호를 입력해 한 화면에서 합친다.
 *  - 지금 계정의 주인: 방금 한 소셜 로그인 세션으로 증명
 *  - 이메일 계정의 주인: 비밀번호로 증명 (저장하지 않는 일회용 클라이언트로 로그인, 토큰은 메모리에만)
 * 합친 뒤 그 이메일 계정으로 로그인 상태를 바꾸고, 소셜 계정을 한 번 연결하면 끝난다.
 * 기기에 진행 상태를 남기지 않아서 공용 기기에서 다른 사람이 이어받을 수 없다.
 */

const OPEN_MERGE_KEY = 'ttogallae.openMergeForm'
let openMergeFlag: boolean | null = null

/** 안내 카드에서 소셜 로그인하러 가기 직전에: 돌아오면 합치기 칸을 펼쳐 두라는 표시 (비밀 아님, 이 탭에서만) */
export function markOpenMergeForm() {
  try {
    window.sessionStorage.setItem(OPEN_MERGE_KEY, '1')
  } catch {
    /* 못 남겨도 정보 탭 아래 로그인 연결에서 찾을 수 있다 */
  }
}

/** 돌아온 뒤 한 번: 합치기 칸을 펼쳐야 하는지. 처음 읽을 때 지우고, 같은 페이지에선 같은 답을 돌려준다 */
export function takeOpenMergeFlag(): boolean {
  if (openMergeFlag === null) {
    try {
      openMergeFlag = window.sessionStorage.getItem(OPEN_MERGE_KEY) === '1'
      window.sessionStorage.removeItem(OPEN_MERGE_KEY)
    } catch {
      openMergeFlag = false
    }
  }
  return openMergeFlag
}

/** 지금 로그인한 계정이 이메일·비밀번호 없이 소셜로만 들어온 계정인지, 그렇다면 어떤 소셜인지 */
export function socialOnlyProvider(user: {
  app_metadata?: Record<string, unknown>
  identities?: { provider: string }[]
}): OAuthProvider | null {
  const providers = new Set([
    ...(((user.app_metadata?.providers as string[] | undefined) ?? []) as string[]),
    ...(user.identities ?? []).map((i) => i.provider),
  ])
  if (providers.has('email')) return null
  if (providers.has('google')) return 'google'
  if (providers.has('kakao')) return 'kakao'
  return null
}

/**
 * 지금 계정을 이메일 계정으로 합치고, 그 계정에 소셜 계정을 연결하러 간다 (성공하면 소셜 화면으로 이동).
 * 합치기는 됐는데 연결만 실패하면 { linked: false } 를 돌려준다 (이미 이메일 계정으로 로그인된 상태).
 */
export async function mergeIntoEmailAccount(
  email: string,
  password: string,
  provider: OAuthProvider,
): Promise<{ linked: false; reason: string } | void> {
  const { data: s } = await supabase.auth.getSession()
  const current = s.session?.user
  if (!current) throw new Error('로그인이 필요해')

  const temp = createEphemeralClient()
  const { data: signIn, error: signInError } = await temp.auth.signInWithPassword({ email: email.trim(), password })
  if (signInError) throw signInError
  const keeper = signIn.session
  if (!keeper) throw new Error('이메일 계정에 로그인하지 못했어')
  if (keeper.user.id === current.id) {
    await temp.auth.signOut({ scope: 'local' }).catch(() => undefined)
    throw new Error('지금 로그인한 계정과 같은 계정이야')
  }

  try {
    const { data: token, error: startError } = await temp.rpc('start_account_merge')
    if (startError) throw startError
    const { error: finishError } = await supabase.rpc('finish_account_merge', { merge_token: token as string })
    if (finishError) throw finishError
  } catch (e) {
    // 합치지 못했으면 방금 만든 이메일 계정 세션을 서버에서 바로 끊는다
    await temp.auth.signOut({ scope: 'local' }).catch(() => undefined)
    throw e
  }

  // 지금 계정은 지워졌다 → 이 기기의 세션을 이메일 계정 것으로 바로 덮어쓴다 (로그인 유지 설정에 맞는 저장소로 들어간다).
  // 먼저 로그아웃하면 로그인 화면으로 튕겼다가 돌아오므로 하지 않는다
  const { error: setError } = await supabase.auth.setSession({
    access_token: keeper.access_token,
    refresh_token: keeper.refresh_token,
  })
  if (setError) {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined) // 지워진 계정 세션은 이 기기에서 치운다
    return { linked: false, reason: '합쳤어! 이메일 계정으로 다시 로그인한 다음 정보 → 로그인 연결에서 연결해줘' }
  }

  const { error: linkError } = await supabase.auth.linkIdentity({
    provider,
    options: {
      redirectTo: `${appUrl()}profile`,
      queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined,
    },
  })
  if (linkError) return { linked: false, reason: '합쳤어! 정보 → 로그인 연결에서 한 번만 더 눌러줘' }
}
