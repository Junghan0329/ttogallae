import { useEffect, useState, type ReactNode } from 'react'
import { signOut, useSession } from '../hooks/auth'
import { useBodyScrollLock } from '../hooks/scrollLock'
import { useOAuthRelease } from '../hooks/useOAuthRelease'
import {
  clearLinkAfterMerge,
  clearPendingMerge,
  finishAccountMerge,
  linkAfterMerge,
  readLinkAfterMerge,
  readPendingMerge,
  type PendingMerge,
} from '../lib/accountMerge'
import { appUrl } from '../lib/invite'
import { errorMessage } from '../lib/supabase'
import { Card, PrimaryButton } from './ui'

const LABEL: Record<string, string> = { google: '구글', kakao: '카카오', email: '이메일·비밀번호' }

type Step = 'idle' | 'working' | 'merged' | 'linking'

const ghostBtn =
  'squish min-h-[46px] flex-1 rounded-full border border-line bg-surface text-sm font-bold text-ink-sub disabled:opacity-50'

/**
 * 계정 합치기 ②·③ (lib/accountMerge.ts). 어느 화면이든 위에 뜬다.
 * ② 정보 탭에서 [합치기]를 누르고 그 소셜 계정으로 돌아오면: 사람이 직접 [합치기]를 눌러야 실행된다.
 * ③ 합친 뒤 남길 계정으로 다시 로그인하면: 소셜 계정 연결을 이어서 할지 묻는다.
 */
