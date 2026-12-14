import { useQueryClient } from '@tanstack/react-query'
import { format, subDays } from 'date-fns'
import { useState } from 'react'
import { Navigate } from 'react-router'
import { ErrorNotice, LoadingNotice } from '../components/AppLayout'
import { PrimaryButton } from '../components/ui'
import { signOut } from '../hooks/auth'
import { useGate, useMe } from '../hooks/data'
import { AVATAR_EMOJIS } from '../lib/constants'
import { dayCount } from '../lib/dday'
import { todayYmd } from '../lib/format'
import { clearInvite, pendingInvite } from '../lib/invite'
import { qk } from '../lib/queryClient'
import { coupleRepository, profileRepository } from '../repositories/coupleRepository'

/** 가입 후: ① 내 프로필 → ② 새 기록장 만들기 또는 초대 코드로 들어가기 */
export default function OnboardingPage() {
  const gate = useGate()
  if (gate === 'loading') return <LoadingNotice />
  if (gate === 'error') return <ErrorNotice />
  if (gate === 'signedOut') return <Navigate to="/login" replace />
  if (gate === 'ready' || gate === 'unconfigured') return <Navigate to="/" replace />
  return (
    <div className="flex flex-1 flex-col px-5 pt-12 pb-8">
      <p className="flex items-center justify-center gap-1 font-serif text-4xl text-primary">또갈래<span className="text-2xl animate-heartbeat">💗</span></p>
      <Steps step={gate === 'noProfile' ? 1 : 2} />
      {gate === 'noProfile' ? <ProfileStep /> : <CoupleStep />}
      <button type="button" onClick={() => signOut()} className="mt-auto pt-8 text-center text-xs text-ink-muted underline">
        다른 계정으로 로그인하기
      </button>
    </div>
  )
}

function Steps({ step }: { step: 1 | 2 }) {
  return (
    <div className="mt-6 flex items-center justify-center gap-2 text-xs font-bold">
      {['내 프로필', '커플 연결'].map((label, i) => (
        <span key={label} className="flex items-center gap-2">
          {i > 0 && <span className="h-px w-6 bg-line" />}
          <span className={i + 1 === step ? 'text-primary' : 'text-ink-muted'}>
            {i + 1}. {label}
          </span>
        </span>
      ))}
    </div>
  )
}

function ProfileStep() {
  const me = useMe()
  const qc = useQueryClient()
  const [name, setName] = useState(() => me?.suggestedName ?? '')
  const [emoji, setEmoji] = useState('🐻')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (!me || !name.trim()) return
    setBusy(true)
    setError(null)
    try {
      await profileRepository.saveMine(me.userId, { name, avatarEmoji: emoji })
      await qc.invalidateQueries({ queryKey: qk.me(me.userId) })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <>
      <h2 className="mt-8 font-serif text-[23px] leading-snug text-ink">반가워! 뭐라고 부르면 될까? 👋</h2>
      <p className="mt-1 text-sm text-ink-sub">짝꿍 화면에 이 애칭이랑 이모지로 보여</p>
      <div className="mt-6 rounded-3xl border border-line bg-surface p-4 shadow-card">
        <div className="flex items-center gap-3">
          <span className="grid size-14 shrink-0 place-items-center rounded-full bg-primary-tint text-3xl ring-2 ring-primary">
            {emoji}
          </span>
          <input
            value={name}
            maxLength={10}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            placeholder="내 애칭"
            className="min-w-0 flex-1 border-b-2 border-line bg-transparent py-1.5 text-lg font-bold outline-none focus:border-ink-muted"
          />
        </div>
        <div className="mt-4 grid grid-cols-6 gap-1">
          {AVATAR_EMOJIS.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => setEmoji(e)}
              className={`squish grid aspect-square place-items-center rounded-full text-2xl transition-colors ${
                emoji === e ? 'bg-primary-tint ring-2 ring-primary' : 'hover:bg-line/50'
              }`}
            >
              {e}
            </button>
          ))}
        </div>
      </div>
      {error && <p className="mt-3 text-center text-[13px] font-medium text-primary-dark">{error}</p>}
      <PrimaryButton className="mt-6 w-full" disabled={!name.trim() || busy} onClick={save}>
        {busy ? '저장 중…' : '다음'}
      </PrimaryButton>
    </>
  )
}

