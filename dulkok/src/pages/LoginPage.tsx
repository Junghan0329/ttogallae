import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import { PrimaryButton } from '../components/ui'
import { useGate } from '../hooks/data'
import { appUrl, inviteUrl, pendingInvite } from '../lib/invite'
import { errorMessage, supabase } from '../lib/supabase'

type Mode = 'login' | 'signup'

export default function LoginPage() {
  const gate = useGate()
  const [mode, setMode] = useState<Mode>(pendingInvite() ? 'signup' : 'login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  if (gate === 'ready') return <Navigate to="/" replace />
  if (gate === 'noProfile' || gate === 'noCouple') return <Navigate to="/onboarding" replace />
  if (gate === 'unconfigured' || gate === 'error') return <Navigate to="/" replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setNotice(null)
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('이메일 주소를 확인해줘')
    if (password.length < 6) return setError('비밀번호는 6자 이상이어야 해')
    if (mode === 'signup' && password !== password2) return setError('비밀번호 두 개가 서로 달라')
    setBusy(true)
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (error) throw error
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          // 인증 메일 링크가 다른 브라우저에서 열려도 초대 코드가 따라가도록
          options: { emailRedirectTo: pendingInvite() ? inviteUrl(pendingInvite()) : appUrl() },
        })
        if (error) throw error
        if (!data.session) {
          setNotice('메일함에 가입 인증 링크를 보냈어. 링크를 누른 다음 여기서 로그인해줘 📮')
          setMode('login')
        }
      }
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const input =
    'w-full rounded-full border border-line bg-surface px-5 py-3 text-[15px] outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint'

  return (
    <div className="flex flex-1 flex-col px-5 pt-16 pb-8">
      <div className="text-center">
        <p aria-hidden className="flex items-end justify-center gap-1 text-5xl">
          <span className="animate-float">🐰</span>
          <span className="mb-3 text-3xl animate-heartbeat">💗</span>
          <span className="animate-float [animation-delay:-1.5s]">🐻</span>
        </p>
        <p className="mt-4 font-serif text-5xl text-primary">또갈래</p>
        <p className="mt-2 font-serif text-[16px] text-ink-sub">또 가고 싶은 곳, 우리의 데이트 기록 🍓</p>
      </div>

      {pendingInvite() && (
        <p className="mt-8 rounded-3xl border-2 border-dashed border-primary-soft bg-primary-tint px-4 py-3 text-center text-sm font-bold text-primary-dark">
          💌 짝꿍이 초대했어! 가입하거나 로그인하면 바로 연결돼
        </p>
      )}

      <div className="mt-8 grid grid-cols-2 rounded-full bg-primary-tint p-1">
        {(['login', 'signup'] as Mode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setMode(m)
              setError(null)
            }}
            className={`squish rounded-full py-2.5 text-sm font-bold transition-colors ${mode === m ? 'bg-surface text-primary-dark shadow-card' : 'text-ink-sub'}`}
          >
            {m === 'login' ? '로그인' : '회원가입'}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="mt-5 space-y-2.5">
        <input
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="이메일"
          className={input}
        />
        <input
          type="password"
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="비밀번호 (6자 이상)"
          className={input}
        />
        {mode === 'signup' && (
          <input
            type="password"
            autoComplete="new-password"
            value={password2}
            onChange={(e) => setPassword2(e.target.value)}
            placeholder="비밀번호 한 번 더"
            className={input}
          />
        )}
        {error && <p className="text-center text-[13px] font-medium text-primary-dark">{error}</p>}
        {notice && <p className="text-center text-[13px] font-medium text-sage">{notice}</p>}
        <PrimaryButton type="submit" className="mt-2 w-full" disabled={busy}>
          {busy ? '잠깐만… 💭' : mode === 'login' ? '로그인 💗' : '가입하기 💗'}
        </PrimaryButton>
      </form>

      <p className="mt-auto pt-10 text-center text-xs leading-relaxed text-ink-muted">
        둘 다 각자 계정으로 가입한 다음,
        <br />한 명이 기록장을 만들고 초대 코드로 연결하면 돼
      </p>
    </div>
  )
}