export function AccountMergeGate() {
  const session = useSession()
  const user = session?.user
  const [step, setStep] = useState<Step>('idle')
  const [error, setError] = useState<string | null>(null)
  const [, rerender] = useState(0)
  const [merging, setMerging] = useState<PendingMerge | null>(null) // 합치는 동안 세션이 비어도 창을 유지하려고 잡아 둔다
  const markOAuthStart = useOAuthRelease(() => setStep((s) => (s === 'linking' ? 'idle' : s)))

  const pending = user ? readPendingMerge() : null
  const linkAfter = user ? readLinkAfterMerge() : null
  const providers = (user?.app_metadata?.providers as string[] | undefined) ?? []
  // 표를 막 받고 소셜 화면으로 넘어가는 사이(토큰 갱신 등으로 다시 그려질 때)에 지우지 않도록 잠깐 기다린다
  const keeperBack = !!user && !!pending && user.id === pending.keeperId && !pending.justStarted
  const alreadyLinked = !!linkAfter && !!user?.identities?.some((i) => i.provider === linkAfter.provider)

  // 남길 계정 그대로 돌아왔으면(소셜 로그인 취소) 표는 필요 없다. 연결까지 끝났으면 안내도 끝
  useEffect(() => {
    if (keeperBack) clearPendingMerge()
  }, [keeperBack])
  useEffect(() => {
    if (alreadyLinked) clearLinkAfterMerge()
  }, [alreadyLinked])

  const confirmFor =
    user && pending && user.id !== pending.keeperId && providers.includes(pending.provider) && step === 'idle'
      ? pending
      : null
  const linkFor = user && linkAfter && user.id === linkAfter.keeperId && !alreadyLinked ? linkAfter : null
  const open = step === 'working' || step === 'merged' || !!confirmFor || !!linkFor

  useBodyScrollLock(open)
  useEffect(() => {
    // 뒤에 깔린 화면(온보딩 이름 칸 등)이 자동 포커스로 키보드를 띄우지 않게
    if (open && document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }, [open])

  if (!open) return null

  const cancelAndLogout = async () => {
    setStep('working')
    clearPendingMerge()
    await signOut()
    window.location.replace(`${appUrl()}login`)
  }

  const handleMerge = async (p: PendingMerge) => {
    setMerging(p)
    setError(null)
    setStep('working')
    try {
      await finishAccountMerge(p)
      setStep('merged')
    } catch (e) {
      setMerging(null)
      setError(errorMessage(e))
      setStep('idle')
    }
  }

  const handleLink = async (provider: 'google' | 'kakao') => {
    setError(null)
    markOAuthStart()
    setStep('linking')
    try {
      await linkAfterMerge(provider) // 성공하면 구글·카카오 화면으로 이동한다
    } catch (e) {
      setError(errorMessage(e))
      setStep('idle')
    }
  }

  let body: ReactNode
  if (merging && (step === 'working' || step === 'merged')) {
    const p = merging
    const label = LABEL[p.provider]
    body =
      step === 'working' ? (
        <p className="text-[13px] text-ink-sub">합치는 중…</p>
      ) : (
        <>
          <p className="text-[13px] leading-relaxed text-ink-sub">
            합쳤어! 이제 원래 계정
            {p.keeperEmail ? <b className="text-ink"> {p.keeperEmail}</b> : ''}으로 로그인해줘. 로그인하면 {label}{' '}
            연결을 이어서 할게.
          </p>
          <PrimaryButton
            type="button"
            className="w-full"
            onClick={() => {
              setMerging(null)
              window.location.replace(`${appUrl()}login`)
            }}
          >
            로그인하러 가기
          </PrimaryButton>
        </>
      )
  } else if (confirmFor) {
    const p = confirmFor
    const label = LABEL[p.provider]
    // 이 계정에 다른 로그인 수단도 있으면 같이 없어진다는 걸 알려 준다
    // 비밀번호를 나중에 붙인 계정은 identities 에 안 보이고 providers 에만 있을 수 있어서 둘 다 본다
    const others = [...new Set([...(user?.identities ?? []).map((i) => i.provider), ...providers])].filter(
      (x) => x !== p.provider,
    )
    body = p.expired ? (
      <>
        <p className="text-[13px] leading-relaxed text-ink-sub">
          합치기 시간(15분)이 지났어. 로그아웃한 다음 원래 계정으로 로그인해서 정보 → 로그인 연결에서 처음부터 다시
          해줘.
        </p>
        <PrimaryButton type="button" className="w-full" onClick={() => void cancelAndLogout()}>
          로그아웃
        </PrimaryButton>
      </>
    ) : (
      <>
        <p className="text-[13px] leading-relaxed text-ink-sub">
          지금 로그인한 {label} 계정{user?.email ? ` (${user.email})` : ''}의 또갈래 계정을
          <b className="text-ink"> {p.keeperEmail ?? '원래'}</b> 계정으로 합칠게.
        </p>
        <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-ink-sub">
          <li>이 계정에 있던 기록장·기록·후기는 원래 계정으로 옮겨져.</li>
          <li>그다음 이 계정은 지워지고, 원래 계정으로 다시 로그인하면 {label}을 연결할 수 있어.</li>
          <li>두 계정 모두 기록이 있는 기록장을 갖고 있으면 합칠 수 없어. (혼자 만든 빈 기록장은 정리돼)</li>
          {others.length > 0 && (
            <li className="font-bold text-primary-dark">
              이 계정의 {others.map((o) => LABEL[o] ?? o).join('·')} 로그인도 같이 없어져.
            </li>
          )}
        </ul>
        {error && <p className="text-xs font-bold text-primary-dark">{error}</p>}
        <div className="flex gap-2 pt-1">
          <button type="button" onClick={() => void cancelAndLogout()} className={ghostBtn}>
            취소하고 로그아웃
          </button>
          <PrimaryButton type="button" onClick={() => void handleMerge(p)} className="flex-1">
            합치기
          </PrimaryButton>
        </div>
      </>
    )
  } else if (linkFor) {
    const label = LABEL[linkFor.provider]
    body = (
      <>
        <p className="text-[13px] leading-relaxed text-ink-sub">
          계정 합치기가 끝났어. 이 계정에 {label}을 연결하면 다음부터 {label}로 로그인해도 이 계정으로 들어와.
        </p>
        {error && <p className="text-xs font-bold text-primary-dark">{error}</p>}
        <div className="flex gap-2 pt-1">
          <button
            type="button"
            disabled={step === 'linking'}
            onClick={() => {
              clearLinkAfterMerge()
              rerender((n) => n + 1)
            }}
            className={ghostBtn}
          >
            나중에
          </button>
          <PrimaryButton
            type="button"
            disabled={step === 'linking'}
            onClick={() => void handleLink(linkFor.provider)}
            className="flex-1"
          >
            {step === 'linking' ? '이동 중…' : `${label} 연결하기`}
          </PrimaryButton>
        </div>
      </>
    )
  } else {
    body = <p className="text-[13px] text-ink-sub">처리 중…</p>
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="계정 합치기"
      className="fixed inset-0 z-[60] grid place-items-center bg-ink/40 px-5 backdrop-blur-[2px]"
    >
      <Card className="w-full max-w-sm space-y-3 p-5">
        <h2 className="font-serif text-[20px] text-ink">계정 합치기</h2>
        {body}
      </Card>
    </div>
  )
}
