import { useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { Copy, RefreshCw, Share2 } from 'lucide-react'
import { useState } from 'react'
import { useCouple } from '../hooks/data'
import { useCurrentPartner } from '../hooks/currentPartner'
import { otherPartner } from '../lib/constants'
import { inviteUrl } from '../lib/invite'
import { qk } from '../lib/queryClient'
import { canNativeShare, copyText, nativeShare } from '../lib/share'
import { coupleRepository } from '../repositories/coupleRepository'

/** 짝꿍이 아직 안 들어왔을 때 홈 위에 뜨는 초대 카드 */
export function InviteBanner() {
  const couple = useCouple()
  const { me } = useCurrentPartner()
  const qc = useQueryClient()
  const [status, setStatus] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (!couple || couple.joined?.[otherPartner(me)]) return null

  const code = couple.inviteCode ?? ''
  const expiresAt = couple.inviteExpiresAt ? new Date(couple.inviteExpiresAt) : null
  const expired = !code || !expiresAt || expiresAt.getTime() < Date.now()
  const link = inviteUrl(code)
  const text = `💌 또갈래에서 우리 데이트 기록장 같이 쓰자!\n아래 링크로 가입하면 바로 연결돼\n${link}\n\n(초대 코드: ${code})`

  async function copy() {
    setStatus((await copyText(text)) ? '초대 메시지를 복사했어! 카톡에 붙여넣어줘' : '복사하지 못했어. 코드를 직접 알려줘')
  }

  async function share() {
    const r = await nativeShare('또갈래 초대', text)
    if (r === 'failed') copy()
  }

  async function regenerate() {
    if (!couple) return
    setBusy(true)
    setStatus(null)
    try {
      await coupleRepository.regenerateInvite()
      await qc.invalidateQueries({ queryKey: qk.couple(couple.id) })
      setStatus('새 초대 코드를 만들었어. 예전 코드는 이제 안 돼')
    } catch (e) {
      setStatus((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mx-4 mt-3 rounded-2xl border-2 border-dashed border-primary/60 bg-primary-tint p-4">
      <p className="text-sm font-bold text-primary-dark">💌 짝꿍을 초대해줘</p>
      <p className="mt-0.5 text-xs text-ink-sub">짝꿍이 가입하고 이 코드를 넣으면 기록장이 연결돼</p>
      {expired ? (
        <p className="mt-3 text-center text-sm font-medium text-ink-sub">초대 코드 기한(7일)이 지났어. 새로 받아줘</p>
      ) : (
        <>
          <p className="mt-3 text-center font-mono text-3xl font-bold tracking-[0.35em] text-ink">{code}</p>
          <p className="mt-1 text-center text-[11px] text-ink-muted">{format(expiresAt, 'M월 d일 HH:mm')}까지 쓸 수 있어</p>
        </>
      )}
      <div className="mt-3 flex gap-2">
        {expired ? (
          <button
            type="button"
            onClick={regenerate}
            disabled={busy}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary py-2.5 text-[13px] font-bold text-white disabled:opacity-50"
          >
            <RefreshCw size={15} /> {busy ? '만드는 중…' : '새 초대 코드 받기'}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={copy}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-surface py-2.5 text-[13px] font-bold text-ink"
            >
              <Copy size={15} /> 초대 링크 복사
            </button>
            {canNativeShare() && (
              <button
                type="button"
                onClick={share}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary py-2.5 text-[13px] font-bold text-white"
              >
                <Share2 size={15} /> 보내기
              </button>
            )}
          </>
        )}
      </div>
      {!expired && (
        <button
          type="button"
          onClick={regenerate}
          disabled={busy}
          className="mx-auto mt-2 block text-[11px] text-ink-muted underline disabled:opacity-50"
        >
          코드 새로 받기
        </button>
      )}
      {status && <p className="mt-2 text-center text-xs font-medium text-sage">{status}</p>}
    </section>
  )
}
