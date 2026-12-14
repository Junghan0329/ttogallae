import { useEffect, useState } from 'react'
import { useSession } from '../hooks/auth'
import {
  clearPendingMerge,
  finishAccountMerge,
  linkAfterMerge,
  readPendingMerge,
  returnToKeeper,
  type PendingMerge,
} from '../lib/accountMerge'
import { appUrl } from '../lib/invite'
import { errorMessage } from '../lib/supabase'
import { Card, PrimaryButton } from './ui'

const LABEL = { google: '구글', kakao: '카카오' } as const

type Step = 'confirm' | 'working' | 'linking' | 'relogin' | 'error'

/**
 * 계정 합치기 ②: 정보 탭에서 "합치기"를 누르고 그 소셜 계정으로 로그인해 돌아오면 어느 화면이든 위에 뜬다.
 * 사람이 직접 [합치기]를 눌러야 실행된다 (돌아오자마자 자동으로 지우지 않는다).
 */
export function AccountMergeGate() {
  const session = useSession()
  const [pending, setPending] = useState<PendingMerge | null>(null)
  const [step, setStep] = useState<Step>('confirm')
  const [message, setMessage] = useState('')
  const [merged, setMerged] = useState(false) // 합치기·원래 계정 복귀까지 끝났는지 (그 뒤 오류는 연결만 다시 하면 된다)

  // 로그인 상태가 바뀔 때마다 확인한다. 진행 중(합치는 중·돌아가는 중)에는 세션이 잠깐 비어도 창을 유지한다
  useEffect(() => {
    if (session === undefined || pending) return
    const p = readPendingMerge()
    if (!p || !session) return
    if (session.user.id === p.keeperId) {
      // 소셜 로그인을 취소했거나 같은 계정으로 돌아왔다 → 할 일 없음
      clearPendingMerge()
      return
    }
    setPending(p)
    setStep('confirm')
  }, [session, pending])

  if (!pending) return null
  const label = LABEL[pending.provider]
  const otherEmail = session?.user.email

  const goKeeper = async (then: () => Promise<void>) => {
    const ok = await returnToKeeper(pending)
    clearPendingMerge()
    if (!ok) {
      setStep('relogin')
      return
    }
    await then()
  }

  const handleMerge = async () => {
    setStep('working')
    try {
      await finishAccountMerge(pending)
    } catch (e) {
      setMessage(errorMessage(e))
      setStep('error')
      return
    }
    setStep('linking')
    await goKeeper(async () => {
      setMerged(true)
      try {
        await linkAfterMerge(pending.provider) // 성공하면 구글 화면으로 이동한다
      } catch (e) {
        setMessage(`합치기는 끝났어. ${label} 연결은 정보 탭에서 다시 눌러줘 (${errorMessage(e)})`)
        setStep('error')
      }
    })
  }

  const handleCancel = async () => {
    setStep('working')
    await goKeeper(async () => {
      window.location.replace(`${appUrl()}profile`)
    })
  }

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-ink/40 px-5 backdrop-blur-[2px]">
      <Card className="w-full max-w-sm space-y-3 p-5">
        <h2 className="font-serif text-[20px] text-ink">계정 합치기</h2>

        {(step === 'confirm' || step === 'working') && (
          <>
            <p className="text-[13px] leading-relaxed text-ink-sub">
              지금 로그인한 {label} 계정{otherEmail ? ` (${otherEmail})` : ''}의 또갈래 계정을
              <b className="text-ink"> {pending.keeperEmail ?? '원래 계정'}</b> 계정으로 합칠게.
            </p>
            <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-ink-sub">
              <li>이 {label} 계정에 있던 기록장·기록·후기는 원래 계정으로 옮겨져.</li>
              <li>
                옮긴 다음 이 {label} 쪽 또갈래 계정은 지워지고, {label}은 원래 계정에 연결돼.
              </li>
              <li>두 계정 모두 기록장이 있으면 합칠 수 없어. (혼자 만들고 비어 있는 기록장은 정리돼)</li>
            </ul>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={step === 'working'}
                onClick={() => void handleCancel()}
                className="squish min-h-[46px] flex-1 rounded-full border border-line bg-surface text-sm font-bold text-ink-sub disabled:opacity-50"
              >
                취소
              </button>
              <PrimaryButton
                type="button"
                disabled={step === 'working'}
                onClick={() => void handleMerge()}
                className="flex-1"
              >
                {step === 'working' ? '처리 중…' : '합치기'}
              </PrimaryButton>
            </div>
          </>
        )}

        {step === 'linking' && (
          <p className="text-[13px] text-ink-sub">합쳤어! 이제 원래 계정에 {label}을 연결하러 갈게…</p>
        )}

        {step === 'relogin' && (
          <>
            <p className="text-[13px] leading-relaxed text-ink-sub">
              원래 계정으로 자동으로 돌아가지 못했어. 원래 계정(이메일)으로 다시 로그인한 다음, 정보 → 로그인 연결에서
              {` ${label}`}을 눌러줘.
            </p>
            <PrimaryButton type="button" className="w-full" onClick={() => window.location.replace(`${appUrl()}login`)}>
              로그인하러 가기
            </PrimaryButton>
          </>
        )}

        {step === 'error' && (
          <>
            <p className="text-[13px] font-bold leading-relaxed text-primary-dark">{message}</p>
            <PrimaryButton
              type="button"
              className="w-full"
              onClick={() => (merged ? window.location.replace(`${appUrl()}profile`) : void handleCancel())}
            >
              {merged ? '정보 탭으로 가기' : '원래 계정으로 돌아가기'}
            </PrimaryButton>
          </>
        )}
      </Card>
    </div>
  )
}
