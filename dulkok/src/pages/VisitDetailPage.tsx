import { PencilLine, Share2, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { PhotoImg } from '../components/PhotoImg'
import { MiniMap } from '../components/MiniMap'
import { PlaceInfoCard } from '../components/PlaceInfoCard'
import { ShareSheet } from '../components/ShareSheet'
import {
  draftError,
  draftFromReview,
  draftToReview,
  ReviewEditor,
  type ReviewDraft,
} from '../components/ReviewEditor'
import { StarDisplay } from '../components/StarRating'
import {
  Card,
  EmptyState,
  HeartBurst,
  MatchBadge,
  PartnerAvatar,
  PrimaryButton,
  RevisitBadge,
  TopBar,
} from '../components/ui'
import { useCouple, useVisit } from '../hooks/data'
import { useCurrentPartner } from '../hooks/currentPartner'
import { useVisitChain } from '../hooks/revisits'
import { useBodyScrollLock } from '../hooks/scrollLock'
import { useVisitMasker } from '../hooks/secretReview'
import { CATEGORY_MAP, PARTNER_IDS, PARTNER_THEME } from '../lib/constants'
import { anniversaryLabel, visitDayLabel } from '../lib/dday'
import { differenceInCalendarDays, parseISO } from 'date-fns'
import { formatDate, formatWon, todayYmd } from '../lib/format'
import { averageRating, type MaskedVisit } from '../lib/match'
import { visitRepository } from '../repositories/visitRepository'
import type { CoupleProfile, PartnerId } from '../types'

export default function VisitDetailPage() {
  const { id } = useParams()
  // 다시 간 기록(🔁)끼리 바로 오갈 때 같은 화면이 재사용되니, 기록이 바뀌면 화면 상태(후기 수정 폼·사진 위치 등)를 새로 만들고 맨 위로
  const prevId = useRef(id)
  useEffect(() => {
    if (prevId.current !== id) window.scrollTo(0, 0)
    prevId.current = id
  }, [id])
  return <VisitDetailBody key={id} id={id} />
}

function VisitDetailBody({ id }: { id?: string }) {
  const couple = useCouple()
  const rawVisit = useVisit(id)
  const navigate = useNavigate()
  const { me, membership } = useCurrentPartner()
  const [sharing, setSharing] = useState(false)
  // 시크릿 후기: 내가 쓰기 전엔 짝꿍 후기를 봉인. [미리 볼래]는 이 기록을 보는 동안만 연다
  const mask = useVisitMasker()
  const [peekedId, setPeekedId] = useState<string | null>(null)
  const sealedVisit = rawVisit ? mask(rawVisit) : rawVisit
  const sealedPartner = sealedVisit?.sealedPartner
  const visit: MaskedVisit | null | undefined = rawVisit && peekedId === rawVisit.id ? rawVisit : sealedVisit
  // 내 후기를 저장해서 봉인이 풀리는 순간 하트 뿅 (미리 보기로 연 경우는 빼고)
  const [revealBurst, setRevealBurst] = useState(0)
  const prevSealed = useRef<{ id?: string; sealed: boolean }>({ sealed: false })
  // 짝꿍이 후기를 지우거나 다른 탭에서 시크릿을 꺼서 풀린 경우는 축하하지 않는다 (둘 다 채워졌을 때만)
  const bothReviewed = Boolean(rawVisit?.reviews.partner_a && rawVisit?.reviews.partner_b)
  useEffect(() => {
    const now = { id: rawVisit?.id, sealed: Boolean(sealedPartner) }
    const prev = prevSealed.current
    if (prev.id === now.id && prev.sealed && !now.sealed && bothReviewed && peekedId !== now.id) {
      setRevealBurst((n) => n + 1)
    }
    prevSealed.current = now
  }, [rawVisit?.id, sealedPartner, bothReviewed, peekedId])

  if (!couple || visit === undefined) return null
  if (visit === null)
    return (
      <>
        <TopBar back />
        <EmptyState emoji="🫥" title="기록을 찾을 수 없어" description="삭제됐거나 없는 기록이야" />
      </>
    )

  async function remove() {
    if (!visit || !membership) return
    if (!confirm(`'${visit.placeName}' 기록을 지울까? 짝꿍 화면에서도 사라지고 사진도 함께 지워져.`)) return
    try {
      await visitRepository.remove(visit.id, membership)
      navigate('/', { replace: true })
    } catch (e) {
      alert(`지우지 못했어: ${(e as Error).message}`)
    }
  }

  const cat = CATEGORY_MAP[visit.category]
  const anniv = anniversaryLabel(couple.anniversaryDate, visit.visitDate)

  return (
    <>
      <TopBar
        back
        title={visit.placeName}
        right={
          <div className="flex">
            <button
              type="button"
              aria-label="수정"
              onClick={() => navigate(`/places/${visit.id}/edit`)}
              className="grid size-10 place-items-center rounded-full text-ink-sub hover:bg-line/50"
            >
              <PencilLine size={19} />
            </button>
            <button
              type="button"
              aria-label="삭제"
              onClick={remove}
              className="grid size-10 place-items-center rounded-full text-ink-sub hover:bg-line/50"
            >
              <Trash2 size={19} />
            </button>
          </div>
        }
      />

      <Gallery photoIds={visit.photoIds} alt={visit.placeName} />

      <div className="space-y-4 px-4 pt-4 pb-10">
        <Card className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-ink-sub">
                {cat.emoji} {cat.label}
              </p>
              <h2 className="mt-0.5 font-serif text-[26px] leading-tight text-ink">{visit.placeName}</h2>
              {visit.region && <p className="mt-0.5 text-sm text-ink-sub">📍 {visit.region}</p>}
            </div>
            <button
              type="button"
              onClick={() => setSharing(true)}
              className="squish flex shrink-0 items-center gap-1 rounded-full bg-primary-tint px-3 py-2 text-xs font-bold text-primary-dark"
            >
              <Share2 size={14} /> 공유
            </button>
          </div>
          <p className="mt-3 font-serif text-[16px] text-primary tabular">
            {formatDate(visit.visitDate)} · {visitDayLabel(couple.anniversaryDate, visit.visitDate)}
          </p>
          {typeof visit.cost === 'number' && (
            <p className="mt-1 text-[13px] font-bold text-ink-sub tabular">
              <span aria-hidden>💸</span> 데이트 비용 {formatWon(visit.cost)}
            </p>
          )}
          {anniv && (
            <span className="mt-2 inline-block -rotate-2 rounded-full bg-amber px-2.5 py-1 text-xs font-bold shadow-sm">
              🎂 {anniv} 기념일 데이트
            </span>
          )}
          {visit.tags.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {visit.tags.map((t) => (
                <span key={t} className="rounded-full bg-primary-tint/70 px-2.5 py-1 text-xs font-bold text-primary-dark">
                  #{t}
                </span>
              ))}
            </div>
          )}
        </Card>

        {visit.lat != null && visit.lng != null && (
          <MiniMap
            lat={visit.lat}
            lng={visit.lng}
            label={visit.placeName}
            region={visit.region}
            kakaoPlaceId={visit.kakaoPlaceId}
            links={visit.links}
            className="h-40 w-full overflow-hidden rounded-3xl"
          />
        )}

        <PlaceInfoCard visit={visit} />

        <SummaryBanner visit={visit} couple={couple} reveal={revealBurst} />

        <RevisitHistory visitId={visit.id} />

        <h3 className="flex items-center gap-1.5 px-1 pt-2 font-serif text-[19px] text-ink"><span className="animate-heartbeat">💗</span> 두 사람의 한 줄</h3>
        {PARTNER_IDS.map((pid) => (
          <ReviewSlot
            key={pid}
            pid={pid}
            visit={visit}
            couple={couple}
            onPeek={() => setPeekedId(visit.id)}
            reveal={pid !== me ? revealBurst : 0}
          />
        ))}
      </div>
      {sharing && <ShareSheet visit={visit} couple={couple} onClose={() => setSharing(false)} />}
    </>
  )
}

