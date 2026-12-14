import { ExternalLink } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Card, Chip, EmptyState, HeartBurst, primaryLinkClass, TopBar } from '../components/ui'
import { useSharedPlacesQuery, useVisits } from '../hooks/data'
import { usePreferredMapApp } from '../hooks/mapApp'
import { CATEGORY_MAP } from '../lib/constants'
import { describeLink, findReservationLink } from '../lib/links'
import { MAP_APPS, placeUrl } from '../lib/mapApps'
import {
  applyFilter,
  buildCandidates,
  bySource,
  categoriesOf,
  EMPTY_FILTER,
  pickOne,
  regionsOf,
  SPIN_DELAYS,
  type RouletteCandidate,
  type RouletteFilter,
  type RouletteSource,
} from '../lib/roulette'

const SOURCES: { id: RouletteSource; label: string }[] = [
  { id: 'all', label: '전체' },
  { id: 'shared', label: '💌 가고 싶은 곳' },
  { id: 'revisit', label: '💞 둘 다 또갈래' },
]

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/** "오늘 어디 가지?" 룰렛: 가고 싶은 곳 + 둘 다 또 가고 싶은 곳 중에서 하나 뽑기 */
export default function RoulettePage() {
  const visits = useVisits()
  const { q } = useSharedPlacesQuery()
  // 공유함을 못 불러와도(오류·오프라인 대기) 기록 후보만으로 돌릴 수 있게 (빈 목록)
  const sharedUnavailable = q.isError || (!q.data && q.fetchStatus === 'paused')
  const shared = useMemo(() => (sharedUnavailable ? [] : q.data?.items), [sharedUnavailable, q.data])
  const [params] = useSearchParams()
  const initialSource = params.get('from')
  const [filter, setFilter] = useState<RouletteFilter>({
    ...EMPTY_FILTER,
    source: initialSource === 'shared' || initialSource === 'revisit' ? initialSource : 'all',
  })
  const [shown, setShown] = useState<RouletteCandidate | null>(null) // 돌아가는 동안 보이는 후보
  const [winner, setWinner] = useState<RouletteCandidate | null>(null)
  const [spinning, setSpinning] = useState(false)
  const [burst, setBurst] = useState(0)
  const timers = useRef<number[]>([])

  const all = useMemo(() => (visits && shared ? buildCandidates(shared, visits) : null), [visits, shared])
  const sourceList = useMemo(() => (all ? bySource(all, filter.source) : []), [all, filter.source])
  const regions = useMemo(() => regionsOf(sourceList), [sourceList])
  const categories = useMemo(
    () => (filter.source === 'revisit' ? categoriesOf(sourceList) : []),
    [sourceList, filter.source],
  )
  const list = useMemo(() => (all ? applyFilter(all, filter) : []), [all, filter])
  // 당첨 뒤 짝꿍이 그 장소를 지우거나 고치면 최신 내용으로 (지워졌으면 당첨 취소)
  const liveWinner = winner ? (list.find((c) => c.id === winner.id) ?? null) : null

  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current = []
  }
  useEffect(() => clearTimers, [])

  const changeFilter = (next: RouletteFilter) => {
    clearTimers()
    setSpinning(false)
    setFilter(next)
    setShown(null)
    setWinner(null)
  }

  function spin() {
    if (spinning || list.length === 0) return
    clearTimers()
    const final = pickOne(list, liveWinner?.id ?? null)
    if (!final) return
    setWinner(null)
    // 후보가 1곳뿐이거나 움직임 줄이기 설정이면 바로 당첨
    if (list.length === 1 || reducedMotion()) {
      setShown(final)
      setWinner(final)
      setBurst((n) => n + 1)
      return
    }
    setSpinning(true)
    let elapsed = 0
    // 후보를 차례로 넘긴다 (무작위로 고르면 2~3곳일 때 같은 이름이 연달아 나와 멈춘 것처럼 보인다)
    const start = Math.floor(Math.random() * list.length)
    SPIN_DELAYS.forEach((delay, i) => {
      elapsed += delay
      const last = i === SPIN_DELAYS.length - 1
      timers.current.push(
        window.setTimeout(() => {
          if (last) {
            setShown(final)
            setWinner(final)
            setSpinning(false)
            setBurst((n) => n + 1)
          } else {
            setShown(list[(start + i) % list.length])
          }
        }, elapsed),
      )
    })
  }

  if (!all) {
    return (
      <>
        <TopBar back title="오늘 어디 가지? 🎲" />
        <div className="space-y-3 px-4 pt-4">
          <div className="h-10 animate-pulse rounded-full bg-primary-tint/60" />
          <div className="h-56 animate-pulse rounded-3xl border border-line bg-surface" />
        </div>
      </>
    )
  }

  if (all.length === 0) {
    return (
      <>
        <TopBar back title="오늘 어디 가지? 🎲" />
        <EmptyState
          emoji="🎲"
          title="아직 돌릴 후보가 없어"
          description="공유함에 가고 싶은 곳을 담거나, 둘 다 '또 갈래' 한 기록이 생기면 여기서 뽑을 수 있어"
          action={
            <div className="flex flex-col gap-2">
              <Link to="/share" className={primaryLinkClass}>
                💌 가고 싶은 곳 추가하기
              </Link>
              <Link
                to="/new"
                className="squish inline-flex items-center justify-center rounded-full border border-line bg-surface px-5 py-3 text-sm font-bold text-ink-sub"
              >
                💗 데이트 기록 남기기
              </Link>
            </div>
          }
        />
      </>
    )
  }

  const display = spinning ? shown : winner ? liveWinner : shown
  return (
    <>
      <TopBar back title="오늘 어디 가지? 🎲" />
      <div className="space-y-4 px-4 pt-4 pb-8">
        {/* 필터: 출처 → 동네 → (둘 다 또갈래일 때만) 카테고리 */}
        <div className="space-y-2">
          <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
            {SOURCES.map((s) => (
              <Chip
                key={s.id}
                active={filter.source === s.id}
                onClick={() => changeFilter({ source: s.id, region: null, category: null })}
              >
                {s.label}
              </Chip>
            ))}
          </div>
          {regions.length > 1 && (
            <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
              <Chip active={!filter.region} onClick={() => changeFilter({ ...filter, region: null })}>
                📍 모든 동네
              </Chip>
              {regions.map((r) => (
                <Chip key={r} active={filter.region === r} onClick={() => changeFilter({ ...filter, region: r })}>
                  {r}
                </Chip>
              ))}
            </div>
          )}
          {categories.length > 1 && (
            <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
              <Chip active={!filter.category} onClick={() => changeFilter({ ...filter, category: null })}>
                전체 종류
              </Chip>
              {categories.map((c) => (
                <Chip key={c} active={filter.category === c} onClick={() => changeFilter({ ...filter, category: c })}>
                  {CATEGORY_MAP[c].emoji} {CATEGORY_MAP[c].label}
                </Chip>
              ))}
            </div>
          )}
        </div>

        {list.length === 0 ? (
          <EmptyState
            emoji="🔍"
            title="이 조건엔 후보가 없어"
            action={
              <button
                type="button"
                onClick={() => changeFilter(EMPTY_FILTER)}
                className="squish rounded-full border border-line bg-surface px-5 py-3 text-sm font-bold text-ink-sub"
              >
                필터 초기화
              </button>
            }
          />
        ) : (
          <>
            {/* 슬롯 카드 */}
            <Card className="relative overflow-visible bg-gradient-to-br from-primary-tint via-surface to-lilac-tint p-6 text-center">
              <HeartBurst trigger={burst} />
              <p className="text-xs font-bold text-ink-sub">후보 {list.length}곳</p>
              <div aria-live="polite" className="mt-3 flex min-h-[104px] flex-col items-center justify-center">
                {display ? (
                  <>
                    <span className="rounded-full bg-surface/90 px-2.5 py-0.5 text-[11px] font-bold text-ink-sub">
                      {display.kind === 'shared'
                        ? '💌 가고 싶은 곳'
                        : `💞 둘 다 또갈래 · ${CATEGORY_MAP[display.category].emoji} ${CATEGORY_MAP[display.category].label}`}
                    </span>
                    <p
                      key={winner ? `w-${burst}` : undefined}
                      className={`mt-2 font-serif text-[28px] leading-tight break-keep text-ink ${winner ? 'animate-pop-in' : ''}`}
                    >
                      {display.placeName}
                    </p>
                    {display.region && <p className="mt-1 text-sm text-ink-sub">📍 {display.region}</p>}
                  </>
                ) : (
                  <p className="font-serif text-[22px] text-ink-sub">
                    {list.length === 1 ? '후보가 딱 1곳이야' : '어디로 갈지 돌려볼까?'}
                  </p>
                )}
              </div>
              {liveWinner && !spinning && (
                <p className="mt-2 text-sm font-bold text-primary-dark">
                  {list.length === 1 ? '후보가 딱 1곳이라 바로 당첨! 💘' : '오늘은 여기다! 💘'}
                </p>
              )}
            </Card>

            <button
              type="button"
              disabled={spinning}
              onClick={spin}
              className="squish flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-bold text-white shadow-pop transition-colors hover:bg-primary-dark disabled:opacity-60"
            >
              {spinning ? '두근두근… 🎲' : liveWinner ? '🎲 다시 돌리기' : '🎲 룰렛 돌리기'}
            </button>

            {liveWinner && !spinning && <WinnerActions winner={liveWinner} />}
          </>
        )}
      </div>
    </>
  )
}

