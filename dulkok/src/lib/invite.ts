const KEY = 'ttogallae.pendingInvite'
const TTL = 24 * 60 * 60_000

// 가입 인증 메일의 링크는 새 탭·다른 브라우저로 열리기 쉬워서 sessionStorage 대신 localStorage 에 24시간 보관한다.
// (인증 링크 자체에도 코드를 붙여 보내므로, 다른 브라우저에서 열려도 JoinPage 가 다시 기억한다)

/** 초대 링크로 들어왔을 때 로그인·가입을 거치는 동안 코드를 기억해둔다 */
export function rememberInvite(code: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ code: code.trim().toUpperCase(), at: Date.now() }))
  } catch {
    /* 저장소 차단 시 무시 */
  }
}

export function pendingInvite(): string {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return ''
    const { code, at } = JSON.parse(raw) as { code?: string; at?: number }
    if (!code || !at || Date.now() - at > TTL) {
      localStorage.removeItem(KEY)
      return ''
    }
    return code
  } catch {
    return ''
  }
}

export function clearInvite() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* 무시 */
  }
}

/** 짝꿍에게 보낼 초대 링크 */
export function inviteUrl(code: string): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}join?code=${encodeURIComponent(code)}`
}

/** 앱 주소 (배포된 곳 기준) */
export function appUrl(): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}`
}
