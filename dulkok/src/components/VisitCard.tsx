import { Images } from 'lucide-react'
import { Link } from 'react-router'
import { useVisitChain } from '../hooks/revisits'
import { useVisitMasker } from '../hooks/secretReview'
import { anniversaryLabel, visitDayLabel } from '../lib/dday'
import { CATEGORY_MAP, PARTNER_IDS } from '../lib/constants'
import { formatDate, formatRating } from '../lib/format'
import { findReservationLink } from '../lib/links'
import type { CoupleProfile, PlaceVisit } from '../types'
import { PhotoImg } from './PhotoImg'
import { StarDisplay } from './StarRating'
import { MatchBadge, PartnerAvatar } from './ui'

/** 홈·모아보기·캘린더에서 쓰는 폴라로이드형 기록 카드. compact면 사진을 작게 옆에 둔다. */
export function VisitCard({
  visit: rawVisit,
  couple,
  compact,
}: {
  visit: PlaceVisit
  couple: CoupleProfile
  compact?: boolean
}) {
  // 시크릿 후기: 내가 아직 안 썼으면 짝꿍 별점·한 줄은 가린다
  const visit = useVisitMasker()(rawVisit)
  const sealed = visit.sealedPartner
  // 같은 곳을 여러 번 갔으면 몇 번째 방문인지
  const chain = useVisitChain(rawVisit.id)
  const nth = chain && chain.total > 1 ? `🔁 ${chain.index}번째 방문` : null
  const cat = CATEGORY_MAP[visit.category]
  const anniv = anniversaryLabel(couple.anniversaryDate, visit.visitDate)

  if (compact) {
    return (
      <Link
        to={`/places/${visit.id}`}
        className="squish flex gap-3 rounded-3xl border border-line bg-surface p-2.5 shadow-card"
      >
        <PhotoImg photoId={visit.photoIds[0]} className="size-20 shrink-0 rounded-2xl" />
        <div className="min-w-0 flex-1 py-0.5">
          <div className="flex items-center gap-1.5">
            <p className="truncate text-[15px] font-bold">{visit.placeName}</p>
          </div>
          <p className="mt-0.5 truncate text-xs text-ink-sub">
            {cat.emoji} {cat.label} · {visit.region} · {formatDate(visit.visitDate)}
            {nth && <span className="ml-1 font-bold text-primary-dark">{nth}</span>}
          </p>
          <div className="mt-2 flex items-center gap-2">
            {PARTNER_IDS.map((pid) => {
              const r = visit.reviews[pid]
              return (
                <span key={pid} className="flex items-center gap-1 text-xs">
                  <span>{couple.partners[pid].avatarEmoji}</span>
                  {r ? (
                    <b className="tabular">{formatRating(r.rating)}</b>
                  ) : pid === sealed ? (
                    <span title="내 후기를 남기면 열려">🙈</span>
                  ) : (
                    <span className="text-ink-muted">-</span>
                  )}
                </span>
              )
            })}
            <MatchBadge visit={visit} />
          </div>
        </div>
      </Link>
    )
  }

  return (
    <Link
      to={`/places/${visit.id}`}
      className="squish relative mt-3 block rounded-3xl border border-line bg-surface p-2.5 pb-0 shadow-card"
    >
      {/* 폴라로이드 위 마스킹테이프 */}
      <span
        aria-hidden
        className="absolute -top-2.5 left-1/2 z-10 h-5 w-20 -translate-x-1/2 -rotate-2 rounded-sm bg-primary-soft/60 shadow-sm"
      />
      <div className="relative overflow-hidden rounded-2xl">
        <PhotoImg photoId={visit.photoIds[0]} className="aspect-[4/3] w-full" alt={visit.placeName} />
        <span className="absolute top-3 left-3 -rotate-3 rounded-full bg-surface px-2.5 py-1 text-xs font-bold shadow-sm">
          {cat.emoji} {cat.label}
        </span>
        {visit.photoIds.length > 1 && (
          <span className="absolute top-3 right-3 flex items-center gap-1 rounded-full bg-ink/55 px-2 py-1 text-xs font-bold text-white backdrop-blur">
            <Images size={12} /> {visit.photoIds.length}
          </span>
        )}
        {anniv && (
          <span className="absolute bottom-3 left-3 rotate-2 rounded-full bg-amber px-2.5 py-1 text-xs font-bold text-ink shadow-sm">
            🎂 {anniv} 기념일 데이트
          </span>
        )}
      </div>
      <div className="px-1.5 pt-3 pb-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate font-serif text-[19px] leading-tight text-ink">{visit.placeName}</p>
            <p className="text-[13px] text-ink-sub">
              📍 {visit.region}
              {nth && (
                <span className="ml-1.5 rounded-full bg-primary-tint px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-primary-dark">
                  {nth}
                </span>
              )}
            </p>
          </div>
          <MatchBadge visit={visit} />
        </div>
        <p className="mt-1.5 text-xs font-medium text-ink-sub tabular">
          {formatDate(visit.visitDate)} · {visitDayLabel(couple.anniversaryDate, visit.visitDate)}
          {findReservationLink(visit.links) && (
            <span className="ml-1.5 inline-block rounded-full bg-primary-tint px-1.5 py-0.5 text-[11px] font-bold whitespace-nowrap text-primary-dark">
              📅 예약
            </span>
          )}
          {visit.tags.slice(0, 2).map((t) => (
            <span key={t} className="ml-1.5 inline-block whitespace-nowrap text-ink-muted">
              #{t}
            </span>
          ))}
        </p>
        <div className="mt-3 space-y-2">
          {PARTNER_IDS.map((pid) => {
            const partner = couple.partners[pid]
            const r = visit.reviews[pid]
            return r ? (
              <div key={pid} className="flex items-center gap-2">
                <PartnerAvatar partner={partner} size={24} />
                <StarDisplay value={r.rating} size={13} />
                <p className="min-w-0 flex-1 truncate text-sm text-ink">{r.comment || '별점만 콕 남겼어'}</p>
              </div>
            ) : (
              <div
                key={pid}
                className="flex items-center gap-2 rounded-full border border-dashed border-primary-soft bg-primary-tint/40 px-2.5 py-1.5 text-[13px] text-ink-sub"
              >
                <span className="animate-wiggle">{partner.avatarEmoji}</span>
                {pid === sealed
                  ? `🔒 ${partner.name}의 후기 봉인 중 · 내 후기 남기면 공개!`
                  : `${partner.name}의 후기를 기다리는 중… 💌`}
              </div>
            )
          })}
        </div>
      </div>
    </Link>
  )
}