function SummaryBanner({ visit, couple, reveal }: { visit: MaskedVisit; couple: CoupleProfile; reveal: number }) {
  const avg = averageRating(visit)
  const a = visit.reviews.partner_a
  const b = visit.reviews.partner_b
  let consensus: string
  if (visit.sealedPartner) {
    const p = couple.partners[visit.sealedPartner]
    consensus = `🔒 ${p.name}는 벌써 남겼어! 내 한 줄을 쓰면 열려`
  } else if (!a || !b) {
    const missing = !a ? couple.partners.partner_a : couple.partners.partner_b
    consensus = !a && !b ? '아직 아무도 후기를 안 남겼어' : `${missing.avatarEmoji} ${missing.name}의 한 줄을 기다리는 중`
  } else if (a.revisitIntent === 'yes' && b.revisitIntent === 'yes') consensus = '둘 다 또 가고 싶은 곳! 💞'
  else if (a.revisitIntent === 'yes' || b.revisitIntent === 'yes') consensus = '한 명은 또 가고 싶대 👀'
  else if (a.revisitIntent === 'no' && b.revisitIntent === 'no') consensus = '한 번이면 충분했던 곳'
  else consensus = '무난하게 즐거웠던 곳'

  // 둘 다 또 가고 싶은 곳이면 들어올 때 하트 뿅
  const bothLove = a?.revisitIntent === 'yes' && b?.revisitIntent === 'yes'
  return (
    <div className="relative flex items-center gap-4 rounded-3xl bg-gradient-to-br from-amber-tint to-primary-tint p-4">
      <HeartBurst trigger={reveal || (bothLove ? 1 : 0)} />
      <div className="text-center">
        <p className="text-[11px] font-bold text-amber-dark">커플 평점</p>
        <p className="font-serif text-[28px] leading-tight text-ink tabular">
          {visit.sealedPartner ? '🔒' : avg !== null ? `★ ${avg.toFixed(2).replace(/0$/, '')}` : '-'}
        </p>
      </div>
      <div className="min-w-0 flex-1 border-l border-amber/40 pl-4">
        <p className="text-sm font-bold">{consensus}</p>
        <div className="mt-1.5">
          <MatchBadge key={reveal} visit={visit} animate />
        </div>
      </div>
    </div>
  )
}

