import { ExternalLink, Mail, Search, Sparkles, X } from 'lucide-react'
import { LoadingNotice } from '../components/AppLayout'
import { InviteBanner } from '../components/InviteBanner'
import { PhotoImg } from '../components/PhotoImg'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { PartnerSwitcher } from '../components/PartnerSwitcher'
import { Chip, CoupleHearts, EmptyState, primaryLinkClass } from '../components/ui'
import { VisitCard } from '../components/VisitCard'
import { useCouple, useSharedPlaces, useUnreadSharedPlaces, useVisits } from '../hooks/data'
import { useCurrentPartner } from '../hooks/currentPartner'
import { useVisitMasker } from '../hooks/secretReview'
import { CATEGORIES } from '../lib/constants'
import { dayCount, ddayLabel, upcomingAnniversaries } from '../lib/dday'
import { describeLink } from '../lib/links'
import { formatRating, todayYmd, withGa } from '../lib/format'
import { averageRating, bothWantRevisit } from '../lib/match'
import { latestVisitsOf } from '../lib/revisits'
import { pickMemory } from '../lib/memories'
import type { Partner, PlaceCategory, PlaceVisit } from '../types'

/** 홈 맨 위: 두 사람 + 두근두근 하트 + 우리 사이 D+N + 다가오는 기념일 */
function CoupleCard({ a, b, anniversaryDate }: { a: Partner; b: Partner; anniversaryDate: string }) {
  const days = dayCount(anniversaryDate)
  const next = upcomingAnniversaries(anniversaryDate, 1)[0]
  return (
    <section className="relative mx-4 mt-3 overflow-hidden rounded-3xl bg-gradient-to-br from-primary-tint via-surface to-sage-tint p-4 shadow-card">
      <span aria-hidden className="absolute -top-3 -right-2 rotate-12 text-5xl opacity-20">💕</span>
      <span aria-hidden className="absolute right-3 bottom-12 rotate-12 text-2xl opacity-30">🍓</span>
      <div className="relative flex items-center gap-3">
        <CoupleHearts a={a} b={b} size={44} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-bold text-ink-sub">
            <span className="text-primary">{a.name}</span> 💗 <span className="text-sage">{b.name}</span>
          </p>
          <p className="font-serif text-[30px] leading-tight text-ink tabular">
            {ddayLabel(days)}
            <span className="ml-1 text-sm text-ink-sub">우리 사이</span>
          </p>
        </div>
      </div>
      {next && (
        <p className="relative mt-3 rounded-full bg-surface/80 px-3 py-1.5 text-center text-xs font-bold text-primary-dark">
          {next.daysLeft === 0 ? `🎉 오늘은 우리 ${next.label}이야!` : `🎂 ${next.label}까지 ${next.daysLeft}일 남았어`}
        </p>
      )}
    </section>
  )
}

const MEMORY_DISMISS_KEY = 'ttogallae.memoryDismissed'

/** 추억 카드: "N년 전 오늘" 또는 오래 다시 안 간 '둘 다 또갈래' 장소 하나. 닫으면 오늘 하루 안 보인다 */
/** visits 는 홈에서 시크릿 후기로 가린 사본 (봉인된 짝꿍 후기는 둘 다 또갈래 판단에 안 씀) */
function MemoryCard({ visits }: { visits: PlaceVisit[] | undefined }) {
  const [today] = useState(todayYmd)
  // 같은 폰에서 다른 커플 계정으로 바꿔 들어가도 섞이지 않게 커플 id 를 같이 적는다
  const { membership } = useCurrentPartner()
  const dismissValue = `${membership?.coupleId ?? ''}:${today}`
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(MEMORY_DISMISS_KEY) === dismissValue
    } catch {
      return false
    }
  })
  const memory = useMemo(() => (visits ? pickMemory(visits, today) : null), [visits, today])
  if (!memory || dismissed) return null

  const close = () => {
    setDismissed(true)
    try {
      localStorage.setItem(MEMORY_DISMISS_KEY, dismissValue)
    } catch {
      /* 무시 */
    }
  }
  const { visit } = memory
  return (
    <section className="relative mx-4 mt-3 overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-lilac-tint/70 via-surface to-amber-tint/60 shadow-card">
      <Link to={`/places/${visit.id}`} className="squish flex items-center gap-3 p-3 pr-10">
        <PhotoImg photoId={visit.photoIds[0]} className="size-16 shrink-0 rounded-2xl" />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold text-lilac">
            {memory.kind === 'onThisDay' ? `🕰️ ${memory.yearsAgo}년 전 오늘` : `💭 간 지 ${memory.daysSince}일 됐어`}
          </p>
          <p className="truncate font-serif text-[18px] leading-snug text-ink">{visit.placeName}</p>
          <p className="truncate text-xs text-ink-sub">
            {memory.kind === 'onThisDay' ? '이날 우리 여기 갔었어 💗' : '둘 다 또 가고 싶댔잖아! 다시 가볼까?'}
          </p>
        </div>
      </Link>
      <button
        type="button"
        aria-label="오늘은 그만 보기"
        onClick={close}
        className="squish absolute top-2 right-2 grid size-8 place-items-center rounded-full text-ink-muted hover:bg-white/60"
      >
        <X size={15} />
      </button>
    </section>
  )
}

