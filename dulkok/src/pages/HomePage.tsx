import { Search, Sparkles, X } from 'lucide-react'
import { InviteBanner } from '../components/InviteBanner'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { PartnerSwitcher } from '../components/PartnerSwitcher'
import { Chip, CoupleHearts, EmptyState, primaryLinkClass } from '../components/ui'
import { VisitCard } from '../components/VisitCard'
import { useCouple, useVisits } from '../hooks/data'
import { CATEGORIES } from '../lib/constants'
import { dayCount, upcomingAnniversaries } from '../lib/dday'
import { averageRating, bothWantRevisit } from '../lib/match'
import type { Partner, PlaceCategory } from '../types'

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
            {days >= 1 ? `D+${days}` : `D${days - 1}`}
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

type Filter = 'all' | 'both-yes' | PlaceCategory
type Sort = 'recent' | 'rating'

export default function HomePage() {
  const couple = useCouple()
  const visits = useVisits()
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

  if (!couple || !visits) return null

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
              to="/collections"
              className="squish flex items-center gap-1 rounded-full border border-line bg-surface px-3 py-1.5 text-[13px] font-bold text-ink-sub hover:text-primary-dark"
            >
              <Sparkles size={14} /> 모아보기
            </Link>
            <PartnerSwitcher />
          </div>
        </div>
      </header>

      <CoupleCard a={a} b={b} anniversaryDate={couple.anniversaryDate} />

      <InviteBanner />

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
                  · 평균 <b className="font-serif text-[15px] text-amber-dark tabular">★ {avgAll.toFixed(1)}</b>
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