function ReviewSlot({
  pid,
  visit,
  couple,
  onPeek,
  reveal,
}: {
  pid: PartnerId
  visit: MaskedVisit
  couple: CoupleProfile
  onPeek: () => void
  /** 봉인이 막 풀린 짝꿍 칸이면 0보다 큰 값 (하트 뿅 + 팝인) */
  reveal: number
}) {
  const { me, membership } = useCurrentPartner()
  const mine = me === pid // 각자 계정이라 내 자리 후기만 쓰고 고칠 수 있다
  const partner = couple.partners[pid]
  const theme = PARTNER_THEME[pid]
  const review = visit.reviews[pid]
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<ReviewDraft>(() => draftFromReview(review))
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [burst, setBurst] = useState(0)

  function open() {
    if (!mine) return
    setDraft(draftFromReview(review))
    setError(null)
    setEditing(true)
  }

  async function save() {
    const err = draftError(draft, partner.name) ?? (draft.rating === 0 ? '별점을 골라줘' : null)
    if (err) return setError(err)
    if (!membership) return setError('커플 연결 정보를 불러오지 못했어. 새로고침해줘')
    setSaving(true)
    try {
      await visitRepository.upsertReview(visit.id, draftToReview(draft, pid), membership)
      setEditing(false)
      setBurst((n) => n + 1)
    } catch (e) {
      setError(`저장하지 못했어: ${(e as Error).message}`)
    } finally {
      setSaving(false)
    }
  }

  if (editing) {
    return (
      <div className="space-y-2">
        <ReviewEditor partner={partner} value={draft} onChange={setDraft} />
        {error && <p className="text-center text-[13px] font-medium text-primary-dark">{error}</p>}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="squish rounded-full border border-line bg-surface px-5 py-3.5 text-[15px] font-bold text-ink-sub"
          >
            취소
          </button>
          <PrimaryButton className="flex-1" disabled={saving} onClick={save}>
            {saving ? '저장 중…' : '후기 저장'}
          </PrimaryButton>
        </div>
      </div>
    )
  }

  // 시크릿 후기: 짝꿍은 썼지만 내가 아직 안 써서 봉인된 칸
  if (!review && visit.sealedPartner === pid) {
    return (
      <div className="rounded-3xl border-2 border-dashed border-lilac/50 bg-lilac-tint/50 p-5 text-center">
        <p className="inline-block text-3xl animate-wiggle">🙈</p>
        <p className="mt-1 text-sm font-bold text-ink">{partner.name}의 후기가 봉인돼 있어 🔒</p>
        <p className="mt-0.5 text-xs text-ink-sub">내 한 줄을 남기면 짝꿍 별점이랑 한 줄이 열려</p>
        <button
          type="button"
          onClick={onPeek}
          className="squish mt-3 min-h-[40px] rounded-full border border-line bg-surface px-4 text-[13px] font-bold text-ink-sub"
        >
          👀 그냥 미리 볼래
        </button>
      </div>
    )
  }

  if (!review) {
    return (
      <div className="rounded-3xl border-2 border-dashed border-primary-soft bg-primary-tint/30 p-5 text-center">
        <p className="inline-block text-3xl animate-wiggle">{partner.avatarEmoji}</p>
        {mine ? (
          <>
            <p className="mt-1 text-sm text-ink-muted">아직 내 후기가 없어</p>
            <button
              type="button"
              onClick={open}
              className={`squish mt-3 rounded-full ${theme.bg} px-4 py-2 text-[13px] font-bold text-white shadow-card`}
            >
              ✍️ 내 한 줄 남기기
            </button>
          </>
        ) : (
          <p className="mt-1 text-sm text-ink-muted">
            {couple.joined?.[pid] === false
              ? '짝꿍이 들어오면 여기에 후기를 남길 수 있어 💌'
              : `${partner.name}의 후기를 기다리는 중… 💌`}
          </p>
        )}
      </div>
    )
  }

  return (
    <div key={reveal} className={`relative rounded-3xl ${theme.tint} p-4 ${reveal ? 'animate-pop-in' : ''}`}>
      <HeartBurst trigger={burst || reveal} />
      <div className="flex items-center gap-2">
        <PartnerAvatar partner={partner} size={32} />
        <p className={`flex-1 font-serif text-[17px] ${theme.text}`}>
          {partner.name}
          {mine && <span className="ml-1 text-xs font-medium text-ink-muted">(나)</span>}
        </p>
        {mine && (
          <button
            type="button"
            onClick={open}
            aria-label="내 후기 수정"
            className="squish grid size-9 place-items-center rounded-full text-ink-muted hover:bg-white/60"
          >
            <PencilLine size={16} />
          </button>
        )}
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <StarDisplay value={review.rating} size={18} />
        <b className="tabular">{review.rating.toFixed(1)}</b>
        <RevisitBadge intent={review.revisitIntent} />
      </div>
      {review.highlight && (
        <p className="mt-2.5 text-[13px] font-medium text-ink-sub">✨ 최애 포인트 · {review.highlight}</p>
      )}
      <p className="mt-2 font-serif text-[15px] leading-relaxed">
        {review.comment ? `“${review.comment}”` : <span className="text-ink-muted">별점만 남겼어</span>}
      </p>
    </div>
  )
}

