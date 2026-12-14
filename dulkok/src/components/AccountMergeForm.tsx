import { useEffect, useState, type FormEvent } from 'react'
import { useSession } from '../hooks/auth'
import { mergeIntoEmailAccount, socialOnlyProvider } from '../lib/accountMerge'
import { appUrl } from '../lib/invite'
import { errorMessage } from '../lib/supabase'

const LABEL = { google: '구글', kakao: '카카오' } as const

/**
 * "이미 이메일로 가입했어?" — 소셜로만 들어온 지금 계정을 원래 이메일 계정으로 합치는 칸.
 * 온보딩(새로 생긴 계정)과 정보 탭(로그인 연결)에서 쓴다. 이메일·비밀번호 계정이면 아무것도 안 보인다.
 */
export function AccountMergeForm({
  defaultOpen = false,
  className = '',
}: {
  defaultOpen?: boolean
  className?: string
}) {
  const user = useSession()?.user
  const [open, setOpen] = useState(defaultOpen)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 구글·카카오 연결 화면에서 뒤로가기로 이 화면이 그대로 복원되면, 이미 합쳐진 상태라 정보 탭으로 보낸다
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted && busy) window.location.replace(`${appUrl()}profile`)
    }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [busy])

  const provider = user ? socialOnlyProvider(user) : null
  if (!user || !provider) return null
  const label = LABEL[provider]

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!email.trim() || !password) {
      setError('이메일이랑 비밀번호를 넣어줘')
      return
    }
    const ok = window.confirm(
      `지금 ${label} 계정에 있는 기록은 이메일 계정으로 옮기고, 이 ${label} 쪽 또갈래 계정은 지울게. 그다음 이메일 계정에 ${label}${provider === 'google' ? '을' : '를'} 연결해. 계속할까?`,
    )
    if (!ok) return
    setBusy(true)
    setError(null)
    try {
      const result = await mergeIntoEmailAccount(email, password, provider!)
      if (result && !result.linked) {
        window.alert(result.reason)
        window.location.replace(`${appUrl()}profile`)
      }
      // 연결까지 성공하면 구글·카카오 화면으로 이동한다
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <div className={className}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="w-full text-center text-xs font-bold text-ink-sub underline underline-offset-2"
        >
          이미 이메일로 가입했어? 그 계정으로 합치기
        </button>
      </div>
    )
  }

  const input =
    'w-full rounded-2xl border border-line bg-paper px-3.5 py-3 text-sm outline-none focus:border-primary-soft focus:ring-4 focus:ring-primary-tint'

  return (
    <form
      onSubmit={submit}
      className={`space-y-2.5 rounded-3xl border border-line bg-surface p-4 shadow-card ${className}`}
    >
      <p className="text-sm font-bold text-ink">이메일 계정으로 합치기</p>
      <p className="text-xs leading-relaxed text-ink-sub">
        {label}로 로그인하면서 계정이 하나 더 생긴 거라면, 원래 이메일 계정의 이메일·비밀번호를 넣어줘. 이 계정의
        기록장·기록은 그쪽으로 옮겨지고, 다음부터 {label}로 로그인해도 그 계정으로 들어가.
      </p>
      <input
        type="email"
        autoComplete="username"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="이메일"
        className={input}
      />
      <input
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="비밀번호"
        className={input}
      />
      <p className="text-[11px] leading-relaxed text-ink-muted">
        두 계정 모두 기록이 있는 기록장을 갖고 있으면 합칠 수 없어. (혼자 만든 빈 기록장은 정리돼)
      </p>
      {error && <p className="text-xs font-bold text-primary-dark">{error}</p>}
      <div className="flex gap-2 pt-1">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setOpen(false)
            setError(null)
          }}
          className="squish min-h-[42px] flex-1 rounded-full border border-line bg-surface text-xs font-bold text-ink-sub disabled:opacity-50"
        >
          닫기
        </button>
        <button
          type="submit"
          disabled={busy}
          className="squish min-h-[42px] flex-1 rounded-full bg-primary text-xs font-bold text-white shadow-pop disabled:opacity-50"
        >
          {busy ? '처리 중…' : '합치기'}
        </button>
      </div>
    </form>
  )
}
