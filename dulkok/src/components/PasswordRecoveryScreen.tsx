import { useState, type FormEvent } from 'react'
import { useSession } from '../hooks/auth'
import { completeRecovery, finishRecovery, useRecoveryUserId } from '../hooks/recovery'
import { useBodyScrollLock } from '../hooks/scrollLock'
import { errorMessage, supabase } from '../lib/supabase'
import { PrimaryButton } from './ui'

/** 비밀번호 재설정 메일 링크로 들어오면 어느 화면이든 맨 위에 뜨는 "새 비밀번호 정하기" */
export function PasswordRecoveryScreen() {
  const recoveryUserId = useRecoveryUserId()
  const session = useSession()
  // 링크로 들어온 바로 그 계정의 세션일 때만 (세션 확인 중이거나 다른 계정이면 띄우지 않는다)
  if (!recoveryUserId || !session || session.user.id !== recoveryUserId) return null
  // 계정마다 새로 그려서 이전 입력·완료 상태가 남지 않게
  return <RecoveryDialog key={recoveryUserId} email={session.user.email ?? ''} />
}

function RecoveryDialog({ email }: { email: string }) {
  useBodyScrollLock(true)
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (password.length < 6) return setError('비밀번호는 6자 이상이어야 해')
    if (password !== password2) return setError('비밀번호 두 개가 서로 달라')
    setBusy(true)
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      completeRecovery() // 새로고침해도 다시 묻지 않게
      setPassword('')
      setPassword2('')
      setDone(true)
      // 구글로만 가입했던 계정이면 로그인 수단 목록(이메일 추가)을 바로 반영
      void supabase.auth.refreshSession().catch(() => undefined)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const input =
    'w-full rounded-full border border-line bg-surface px-5 py-3 text-[15px] outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="recovery-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/40 px-5"
    >
      <div className="w-full max-w-[400px] rounded-3xl bg-paper p-6 shadow-pop">
        {done ? (
          <div className="text-center">
            <p className="text-4xl">🔐</p>
            <h2 id="recovery-title" className="mt-3 font-serif text-[21px] text-ink">
              새 비밀번호로 바꿨어!
            </h2>
            <p className="mt-1 text-sm text-ink-sub">다음부터는 이 비밀번호로 로그인하면 돼</p>
            <PrimaryButton className="mt-6 w-full" onClick={finishRecovery}>
              우리 기록장으로 가기 💗
            </PrimaryButton>
          </div>
        ) : (
          <form onSubmit={submit}>
            <p className="text-center text-4xl">🔑</p>
            <h2 id="recovery-title" className="mt-3 text-center font-serif text-[21px] text-ink">
              새 비밀번호 정하기
            </h2>
            <p className="mt-1 text-center text-sm text-ink-sub">메일 링크 확인 완료! 앞으로 쓸 비밀번호를 정해줘</p>
            {email && (
              <p className="mt-2 truncate rounded-full bg-primary-tint px-3 py-1.5 text-center text-xs font-bold text-primary-dark">
                {email}
              </p>
            )}
            <div className="mt-4 space-y-2.5">
              <input
                type="password"
                autoComplete="new-password"
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="새 비밀번호 (6자 이상)"
                className={input}
              />
              <input
                type="password"
                autoComplete="new-password"
                value={password2}
                onChange={(e) => setPassword2(e.target.value)}
                placeholder="새 비밀번호 한 번 더"
                className={input}
              />
            </div>
            {error && <p className="mt-3 text-center text-[13px] font-medium text-primary-dark">{error}</p>}
            <PrimaryButton type="submit" className="mt-5 w-full" disabled={busy}>
              {busy ? '바꾸는 중… 💭' : '이 비밀번호로 바꾸기 💗'}
            </PrimaryButton>
            <button
              type="button"
              onClick={finishRecovery}
              disabled={busy}
              className="mt-3 block w-full text-center text-xs text-ink-muted underline disabled:opacity-50"
            >
              나중에 할래 (지금은 그냥 들어가기)
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