/** 같은 곳 방문 기록: 몇 번 왔는지 + 회차별 날짜·커플 평점 (짝꿍 후기가 봉인된 회차는 🔒) */
function RevisitHistory({ visitId }: { visitId: string }) {
  const info = useVisitChain(visitId)
  const mask = useVisitMasker()
  const navigate = useNavigate()
  const [today] = useState(todayYmd)
  if (!info || info.total < 2) return null
  const first = info.chain.visits[0]
  const firstDays = Math.max(0, differenceInCalendarDays(parseISO(today), parseISO(first.visitDate)))
  return (
    <Card className="p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-serif text-[18px] text-ink">🔁 여기 벌써 {info.total}번 왔어!</h3>
        <span className="text-[11px] font-bold text-ink-sub tabular">처음 온 지 {firstDays}일</span>
      </div>
      <ol className="mt-3 space-y-1.5">
        {info.chain.visits.map((v, i) => {
          const shown = mask(v)
          const avg = averageRating(shown)
          const current = v.id === visitId
          return (
            <li key={v.id}>
              <button
                type="button"
                disabled={current}
                onClick={() => navigate(`/places/${v.id}`)}
                className={`squish flex min-h-[40px] w-full items-center gap-2 rounded-2xl px-3 py-2 text-left text-[13px] ${
                  current ? 'bg-primary-tint font-bold text-primary-dark' : 'bg-paper text-ink hover:bg-primary-tint/50'
                }`}
              >
                <span className="w-14 shrink-0 font-bold tabular">{i + 1}번째</span>
                <span className="min-w-0 flex-1 truncate tabular">{formatDate(v.visitDate)}</span>
                <span className="shrink-0 font-serif text-amber-dark tabular">
                  {shown.sealedPartner ? '🔒' : avg !== null ? `★ ${avg.toFixed(1)}` : '-'}
                </span>
                {current && <span className="shrink-0 text-[11px]">지금 보는 중</span>}
              </button>
            </li>
          )
        })}
      </ol>
    </Card>
  )
}

