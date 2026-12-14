import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import { PartnerSwitcher } from '../components/PartnerSwitcher'
import { Chip, EmptyState, primaryLinkClass, TopBar } from '../components/ui'
import { VisitCard } from '../components/VisitCard'
import { useCurrentPartner } from '../hooks/currentPartner'
import { useCouple, useVisits } from '../hooks/data'
import { useVisitMasker } from '../hooks/secretReview'
import { PARTNER_IDS, PARTNER_THEME } from '../lib/constants'
import { anyWantRevisit, averageRating, bothWantRevisit, pendingPartners } from '../lib/match'
import { groupVisitsByRegion } from '../lib/stats'

type CollectionTab = 'revisit' | 'pending' | 'region'

const TABS: { id: CollectionTab; label: string }[] = [
  { id: 'revisit', label: '💗 또 갈 곳' },
  { id: 'pending', label: '💌 후기 대기' },
  { id: 'region', label: '📍 동네별' },
]

function parseTab(raw: string | null): CollectionTab {
  if (raw === 'pending' || raw === 'region' || raw === 'revisit') return raw
  return 'revisit'
}

/** 한국어 받침 여부에 맞춰 '이가'/'가'를 붙인다 (예: 콩이→콩이가, 곰돌→곰돌이가) */
function withGa(name: string): string {
  const last = name.trim().charCodeAt(name.trim().length - 1)
  if (last >= 0xac00 && last <= 0xd7a3 && (last - 0xac00) % 28 !== 0) {
    return `${name}이가`
  }
  return `${name}가`
}

function rankBadge(index: number): { emoji: string; label: string; className: string; wiggle?: boolean } | null {
  if (index === 0) {
    return { emoji: '👑', label: '1위 최애', className: 'bg-amber-tint text-amber-dark', wiggle: true }
  }
  if (index === 1) {
    return { emoji: '🎀', label: '2위', className: 'bg-primary-tint text-primary-dark' }
  }
  if (index === 2) {
    return { emoji: '🎀', label: '3위', className: 'bg-lilac-tint text-lilac' }
  }
  return null
}