/** 당첨된 곳 바로가기: 예약 · 지도 앱 · 상세 */
function WinnerActions({ winner }: { winner: RouletteCandidate }) {
  const preferredMap = usePreferredMapApp()
  const reservation =
    winner.kind === 'shared' ? winner.item.reservationUrl : findReservationLink(winner.visit.links)?.url
  const resInfo = reservation ? describeLink(reservation) : null
  const mapHref =
    winner.kind === 'shared'
      ? winner.item.mapUrl ||
        placeUrl(preferredMap, {
          placeName: winner.placeName,
          region: winner.region,
          lat: undefined,
          lng: undefined,
          kakaoPlaceId: undefined,
        })
      : placeUrl(preferredMap, winner.visit)
  const mapLabel =
    winner.kind === 'shared' && winner.item.mapUrl
      ? '🗺️ 지도 열기'
      : `${MAP_APPS[preferredMap].emoji} ${MAP_APPS[preferredMap].label}`

  return (
    <div className="animate-pop-in space-y-2">
      {reservation && (
        <a
          href={reservation}
          target="_blank"
          rel="noopener noreferrer"
          className="squish flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-primary-soft to-primary px-4 text-sm font-bold text-white shadow-pop"
        >
          <span>{resInfo?.emoji ?? '📅'}</span>
          <span>{resInfo?.isReservation ? `${resInfo.label} 바로가기` : '예약 링크 바로가기'}</span>
          <ExternalLink size={15} />
        </a>
      )}
      <div className="flex gap-2">
        <a
          href={mapHref}
          target="_blank"
          rel="noopener noreferrer"
          className="squish inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-full border border-line bg-surface px-3 text-[13px] font-bold text-ink"
        >
          {mapLabel} <ExternalLink size={12} />
        </a>
        <Link
          to={winner.kind === 'shared' ? '/shared' : `/places/${winner.visit.id}`}
          className="squish inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full border border-line bg-surface px-3 text-[13px] font-bold text-ink"
        >
          {winner.kind === 'shared' ? '💌 공유함에서 보기' : '💗 기록 보러가기'}
        </Link>
      </div>
    </div>
  )
}