function CoupleStep() {
  const me = useMe()
  const qc = useQueryClient()
  const [code, setCode] = useState(pendingInvite())
  const [anniversary, setAnniversary] = useState(() => format(subDays(new Date(), 99), 'yyyy-MM-dd'))
  const [busy, setBusy] = useState<null | 'create' | 'join'>(null)
  const [error, setError] = useState<string | null>(null)
  const days = anniversary ? dayCount(anniversary) : 0

  async function run(kind: 'create' | 'join') {
    if (!me) return
    setBusy(kind)
    setError(null)
    try {
      if (kind === 'create') await coupleRepository.create(anniversary)
      else await coupleRepository.join(code)
      clearInvite()
      await qc.invalidateQueries({ queryKey: qk.me(me.userId) })
    } catch (e) {
      setError((e as Error).message)
      setBusy(null)
    }
  }

  return (
    <>
      <h2 className="mt-8 font-serif text-[23px] leading-snug text-ink">
        {me?.profile?.avatarEmoji} {me?.profile?.name}, 이제 짝꿍이랑 연결하자 💞
      </h2>

      <section className="mt-6 rounded-3xl border-2 border-primary bg-surface p-4 shadow-card">
        <p className="font-bold">💌 초대 코드를 받았어</p>
        <p className="mt-0.5 text-xs text-ink-sub">짝꿍이 보내준 6자리 코드를 넣어줘</p>
        <div className="mt-3 flex gap-2">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
            placeholder="ABC123"
            autoCapitalize="characters"
            className="min-w-0 flex-1 rounded-full border border-line bg-paper px-3.5 py-3 text-center font-mono text-xl font-bold tracking-[0.3em] outline-none focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
          />
          <PrimaryButton disabled={code.length !== 6 || !!busy} onClick={() => run('join')} className="px-4">
            {busy === 'join' ? '…' : '연결'}
          </PrimaryButton>
        </div>
      </section>

      <div className="my-5 flex items-center gap-3 text-xs text-ink-muted">
        <span className="h-px flex-1 bg-line" /> 아니면 <span className="h-px flex-1 bg-line" />
      </div>

      <section className="rounded-3xl border border-line bg-surface p-4 shadow-card">
        <p className="font-bold">📒 내가 먼저 기록장 만들기</p>
        <p className="mt-0.5 text-xs text-ink-sub">만들면 초대 코드가 나와. 그걸 짝꿍한테 보내면 돼</p>
        <label className="mt-3 block">
          <span className="text-sm font-bold text-ink-sub">💕 사귄 날</span>
          <input
            type="date"
            value={anniversary}
            max={todayYmd()}
            onChange={(e) => setAnniversary(e.target.value)}
            className="mt-1 block w-full bg-transparent text-lg font-bold outline-none"
          />
        </label>
        {days >= 1 && (
          <p className="mt-1 font-serif text-sm text-primary">
            오늘은 만난 지 <b className="tabular">{days}</b>일째
          </p>
        )}
        <button
          type="button"
          disabled={!anniversary || days < 1 || !!busy}
          onClick={() => run('create')}
          className="squish mt-3 w-full rounded-full bg-sage py-3 text-[15px] font-bold text-white shadow-card disabled:opacity-40"
        >
          {busy === 'create' ? '만드는 중…' : '기록장 만들기'}
        </button>
      </section>

      {error && <p className="mt-3 text-center text-[13px] font-medium text-primary-dark">{error}</p>}
    </>
  )
}