/** 룰렛 진입 카드: 가고 싶은 곳 + 둘 다 또갈래 후보가 있을 때만 보인다 */
function RouletteEntry() {
  const shared = useSharedPlaces()
  const visits = useVisits()
  const count =
    (shared?.filter((s) => s.status === 'saved').length ?? 0) +
    (visits ? latestVisitsOf(visits).filter(bothWantRevisit).length : 0)
  if (count === 0) return null
  return (
    <Link
      to="/roulette"
      className="squish mx-4 mt-3 flex min-h-[48px] items-center gap-2 rounded-3xl border border-line bg-surface px-4 py-2.5 shadow-card"
    >
      <span aria-hidden className="text-xl">
        🎲
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-ink">오늘 어디 가지?</span>
        <span className="block text-xs text-ink-sub">후보 {count}곳 중에서 룰렛 돌리기</span>
      </span>
      <span aria-hidden className="text-ink-muted">
        →
      </span>
    </Link>
  )
}

type Filter = 'all' | 'both-yes' | PlaceCategory
type Sort = 'recent' | 'rating'

export default function HomePage() {
  const couple = useCouple()
  const rawVisits = useVisits()
  // 시크릿 후기로 가린 짝꿍 후기는 검색·별점순 정렬·전체 평균에도 들어가지 않게 가린 사본을 쓴다
  const mask = useVisitMasker()
  const visits = useMemo(() => rawVisits?.map(mask), [rawVisits, mask])
  const unreadShared = useUnreadSharedPlaces()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('recent')

  const usedCategories = useMemo(
    () => CATEGORIES.filter((c) => visits?.some((v) => v.category === c.id)),
    [visits],
  )

  const shown = useMemo(() => {
    if (!visits) return []
    const q = query.trim().toLowerCase()
    let list = visits.filter((v) => {
      if (filter === 'both-yes' && !bothWantRevisit(v)) return false
      if (filter !== 'all' && filter !== 'both-yes' && v.category !== filter) return false
      if (!q) return true
      const hay = [
        v.placeName,
        v.region,
        ...v.tags,
        ...Object.values(v.reviews).flatMap((r) => [r?.comment ?? '', r?.highlight ?? '']),
      ]
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
    if (sort === 'rating') {
      list = [...list].sort((a, b) => (averageRating(b) ?? -1) - (averageRating(a) ?? -1))
    }
    return list
  }, [visits, query, filter, sort])

  // 매달리거나 실패해도 빈 화면 대신 불러오는 중 + (오래 걸리면) 다시 시도 버튼
  if (!couple || !visits) return <LoadingNotice />

  const { partner_a: a, partner_b: b } = couple.partners
  const avgAll = (() => {
    const rs = visits.flatMap((v) => Object.values(v.reviews).map((r) => r!.rating))
    return rs.length ? rs.reduce((s, n) => s + n, 0) / rs.length : null
  })()

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-line/70 bg-paper/90 px-4 py-2.5 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1 font-serif text-[26px] leading-none text-primary">
            또갈래<span className="text-lg animate-heartbeat">💗</span>
          </p>
          <div className="flex items-center gap-1.5">
            <Link
              to="/shared"
              aria-label="가고 싶은 곳 공유함"
              className="squish relative flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1.5 text-[12px] font-bold text-ink-sub hover:text-primary-dark"
            >
              <Mail size={14} className="text-primary" /> 공유함
              {unreadShared.length > 0 && (
                <span className="animate-pop-in grid min-w-[18px] place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-white tabular">
                  {unreadShared.length}
                </span>
              )}
            </Link>
            <Link
              to="/collections"
              className="squish flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1.5 text-[12px] font-bold text-ink-sub hover:text-primary-dark"
            >
              <Sparkles size={14} /> 모아보기
            </Link>
            <PartnerSwitcher />
          </div>
        </div>
      </header>

      <CoupleCard a={a} b={b} anniversaryDate={couple.anniversaryDate} />

      <InviteBanner />

      <RouletteEntry />

      {unreadShared.length === 0 && <MemoryCard visits={visits} />}

      {/* 짝꿍이 보낸 미확인 공유 장소 알림 배너 (1순위 앱 내 알림) */}
      {unreadShared.length > 0 && (() => {
        const latest = unreadShared[0]
        const sender = couple.partners[latest.createdBySlot]
        const resInfo = latest.reservationUrl ? describeLink(latest.reservationUrl) : null
        return (
          <section className="mx-4 mt-3 rounded-3xl border-2 border-primary-soft bg-gradient-to-br from-primary-tint/80 via-surface to-amber-tint/70 p-3.5 shadow-card">
            <div className="flex items-start gap-2.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface text-xl shadow-sm">
                {sender.avatarEmoji}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold text-primary-dark">
                  💌 {withGa(sender.name)} 보낸 가고 싶은 곳 {unreadShared.length}곳
                </p>
                <p className="truncate font-serif text-[18px] leading-snug text-ink">{latest.placeName}</p>
                {latest.note && (
                  <p className="mt-1 line-clamp-2 rounded-2xl bg-surface/90 px-2.5 py-1 text-xs font-bold text-amber-dark">
                    💬 {latest.note}
                  </p>
                )}
              </div>
            </div>
            <div className="mt-2.5 flex gap-2">
              {latest.reservationUrl && (
                <a
                  href={latest.reservationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="squish flex min-h-9 flex-1 items-center justify-center gap-1 rounded-full bg-gradient-to-r from-primary-soft to-primary px-3 text-xs font-bold text-white shadow-card"
                >
                  <span>{resInfo?.emoji ?? '📅'}</span>
                  예약 바로가기
                  <ExternalLink size={12} />
                </a>
              )}
              <Link
                to="/shared"
                className={`squish flex min-h-9 items-center justify-center rounded-full px-3.5 text-xs font-bold ${
                  latest.reservationUrl
                    ? 'border border-line bg-surface text-ink'
                    : 'flex-1 bg-primary text-white shadow-card'
                }`}
              >
                공유함 열기
              </Link>
            </div>
          </section>
        )
      })()}

      {visits.length === 0 ? (
        <EmptyState
          emoji="📸"
          title="아직 우리 기록이 없어"
          description="오늘 다녀온 곳부터 콕 찍어볼까?"
          action={
            <Link to="/new" className={primaryLinkClass}>
              💗 첫 기록 남기기
            </Link>
          }
        />
      ) : (
        <div className="px-4 pt-3">
          <div className="relative">
            <Search size={17} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="우리가 갔던 곳 찾기 🔎"
              className="w-full rounded-full border border-line bg-surface py-2.5 pr-10 pl-10 text-sm outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
            />
            {query && (
              <button
                type="button"
                aria-label="검색어 지우기"
                onClick={() => setQuery('')}
                className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-ink-muted"
              >
                <X size={16} />
              </button>
            )}
          </div>

          <div className="no-scrollbar -mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4">
            <Chip active={filter === 'all'} onClick={() => setFilter('all')}>
              전체
            </Chip>
            <Chip active={filter === 'both-yes'} onClick={() => setFilter('both-yes')}>
              💞 둘 다 또갈래
            </Chip>
            {usedCategories.map((c) => (
              <Chip key={c.id} active={filter === c.id} onClick={() => setFilter(c.id)}>
                {c.emoji} {c.label}
              </Chip>
            ))}
          </div>

          <div className="mt-4 mb-2 flex items-center justify-between">
            <p className="text-[13px] text-ink-sub">
              우리 발자국 <b className="font-serif text-[15px] text-primary tabular">{visits.length}</b>곳 👣
              {avgAll !== null && (
                <>
                  {' '}
                  · 평균 <b className="font-serif text-[15px] text-amber-dark tabular">★ {formatRating(avgAll)}</b>
                </>
              )}
            </p>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
              className="rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-bold text-ink-sub outline-none focus:border-primary-soft"
              aria-label="정렬"
            >
              <option value="recent">최신순</option>
              <option value="rating">커플 평점순</option>
            </select>
          </div>

          {shown.length === 0 ? (
            <EmptyState emoji="🔍" title="조건에 맞는 기록이 없어" description="검색어나 필터를 바꿔볼까?" />
          ) : (
            <div className="space-y-4 pb-4">
              {shown.map((v) => (
                <VisitCard key={v.id} visit={v} couple={couple} />
              ))}
            </div>
          )}
        </div>
      )}
    </>
  )
}
