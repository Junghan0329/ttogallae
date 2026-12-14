import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import { LoadingNotice } from '../components/AppLayout'
import { PrimaryButton } from '../components/ui'
import { useSession } from '../hooks/auth'
import { useGate } from '../hooks/data'
import { useOAuthRelease } from '../hooks/useOAuthRelease'
import { getSavedEmail, isRememberEnabled, setRememberEnabled, setSavedEmail } from '../lib/authStorage'
import { clearAuthLinkError, takeAuthLinkError } from '../lib/authLinkError'
import { appUrl, inviteUrl, pendingInvite } from '../lib/invite'
import { errorMessage, fetchEnabledOAuthProviders, supabase } from '../lib/supabase'

type Mode = 'login' | 'signup' | 'reset'

const RESEND_COOLDOWN_MS = 60_000

/** 인증 안 된 이메일로 로그인하려는 경우 */
function isEmailNotConfirmed(e: { message?: string; code?: string }) {
  return e.code === 'email_not_confirmed' || /Email not confirmed/i.test(e.message ?? '')
}

/** 같은 이메일로 이미 가입된 경우 (이메일 가입 또는 구글로 먼저 가입) */
function isAlreadyRegistered(e: { message?: string; code?: string }) {
  return e.code === 'user_already_exists' || /already registered|already exists/i.test(e.message ?? '')
}