function Gallery({ photoIds, alt }: { photoIds: string[]; alt: string }) {
  const [index, setIndex] = useState(0)
  const [zoom, setZoom] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  useBodyScrollLock(zoom !== null)

  if (photoIds.length === 0) {
    return <PhotoImg className="aspect-[4/3] w-full" />
  }

  return (
    <div className="relative">
      <div
        ref={ref}
        onScroll={(e) => {
          const el = e.currentTarget
          setIndex(Math.round(el.scrollLeft / el.clientWidth))
        }}
        className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto"
      >
        {photoIds.map((pid) => (
          <button key={pid} type="button" onClick={() => setZoom(pid)} className="w-full shrink-0 snap-center">
            <PhotoImg photoId={pid} alt={alt} className="aspect-[4/3] w-full" />
          </button>
        ))}
      </div>
      {photoIds.length > 1 && (
        <>
          <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
            {photoIds.map((pid, i) => (
              <button
                key={pid}
                type="button"
                aria-label={`${i + 1}번째 사진`}
                onClick={() => ref.current?.scrollTo({ left: i * ref.current.clientWidth, behavior: 'smooth' })}
                className={`h-1.5 rounded-full transition-all ${i === index ? 'w-5 bg-primary' : 'w-1.5 bg-white/80'}`}
              />
            ))}
          </div>
          <span className="absolute top-3 right-3 rounded-full bg-ink/60 px-2 py-0.5 text-xs font-medium text-white tabular">
            {index + 1}/{photoIds.length}
          </span>
        </>
      )}
      {zoom && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/90 p-2" onClick={() => setZoom(null)}>
          <button
            type="button"
            aria-label="닫기"
            className="absolute top-4 right-4 grid size-10 place-items-center rounded-full bg-white/15 text-white"
          >
            <X size={22} />
          </button>
          <PhotoImg photoId={zoom} alt={alt} className="max-h-full max-w-full object-contain!" />
        </div>
      )}
    </div>
  )
}