export default function CollectionsPage() {
  const couple = useCouple()
  const visits = useVisits()
  const { me } = useCurrentPartner()
  const [searchParams, setSearchParams] = useSearchParams()

  const activeTab = parseTab(searchParams.get('tab'))
  const regionParam = searchParams.get('region')

  const bothRevisit = useMemo(
    () =>
      (visits ?? [])
        .filter(bothWantRevisit)
        .sort((a, b) => (averageRating(b) ?? 0) - (averageRating(a) ?? 0)),
    [visits],
  )
  // 시크릿 후기: 내가 아직 안 쓴 곳의 짝꿍 '또 갈래'가 여기서 먼저 드러나지 않게 가린 사본으로 고른다
  const mask = useVisitMasker()
  const oneRevisit = useMemo(
    () => (visits ?? []).map(mask).filter((v) => anyWantRevisit(v) && !bothWantRevisit(v)),
    [visits, mask],
  )

  const pendingList = useMemo(() => {
    const list = (visits ?? []).filter((v) => pendingPartners(v).length > 0)
    // 내가 써야 할 기록을 위쪽으로 정렬
    return [...list].sort((a, b) => {
      const aMine = pendingPartners(a).includes(me) ? 0 : 1
      const bMine = pendingPartners(b).includes(me) ? 0 : 1
      return aMine - bMine
    })
  }, [visits, me])

  const regionGroups = useMemo(() => groupVisitsByRegion(visits ?? []), [visits])

  const activeRegionGroup = useMemo(() => {
    if (regionGroups.length === 0) return null
    if (regionParam) {
      const matched = regionGroups.find((g) => g.region === regionParam)
      if (matched) return matched
    }
    return regionGroups[0]
  }, [regionGroups, regionParam])

  const selectTab = (tab: CollectionTab) => {
    const next = new URLSearchParams(searchParams)
    next.set('tab', tab)
    if (tab !== 'region') next.delete('region')
    setSearchParams(next, { replace: true })
  }

  const selectRegion = (region: string) => {
    const next = new URLSearchParams(searchParams)
    next.set('tab', 'region')
    next.set('region', region)
    setSearchParams(next, { replace: true })
  }

  if (!couple || visits === undefined) {
    return (
      <>
        <TopBar title="모아보기" right={<PartnerSwitcher />} />
        <div className="space-y-3 px-4 pt-4">
          <div className="h-12 animate-pulse rounded-full bg-primary-tint/60" />
          <div className="h-28 animate-pulse rounded-3xl border border-line bg-surface" />
          <div className="h-28 animate-pulse rounded-3xl border border-line bg-surface" />
        </div>
      </>
    )
  }

  return (
    <>
      <TopBar title="모아보기" right={<PartnerSwitcher />} />

      <div className="px-4 pt-4">
        {/* 세그먼트 탭 바 */}
        <div
          role="tablist"
          aria-label="모아보기 분류"
          className="grid grid-cols-3 gap-1 rounded-full border border-line bg-primary-tint/60 p-1"
        >
          {TABS.map((t) => {
            const active = activeTab === t.id
            const badge =
              t.id === 'pending' && pendingList.length > 0
                ? pendingList.length
                : t.id === 'revisit' && bothRevisit.length + oneRevisit.length > 0
                  ? bothRevisit.length + oneRevisit.length
                  : null
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectTab(t.id)}
                className={`squish flex min-h-[42px] items-center justify-center gap-1 rounded-full px-1.5 text-[13px] transition ${
                  active
                    ? 'bg-surface font-bold text-primary-dark shadow-card'
                    : 'font-medium text-ink-sub hover:text-ink'
                }`}
              >
                <span className="truncate">{t.label}</span>
                {badge !== null && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none font-bold tabular ${
                      active ? 'bg-primary text-white' : 'bg-surface/80 text-ink-sub'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        {/* 탭 1: 또 갈 곳 */}
        {activeTab === 'revisit' && (
          <div className="mt-5 space-y-6">
            {bothRevisit.length === 0 && oneRevisit.length === 0 ? (
              <EmptyState
                emoji="💗"
                title="아직 또 갈 곳이 없어"
                description="마음에 쏙 들었던 곳에 '또 갈래'를 누르면 우리만의 최애 리스트로 모여"
                action={
                  <Link to="/new" className={primaryLinkClass}>
                    💗 첫 데이트 기록하기
                  </Link>
                }
              />
            ) : (
              <>
                {bothRevisit.length > 0 && (
                  <Link
                    to="/roulette?from=revisit"
                    className="squish -mb-2 flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-primary-soft bg-primary-tint/60 text-[13px] font-bold text-primary-dark"
                  >
                    🎲 둘 다 또갈래 중에서 랜덤 뽑기
                  </Link>
                )}
                {bothRevisit.length > 0 && (
                  <section className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="flex items-center gap-1.5 font-serif text-[18px] text-ink">
                        <span aria-hidden>👑</span>
                        <span>둘 다 또 갈래 명예의 전당</span>
                      </h2>
                      <span className="rounded-full bg-amber-tint px-2.5 py-0.5 font-serif text-xs text-amber-dark tabular">
                        {bothRevisit.length}곳
                      </span>
                    </div>
                    <div className="space-y-5">
                      {bothRevisit.map((visit, idx) => {
                        const rank = rankBadge(idx)
                        return (
                          <div key={visit.id} className="space-y-1.5">
                            {rank && (
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${rank.className}`}
                              >
                                <span aria-hidden className={rank.wiggle ? 'animate-wiggle' : undefined}>
                                  {rank.emoji}
                                </span>
                                {rank.label}
                              </span>
                            )}
                            <VisitCard visit={visit} couple={couple} />
                          </div>
                        )
                      })}
                    </div>
                  </section>
                )}

                {oneRevisit.length > 0 && (
                  <section className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="flex items-center gap-1.5 font-serif text-[18px] text-ink">
                        <span aria-hidden>🎀</span>
                        <span>한 명만 또 갈래</span>
                      </h2>
                      <span className="text-xs font-bold text-ink-sub tabular">{oneRevisit.length}곳</span>
                    </div>
                    <div className="space-y-3">
                      {oneRevisit.map((visit) => {
                        const fanId = PARTNER_IDS.find((pid) => visit.reviews[pid]?.revisitIntent === 'yes')
                        const fan = fanId ? couple.partners[fanId] : null
                        const fanTheme = fanId ? PARTNER_THEME[fanId] : null
                        return (
                          <div key={visit.id} className="space-y-1.5">
                            {fan && fanTheme && (
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${fanTheme.tint} ${fanTheme.text}`}
                              >
                                {fan.avatarEmoji} {withGa(fan.name)} 또 가고 싶대 💗
                              </span>
                            )}
                            <VisitCard visit={visit} couple={couple} compact />
                          </div>
                        )
                      })}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        )}

        {/* 탭 2: 후기 대기 */}
        {activeTab === 'pending' && (
          <div className="mt-5">
            {pendingList.length === 0 ? (
              visits.length === 0 ? (
                <EmptyState
                  emoji="💌"
                  title="아직 우리 기록이 없어"
                  description="한 명이 먼저 사진이랑 한 줄을 남기면 짝꿍이 나머지 반쪽을 채워줘"
                  action={
                    <Link to="/new" className={primaryLinkClass}>
                      💗 데이트 기록 남기기
                    </Link>
                  }
                />
              ) : (
                <EmptyState
                  emoji="💞"
                  title="밀린 후기가 하나도 없어!"
                  description="둘 다 빠짐없이 추억을 채웠어. 완전 찰떡 커플이야 ✨"
                />
              )
            ) : (
              <div className="space-y-4">
                <p className="text-xs font-medium text-ink-sub">
                  반쪽이 비어 있는 기록 <strong className="font-serif text-sm text-primary tabular">{pendingList.length}</strong>
                  곳이야. 눌러서 한 줄을 채워봐 <span aria-hidden>💌</span>
                </p>
                {pendingList.map((visit) => {
                  const missing = pendingPartners(visit)
                  const isMyTurn = missing.includes(me)
                  const myTheme = PARTNER_THEME[me]

                  return (
                    <div key={visit.id} className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border border-dashed px-2.5 py-0.5 text-[11px] font-bold ${
                            isMyTurn
                              ? `${myTheme.border} ${myTheme.tint} ${myTheme.text}`
                              : 'border-primary-soft bg-primary-tint/50 text-ink-sub'
                          }`}
                        >
                          <span aria-hidden className="animate-wiggle">
                            {couple.partners[missing[0]].avatarEmoji}
                          </span>
                          {missing.map((pid) => couple.partners[pid].name).join(' · ')}의 후기를 기다리는 중… 💌
                        </span>
                        {isMyTurn && (
                          <span className={`text-[11px] font-bold ${myTheme.text}`}>내 차례야 →</span>
                        )}
                      </div>
                      <VisitCard visit={visit} couple={couple} compact />
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* 탭 3: 동네별 */}
        {activeTab === 'region' && (
          <div className="mt-5 space-y-4">
            {regionGroups.length === 0 || !activeRegionGroup ? (
              <EmptyState
                emoji="🎀"
                title="아직 다녀온 동네가 없어"
                description="데이트 장소를 남기면 동네별로 예쁘게 모아줄게"
                action={
                  <Link to="/new" className={primaryLinkClass}>
                    💗 첫 장소 기록하기
                  </Link>
                }
              />
            ) : (
              <>
                <div className="flex flex-wrap gap-2" role="group" aria-label="동네 선택">
                  {regionGroups.map((group, idx) => {
                    const active = group.region === activeRegionGroup.region
                    return (
                      <Chip key={group.region} active={active} onClick={() => selectRegion(group.region)}>
                        {idx === 0 && <span aria-hidden>👑 </span>}
                        {group.region}{' '}
                        <span className={`ml-0.5 tabular ${active ? 'text-white/85' : 'text-ink-muted'}`}>
                          {group.visits.length}
                        </span>
                      </Chip>
                    )
                  })}
                </div>

                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-1.5">
                    <h2 className="font-serif text-[18px] text-ink">📍 {activeRegionGroup.region}</h2>
                    {activeRegionGroup.region === regionGroups[0]?.region && (
                      <span className="rounded-full bg-amber-tint px-2 py-0.5 text-[11px] font-bold text-amber-dark">
                        <span aria-hidden>👑</span> 최애 동네
                      </span>
                    )}
                  </div>
                  <span className="font-serif text-xs text-primary tabular">
                    {activeRegionGroup.visits.length}곳
                  </span>
                </div>

                <div className="space-y-2.5">
                  {activeRegionGroup.visits.map((visit) => (
                    <VisitCard key={visit.id} visit={visit} couple={couple} compact />
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </>
  )
}
