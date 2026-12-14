import { Copy, Share2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { usePreferredMapApp } from '../hooks/mapApp'
import { useVisitMasker } from '../hooks/secretReview'
import { buildShareText, canNativeShare, copyText, nativeShare } from '../lib/share'
import type { CoupleProfile, PlaceVisit } from '../types'

/** 장소 정보 공유 시트: 미리보기 확인 후 공유 시트(카톡 등) 또는 복사 */
export function ShareSheet({
  visit: rawVisit,
  couple,
  onClose,
}: {
  visit: PlaceVisit
  couple: CoupleProfile
  onClose: () => void
}) {
  // 시크릿 후기로 가린 짝꿍 후기는 공유 글에도 넣지 않는다
  const visit = useVisitMasker()(rawVisit)
  const hasReview = Object.values(visit.reviews).some(Boolean)
  const [withReviews, setWithReviews] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const mapApp = usePreferredMapApp()
  const text = useMemo(
    () => buildShareText(visit, couple, { withReviews, mapApp }),
    [visit, couple, withReviews, mapApp],
  )
  const native = canNativeShare()

  async function share() {
    const r = await nativeShare(visit.placeName, text)
    if (r === 'shared') onClose()
    else if (r === 'failed') copy()
  }

  async function copy() {
    const ok = await copyText(text)
    setStatus(ok ? '복사했어! 카톡에 붙여넣기 하면 돼 📋' : '복사하지 못했어. 아래 글을 길게 눌러 복사해줘')
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40" onClick={onClose}>
      <div
        role="dialog"
        aria-label="장소 공유"
        onClick={(e) => e.stopPropagation()}
        className="animate-pop-in w-full max-w-[430px] rounded-t-3xl bg-paper px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+16px)]"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" />
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-serif text-[20px] text-ink">💌 장소 정보 공유</h2>
          <button
            type="button"
            aria-label="닫기"
            onClick={onClose}
            className="grid size-9 place-items-center rounded-full text-ink-sub hover:bg-line/50"
          >
            <X size={20} />
          </button>
        </div>

        {hasReview && (
          <label className="mb-3 flex cursor-pointer items-center justify-between rounded-2xl border border-line bg-surface px-4 py-3">
            <span className="text-sm font-medium">우리 평점·한 줄 평도 같이 보내기</span>
            <input
              type="checkbox"
              checked={withReviews}
              onChange={(e) => setWithReviews(e.target.checked)}
              className="size-5 accent-primary"
            />
          </label>
        )}

        <pre className="max-h-64 overflow-y-auto rounded-2xl border border-line bg-surface p-4 font-sans text-[13px] leading-relaxed whitespace-pre-wrap break-all text-ink select-all">
          {text}
        </pre>

        {status && <p className="mt-2 text-center text-[13px] font-medium text-sage">{status}</p>}

        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={copy}
            className="squish flex flex-1 items-center justify-center gap-1.5 rounded-full border border-line bg-surface py-3.5 text-[15px] font-bold text-ink"
          >
            <Copy size={17} /> 복사하기
          </button>
          {native && (
            <button
              type="button"
              onClick={share}
              className="squish flex flex-1 items-center justify-center gap-1.5 rounded-full bg-primary py-3.5 text-[15px] font-bold text-white shadow-pop"
            >
              <Share2 size={17} /> 공유하기
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