export default function LoginPage() {
  const gate = useGate()
  const [mode, setMode] = useState<Mode>(pendingInvite() ? 'signup' : 'login')
  const [email, setEmail] = useState(getSavedEmail)
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  // 로그인 유지(기본 켜짐) · 이메일 저장(기본 꺼짐, 저장해 둔 게 있으면 켜진 채로 시작). 둘 다 이 기기에만 저장
  const [remember, setRemember] = useState(isRememberEnabled)
  const [saveEmail, setSaveEmail] = useState(() => getSavedEmail() !== '')
  const [busy, setBusy] = useState(false)
  const [oauthBusy, setOauthBusy] = useState<'google' | 'kakao' | null>(null)
  const busyRef = useRef(false) // 이벤트 리스너 안에서 지금 busy 인지 보려고
  const reqSeq = useRef(0) // 이메일 로그인 요청 번호. 버튼을 풀어 준 뒤 늦게 온 옛 결과를 걸러낸다
  // 카카오·구글 창에서 뒤로 오거나(iOS 홈 화면 앱은 창을 닫고) 돌아오면 잠긴 소셜 버튼을 푼다
  const markOAuthStart = useOAuthRelease(() => setOauthBusy(null))
  const session = useSession()
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  // 만료됐거나 이미 쓴 메일 링크로 들어온 경우 (main.tsx 가 주소에서 옮겨 둔 것)
  const [linkError, setLinkError] = useState(takeAuthLinkError)
  // 인증 메일을 다시 받을 수 있게 버튼을 보여줄지 (가입 직후 · 인증 전 로그인 시도 · 만료 링크)
  const [canResend, setCanResend] = useState(false)
  const [resendBusy, setResendBusy] = useState(false)
  const [resendLockedUntil, setResendLockedUntil] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (resendLockedUntil <= now) return
    const t = window.setTimeout(() => setNow(Date.now()), 1000)
    return () => window.clearTimeout(t)
  }, [resendLockedUntil, now])
  const resendWait = Math.max(0, Math.ceil((resendLockedUntil - now) / 1000))
  // Supabase 에서 켜진 소셜 로그인만 버튼을 보여준다 (켜지지 않은 공급자는 숨김)
  const { data: providers = [] } = useQuery({
    queryKey: ['oauthProviders'],
    queryFn: fetchEnabledOAuthProviders,
    enabled: gate === 'signedOut', // 이미 로그인돼서 곧 다른 화면으로 갈 땐 안 물어본다
    staleTime: 10 * 60_000,
  })

  // 앱을 나갔다 돌아왔을 때 잠긴 이메일 로그인 버튼 풀기 (소셜 버튼은 useOAuthRelease 가 푼다)
  useEffect(() => {
    let hiddenAt = 0
    // 진행 중이던 이메일 로그인 결과는 무시하고(번호를 올려서) 버튼을 다시 누를 수 있게
    const releaseEmail = (message?: string) => {
      if (!busyRef.current) return
      reqSeq.current++
      busyRef.current = false
      setBusy(false)
      if (message) setError(message)
    }
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) releaseEmail() // 뒤로가기로 예전 화면이 그대로 복원된 경우만
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now()
        return
      }
      // 잠깐(알림창 내렸다 올리기 등)은 그대로 두고, 3초 넘게 나갔다 오면 연결이 끊겼을 수 있으니 풀어 준다
      if (hiddenAt && Date.now() - hiddenAt >= 3000) {
        releaseEmail('잠깐 나갔다 와서 연결이 끊겼을 수 있어. 다시 눌러줘')
      }
      hiddenAt = 0
    }
    window.addEventListener('pageshow', onPageShow)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pageshow', onPageShow)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  function dismissLinkError() {
    clearAuthLinkError()
    setLinkError(null)
  }

  function changeMode(m: Mode) {
    setMode(m)
    setError(null)
    setNotice(null)
    setCanResend(false)
  }

  /** 가입 인증 메일 다시 보내기 (1분에 한 번) */
  async function resendSignup() {
    setError(null)
    setNotice(null)
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('인증 메일을 받을 이메일 주소를 적어줘')
    if (resendWait > 0) return
    setResendBusy(true)
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: { emailRedirectTo: pendingInvite() ? inviteUrl(pendingInvite()) : appUrl() },
      })
      if (error) throw error
      setResendLockedUntil(Date.now() + RESEND_COOLDOWN_MS)
      setNow(Date.now())
      setNotice('아직 인증 전이라면 인증 메일을 다시 보냈어 📮 가장 최근에 온 메일의 링크를 눌러줘')
      dismissLinkError()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setResendBusy(false)
    }
  }

  if (gate === 'ready') return <Navigate to="/" replace />
  if (gate === 'noProfile' || gate === 'noCouple') return <Navigate to="/onboarding" replace />
  // 서버 설정이 없을 때(unconfigured)는 바깥 BareLayout 이 SetupNotice 로 먼저 처리한다
  if (gate === 'error') return <Navigate to="/" replace />
  // 로그인은 됐는데 내 정보를 아직 받는 중: 로그인 폼을 다시 보여주면 "로그인했는데 또 로그인 화면"에 갇힌다
  if (gate === 'loading' && session) return <LoadingNotice />

  async function signInSocial(provider: 'google' | 'kakao') {
    setError(null)
    setNotice(null)
    setRememberEnabled(remember) // 돌아와서 받는 세션을 어느 저장소에 둘지 미리 정해 둔다
    markOAuthStart()
    setOauthBusy(provider)
    try {
      const redirectTo = pendingInvite() ? inviteUrl(pendingInvite()) : appUrl()
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo },
      })
      if (error) throw error
    } catch (e) {
      const raw = (e as { message?: string })?.message ?? ''
      const label = provider === 'google' ? '구글' : '카카오'
      if (/not enabled|unsupported provider/i.test(raw)) {
        setError(`${label} 로그인이 아직 Supabase에 켜져 있지 않아. 이메일로 가입하거나 설정에서 켜줘`)
      } else {
        setError(errorMessage(e))
      }
      setOauthBusy(null)
    }
  }

  const hasGoogle = providers.includes('google')

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setNotice(null)
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('이메일 주소를 확인해줘')
    if (mode === 'reset') return sendReset()
    if (password.length < 6) return setError('비밀번호는 6자 이상이어야 해')
    if (mode === 'signup' && password !== password2) return setError('비밀번호 두 개가 서로 달라')
    const mySeq = ++reqSeq.current
    busyRef.current = true
    setBusy(true)
    // 앱을 나갔다 와서 버튼을 풀어 준 뒤라면 이 요청의 결과는 화면에 반영하지 않는다
    const stale = () => reqSeq.current !== mySeq
    setRememberEnabled(remember)
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (error) throw error
        if (!stale()) setSavedEmail(saveEmail ? email.trim() : null) // 버튼이 풀린 뒤 체크를 바꿨으면 옛 결과로 덮지 않는다
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          // 인증 메일 링크가 다른 브라우저에서 열려도 초대 코드가 따라가도록
          options: {
            emailRedirectTo: pendingInvite() ? inviteUrl(pendingInvite()) : appUrl(),
          },
        })
        // 이미 있는 이메일: 바로 가입 확정 설정이면 오류로, 인증 메일 설정이면 identities 가 빈 가짜 응답으로 온다
        const exists = error ? isAlreadyRegistered(error) : !!data.user && data.user.identities?.length === 0
        if (error && !exists) throw error
        if (exists) {
          if (!stale()) {
            setMode('login')
            setPassword2('')
            setError(
              hasGoogle
                ? '이미 가입된 이메일이야. 구글로 가입했다면 아래 [Google로 계속하기]로 들어와서 정보 → 로그인 연결에서 비밀번호를 설정해줘'
                : '이미 가입된 이메일이야. 로그인해줘',
            )
          }
          return
        }
        if (!data.session && !stale()) {
          // 홈 화면 앱(특히 아이폰)은 메일 링크가 Safari 같은 브라우저에서 열려서, 인증 뒤 앱으로 돌아오라고 알려 준다
          const installed =
            window.matchMedia?.('(display-mode: standalone)').matches ||
            (navigator as Navigator & { standalone?: boolean }).standalone === true
          setNotice(
            installed
              ? '메일함에 가입 인증 링크를 보냈어 📮 링크는 브라우저에서 열릴 거야. 인증이 끝나면 이 앱으로 돌아와서 로그인해줘'
              : '메일함에 가입 인증 링크를 보냈어. 링크를 누른 다음 여기서 로그인해줘 📮',
          )
          setMode('login')
          setCanResend(true)
        }
      }
    } catch (e) {
      if (!stale()) {
        const err = e as { message?: string; code?: string }
        if (mode === 'login' && isEmailNotConfirmed(err)) setCanResend(true)
        const wrong =
          mode === 'login' &&
          (err?.code === 'invalid_credentials' || /Invalid login credentials/i.test(err?.message ?? ''))
        // 구글로만 가입해서 비밀번호가 없는 사람이 이메일 로그인을 시도한 경우가 많다
        setError(
          wrong && hasGoogle
            ? `${errorMessage(e)}. 구글로 가입했다면 아래 [Google로 계속하기]를 눌러줘`
            : errorMessage(e),
        )
      }
    } finally {
      if (!stale()) {
        busyRef.current = false
        setBusy(false)
      }
    }
  }

  /** 비밀번호 재설정 메일 보내기. 가입 여부는 드러내지 않게 결과 문구를 하나로 쓴다 */
  async function sendReset() {
    if (resendWait > 0) return // 메일은 1분에 한 번 (Gmail 발송 한도·서버 제한)
    const mySeq = ++reqSeq.current
    busyRef.current = true
    setBusy(true)
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: appUrl() })
      if (error) throw error
      if (reqSeq.current !== mySeq) return
      setResendLockedUntil(Date.now() + RESEND_COOLDOWN_MS)
      setNow(Date.now())
      setNotice(
        '이 이메일로 가입돼 있으면 비밀번호 재설정 링크를 보냈어 📮 메일의 링크를 누르면 새 비밀번호를 정할 수 있어',
      )
      dismissLinkError()
    } catch (e) {
      if (reqSeq.current === mySeq) setError(errorMessage(e))
    } finally {
      if (reqSeq.current === mySeq) {
        busyRef.current = false
        setBusy(false)
      }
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

      {linkError && (
        <div role="alert" className="mt-8 rounded-3xl border-2 border-amber/60 bg-amber-tint px-4 py-3.5 text-center">
          <p className="text-sm font-bold text-amber-dark">
            {linkError === 'expired'
              ? '⏰ 메일 링크가 만료됐거나 이미 쓴 링크야'
              : '🙈 로그인이 취소됐거나 링크를 쓸 수 없어'}
          </p>
          <p className="mt-1 text-xs text-ink-sub">
            {linkError === 'expired'
              ? '인증을 이미 마쳤다면 그냥 로그인하면 돼. 아니면 아래에 이메일을 적고 메일을 다시 받아줘'
              : '한 번 더 시도해줘'}
          </p>
          {linkError === 'expired' && (
            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                onClick={resendSignup}
                disabled={resendBusy || resendWait > 0}
                className="squish flex-1 rounded-full bg-surface py-2 text-xs font-bold text-ink shadow-card disabled:opacity-50"
              >
                {resendWait > 0 ? `${resendWait}초 뒤 다시` : '📮 인증 메일 다시 받기'}
              </button>
              <button
                type="button"
                onClick={() => {
                  changeMode('reset')
                  dismissLinkError()
                }}
                className="squish flex-1 rounded-full bg-surface py-2 text-xs font-bold text-ink shadow-card"
              >
                🔑 비밀번호 재설정
              </button>
            </div>
          )}
          <button type="button" onClick={dismissLinkError} className="mt-2 text-[11px] text-ink-muted underline">
            닫기
          </button>
        </div>
      )}

      <div className="mt-8 grid grid-cols-2 rounded-full bg-primary-tint p-1">
        {(['login', 'signup'] as Mode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => changeMode(m)}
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
        {mode === 'reset' && (
          <p className="px-2 text-center text-[13px] text-ink-sub">
            🔑 가입한 이메일을 적어줘. 새 비밀번호를 정하는 링크를 보내줄게
          </p>
        )}
        {mode !== 'reset' && (
          <input
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="비밀번호 (6자 이상)"
            className={input}
          />
        )}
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
        {/* 로그인 유지는 이메일·소셜 로그인 모두에 적용, 이메일 저장은 로그인 모드에서만 */}
        {mode !== 'reset' && (
          <>
            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 pt-1 text-[13px] font-medium text-ink-sub">
              <label className="flex min-h-[36px] cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="size-4 accent-primary"
                />
                로그인 유지
              </label>
              {mode === 'login' && (
                <label className="flex min-h-[36px] cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={saveEmail}
                    onChange={(e) => {
                      setSaveEmail(e.target.checked)
                      if (!e.target.checked) setSavedEmail(null) // 끄는 순간 바로 지운다 (공용 기기 대비)
                    }}
                    className="size-4 accent-primary"
                  />
                  이메일 저장
                </label>
              )}
            </div>
            <p className="text-center text-[11px] text-ink-muted">
              {remember ? '공용 기기에서는 체크를 해제해줘' : '이 탭·앱을 닫으면 로그아웃돼 (새 탭에서는 다시 로그인)'}
            </p>
          </>
        )}
        {error && <p className="text-center text-[13px] font-medium text-primary-dark">{error}</p>}
        {notice && <p className="text-center text-[13px] font-medium text-sage">{notice}</p>}
        {canResend && mode === 'login' && (
          <button
            type="button"
            onClick={resendSignup}
            disabled={resendBusy || resendWait > 0}
            className="mx-auto block text-[13px] font-bold text-primary-dark underline disabled:no-underline disabled:opacity-50"
          >
            {resendBusy
              ? '보내는 중…'
              : resendWait > 0
                ? `메일 다시 받기 (${resendWait}초 뒤)`
                : '📮 인증 메일이 안 왔어? 다시 받기'}
          </button>
        )}
        <PrimaryButton
          type="submit"
          className="mt-2 w-full"
          disabled={busy || oauthBusy !== null || (mode === 'reset' && resendWait > 0)}
        >
          {busy
            ? '잠깐만… 💭'
            : mode === 'login'
              ? '로그인 💗'
              : mode === 'signup'
                ? '가입하기 💗'
                : resendWait > 0
                  ? `${resendWait}초 뒤에 다시 받을 수 있어`
                  : '재설정 링크 받기 📮'}
        </PrimaryButton>
        {mode === 'login' && (
          <button
            type="button"
            onClick={() => changeMode('reset')}
            className="mx-auto block pt-1 text-xs text-ink-muted underline"
          >
            비밀번호를 잊었어?
          </button>
        )}
        {mode === 'reset' && (
          <button
            type="button"
            onClick={() => changeMode('login')}
            className="mx-auto block pt-1 text-xs text-ink-muted underline"
          >
            로그인으로 돌아가기
          </button>
        )}
      </form>

      {/* 소셜 로그인 (Google · 카카오) — Supabase 에서 켜진 것만 보인다 */}
      {providers.length > 0 && (
        <div className="my-5 flex items-center gap-3 text-xs text-ink-muted">
          <span className="h-px flex-1 bg-line" /> 간편 로그인 · 가입 <span className="h-px flex-1 bg-line" />
        </div>
      )}

      {providers.length > 0 && (
        <div className="space-y-2">
          {providers.includes('kakao') && (
            <button
              type="button"
              disabled={busy || oauthBusy !== null}
              onClick={() => signInSocial('kakao')}
              className="squish flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#FEE500] px-4 text-[14px] font-bold text-[#191919] shadow-card disabled:opacity-50"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
                <path
                  fill="#191919"
                  d="M12 3C6.48 3 2 6.48 2 10.77c0 2.77 1.84 5.2 4.6 6.57-.2.75-.74 2.72-.85 3.14-.13.52.19.51.4.37.17-.11 2.66-1.8 3.74-2.53.68.1 1.39.15 2.11.15 5.52 0 10-3.48 10-7.7C22 6.48 17.52 3 12 3z"
                />
              </svg>
              {oauthBusy === 'kakao' ? '카카오로 이동 중…' : '카카오로 계속하기'}
            </button>
          )}

          {providers.includes('google') && (
            <button
              type="button"
              disabled={busy || oauthBusy !== null}
              onClick={() => signInSocial('google')}
              className="squish flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full border border-line bg-surface px-4 text-[14px] font-bold text-ink shadow-card disabled:opacity-50"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09a6.97 6.97 0 0 1 0-4.18V7.07H2.18A11 11 0 0 0 1 12c0 1.78.43 3.46 1.18 4.93l3.66-2.84z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              {oauthBusy === 'google' ? '구글로 이동 중…' : 'Google로 계속하기'}
            </button>
          )}
        </div>
      )}

      <p className="mt-auto pt-10 text-center text-xs leading-relaxed text-ink-muted">
        둘 다 각자 계정으로 가입한 다음,
        <br />한 명이 기록장을 만들고 초대 코드로 연결하면 돼
      </p>
    </div>
  )
}
