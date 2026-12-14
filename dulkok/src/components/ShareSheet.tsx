import { Camera, Copy, Download, Share2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { usePreferredMapApp } from '../hooks/mapApp'
import { useBodyScrollLock } from '../hooks/scrollLock'
import { useVisitMasker } from '../hooks/secretReview'
import { CATEGORY_MAP, REVISIT_MAP } from '../lib/constants'
import { visitDayLabel } from '../lib/dday'
import { formatDate, formatRating } from '../lib/format'
import { downloadPolaroid, renderPolaroid, sharePolaroid } from '../lib/polaroid'
import { buildShareText, canNativeShare, copyText, nativeShare } from '../lib/share'
import { fetchPhotoBlob } from '../repositories/backupRepository'
import type { CoupleProfile, PlaceVisit } from '../types'

interface Polaroid {
  file: File
  url: string
}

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
  useBodyScrollLock()
  const hasReview = Object.values(visit.reviews).some(Boolean)
  const [withReviews, setWithReviews] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const mapApp = usePreferredMapApp()
  const text = useMemo(
    () => buildShareText(visit, couple, { withReviews, mapApp }),
    [visit, couple, withReviews, mapApp],
  )
  const native = canNativeShare()

  // 폴라로이드 이미지: [만들기] → 미리보기 → [공유/저장]. 아이폰은 오래 걸린 작업 뒤엔 공유 창을 못 띄워서 두 번 누르게 한다
  const [polaroid, setPolaroid] = useState<Polaroid | null>(null)
  const [making, setMaking] = useState(false)
  const polaroidRef = useRef<Polaroid | null>(null)
  const makeSeq = useRef(0)
  function replacePolaroid(next: Polaroid | null) {
    if (polaroidRef.current) URL.revokeObjectURL(polaroidRef.current.url)
    polaroidRef.current = next
    setPolaroid(next)
  }
  useEffect(
    () => () => {
      makeSeq.current++
      if (polaroidRef.current) URL.revokeObjectURL(polaroidRef.current.url)
    },
    [],
  )

  function changeWithReviews(on: boolean) {
    setWithReviews(on)
    // 이미 만든 이미지는 체크 상태가 달라졌으니 버리고, 만드는 중이던 것도 무시
    makeSeq.current++
    setMaking(false)
    replacePolaroid(null)
  }

  async function makePolaroid() {
    const seq = ++makeSeq.current
    setMaking(true)
    setStatus(null)
    try {
      const photoId = visit.photoIds[0]
      const photo = photoId ? await fetchPhotoBlob(photoId) : null
      const reviewLines: string[] = []
      if (withReviews) {
        for (const pid of ['partner_a', 'partner_b'] as const) {
          const r = visit.reviews[pid]
          if (!r) continue
          const p = couple.partners[pid]
          reviewLines.push(
            `${p.avatarEmoji} ${p.name} ★${formatRating(r.rating)} ${REVISIT_MAP[r.revisitIntent].emoji}${r.comment ? ` "${r.comment}"` : ''}`,
          )
        }
      }
      const { partner_a: a, partner_b: b } = couple.partners
      const blob = await renderPolaroid({
        photo,
        placeName: visit.placeName,
        region: visit.region,
        dateText: formatDate(visit.visitDate),
        dayText: visitDayLabel(couple.anniversaryDate, visit.visitDate),
        fallbackEmoji: CATEGORY_MAP[visit.category]?.emoji ?? '📍',
        reviewLines,
        footer: `${a.avatarEmoji} ${a.name} 💕 ${b.name} ${b.avatarEmoji} · 또갈래`,
      })
      if (seq !== makeSeq.current) return
      const file = new File([blob], `또갈래-${visit.visitDate}.png`, { type: 'image/png' })
      replacePolaroid({ file, url: URL.createObjectURL(blob) })
      if (photoId && !photo) setStatus('사진을 불러오지 못해서 그림으로 대신 넣었어')
    } catch (e) {
      if (seq === makeSeq.current) setStatus(e instanceof Error ? e.message : '이미지를 만들지 못했어')
    } finally {
      if (seq === makeSeq.current) setMaking(false)
    }
  }

  async function sendPolaroid() {
    if (!polaroid) return
    const r = await sharePolaroid(polaroid.file)
    if (r === 'shared') onClose()
    else if (r === 'unsupported' || r === 'failed') {
      downloadPolaroid(polaroid.file)
      setStatus('이미지를 저장했어! 📸')
    }
  }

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
        className="animate-pop-in max-h-[92dvh] w-full max-w-[430px] overflow-y-auto overscroll-contain rounded-t-3xl bg-paper px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+16px)]"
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
              onChange={(e) => changeWithReviews(e.target.checked)}
              className="size-5 accent-primary"
            />
          </label>
        )}

        <pre className="max-h-64 overflow-y-auto overscroll-contain rounded-2xl border border-line bg-surface p-4 font-sans text-[13px] leading-relaxed whitespace-pre-wrap break-all text-ink select-all">
          {text}
        </pre>

        {polaroid ? (
          <div className="mt-3 rounded-2xl border border-line bg-surface p-3">
            <img
              src={polaroid.url}
              alt={`${visit.placeName} 폴라로이드`}
              className="mx-auto max-h-72 rounded-xl shadow-pop"
            />
            <p className="mt-2 text-center text-[12px] text-ink-muted">이미지를 길게 눌러 사진에 저장할 수도 있어</p>
            <button
              type="button"
              onClick={sendPolaroid}
              className="squish mt-2 flex w-full items-center justify-center gap-1.5 rounded-full bg-primary py-3 text-[15px] font-bold text-white shadow-pop"
            >
              {native ? <Share2 size={17} /> : <Download size={17} />} {native ? '이미지 공유·저장' : '이미지 저장'}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={makePolaroid}
            disabled={making}
            className="squish mt-3 flex w-full items-center justify-center gap-1.5 rounded-full border border-primary/40 bg-primary-tint py-3 text-[15px] font-bold text-primary-dark disabled:opacity-60"
          >
            <Camera size={17} /> {making ? '폴라로이드 만드는 중…' : '폴라로이드 이미지 만들기'}
          </button>
        )}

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
