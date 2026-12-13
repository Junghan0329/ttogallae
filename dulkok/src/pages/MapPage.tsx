import { ExternalLink, Loader2, LocateFixed, Maximize2, RefreshCw, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { Chip, EmptyState, PrimaryButton, primaryLinkClass, TopBar } from '../components/ui'
import { VisitCard } from '../components/VisitCard'
import { useCouple, usePhotoUrl, useVisits } from '../hooks/data'
import { usePreferredMapApp } from '../hooks/mapApp'
import { CATEGORIES, CATEGORY_MAP } from '../lib/constants'
import { DEFAULT_CENTER, hasKakaoKey, loadKakaoMaps } from '../lib/kakao'
import { MAP_APPS, placeUrl } from '../lib/mapApps'
import { bothWantRevisit, getMatchBadge } from '../lib/match'
import type { PlaceCategory, PlaceVisit } from '../types'

type SdkState = 'missing-key' | 'loading' | 'ready' | 'error'
type MapFilter = 'all' | 'revisit' | PlaceCategory

// 카카오맵 클러스터러 인라인 스타일 (DESIGN.md 딸기우유 토큰 값 사용)
const CLUSTER_STYLES = [
  {
    width: '46px',
    height: '46px',
    background: '#EC4E7D',
    border: '3px solid #FFFFFF',
    borderRadius: '9999px',
    color: '#FFFFFF',
    textAlign: 'center',
    fontWeight: '700',
    fontSize: '14px',
    lineHeight: '40px',
    boxShadow: '0 6px 16px rgba(236, 78, 125, 0.35)',
  },
  {
    width: '54px',
    height: '54px',
    background: '#D33A69',
    border: '3px solid #FFFFFF',
    borderRadius: '9999px',
    color: '#FFFFFF',
    textAlign: 'center',
    fontWeight: '700',
    fontSize: '15px',
    lineHeight: '48px',
    boxShadow: '0 8px 20px rgba(236, 78, 125, 0.42)',
  },
]

// 52×48 하트 SVG 경로 (사진 클립 & 테두리용)
const HEART_PATH =
  'M26 45.5C26 45.5 4.5 31.8 4.5 16.5C4.5 9.3 10.1 4 16.8 4C21 4 24.4 6.2 26 9.5C27.6 6.2 31 4 35.2 4C41.9 4 47.5 9.3 47.5 16.5C47.5 31.8 26 45.5 26 45.5Z'

function hasCoords(v: PlaceVisit): v is PlaceVisit & { lat: number; lng: number } {
  return typeof v.lat === 'number' && Number.isFinite(v.lat) && typeof v.lng === 'number' && Number.isFinite(v.lng)
}

function isGoldPin(visit: PlaceVisit): boolean {
  return bothWantRevisit(visit) || getMatchBadge(visit)?.emoji === '🏆'
}

/**
 * 각 방문 기록을 카카오 CustomOverlay로 올리고, 내용은 React Portal로 그려서
 * 하트 모양 사진 핀과 usePhotoUrl 훅을 같은 React 트리 안에서 렌더한다.
 */
function VisitPinOverlay({
  map,
  clusterer,
  visit,
  selected,
  onSelect,
}: {
  map: kakao.maps.Map
  clusterer: kakao.maps.MarkerClusterer | null
  visit: PlaceVisit & { lat: number; lng: number }
  selected: boolean
  onSelect: (visit: PlaceVisit & { lat: number; lng: number }) => void
}) {
  const [container] = useState(() => document.createElement('div'))
  const overlayRef = useRef<kakao.maps.CustomOverlay | null>(null)
  const photoUrl = usePhotoUrl(visit.photoIds[0])
  const gold = isGoldPin(visit)
  const zIndex = selected ? 30 : gold ? 10 : 1
  const zIndexRef = useRef(zIndex)
  const cat = CATEGORY_MAP[visit.category]

  useEffect(() => {
    zIndexRef.current = zIndex
    overlayRef.current?.setZIndex(zIndex)
  }, [zIndex])

  useEffect(() => {
    const overlay = new kakao.maps.CustomOverlay({
      position: new kakao.maps.LatLng(visit.lat, visit.lng),
      content: container,
      clickable: true,
      xAnchor: 0.5,
      yAnchor: 1,
      zIndex: zIndexRef.current,
    })
    overlayRef.current = overlay

    if (clusterer) {
      clusterer.addMarker(overlay)
    } else {
      overlay.setMap(map)
    }

    return () => {
      if (clusterer) {
        clusterer.removeMarker(overlay)
      }
      overlay.setMap(null)
      overlayRef.current = null
    }
  }, [map, clusterer, container, visit.lat, visit.lng])

  const clipId = `ttogallae-heart-${visit.id}`
  const strokeColor = gold ? '#FFC547' : '#EC4E7D'
  const fillTint = gold ? '#FFF5D9' : '#FFEAF1'

  return createPortal(
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        onSelect(visit)
      }}
      aria-label={`${visit.placeName} 보기`}
      className={`squish relative block transition-transform duration-150 ${
        selected ? 'scale-115 animate-heartbeat' : 'hover:scale-105'
      }`}
      style={{
        filter: selected
          ? 'drop-shadow(0 8px 14px rgba(236, 78, 125, 0.45))'
          : 'drop-shadow(0 5px 10px rgba(236, 78, 125, 0.28))',
      }}
    >
      <svg width="52" height="48" viewBox="0 0 52 48" className="block overflow-visible">
        <defs>
          <clipPath id={clipId}>
            <path d={HEART_PATH} />
          </clipPath>
        </defs>
        <path d={HEART_PATH} fill={fillTint} />
        {photoUrl ? (
          <image
            href={photoUrl}
            x="3"
            y="3"
            width="46"
            height="43"
            preserveAspectRatio="xMidYMid slice"
            clipPath={`url(#${clipId})`}
          />
        ) : (
          <text x="26" y="27" textAnchor="middle" dominantBaseline="central" fontSize="19">
            {cat.emoji}
          </text>
        )}
        <path
          d={HEART_PATH}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={selected ? 5.5 : 4.5}
          strokeLinejoin="round"
        />
        <path
          d={HEART_PATH}
          fill="none"
          stroke={strokeColor}
          strokeWidth={selected ? 3 : 2.5}
          strokeLinejoin="round"
        />
      </svg>
      {gold && (
        <span
          aria-hidden
          className="pointer-events-none absolute -top-1.5 -right-1 grid size-5 place-items-center rounded-full bg-surface text-[11px] shadow-card"
        >
          👑
        </span>
      )}
    </button>,
    container,
  )
}

export default function MapPage() {
  const couple = useCouple()
  const visits = useVisits()
  const mapApp = usePreferredMapApp()

  const [sdkState, setSdkState] = useState<SdkState>(() => (hasKakaoKey() ? 'loading' : 'missing-key'))
  const [sdkError, setSdkError] = useState('')
  const [retryTick, setRetryTick] = useState(0)

  const [mapInstance, setMapInstance] = useState<kakao.maps.Map | null>(null)
  const [clustererInstance, setClustererInstance] = useState<kakao.maps.MarkerClusterer | null>(null)

  const [filter, setFilter] = useState<MapFilter>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [hideHint, setHideHint] = useState(false)
  const [locating, setLocating] = useState(false)
  const [geoNotice, setGeoNotice] = useState('')

  const mapBoxRef = useRef<HTMLDivElement>(null)
  const fittedKeyRef = useRef<string | null>(null)

  const locatedVisits = useMemo(() => (visits ?? []).filter(hasCoords), [visits])
  const unlocatedCount = (visits?.length ?? 0) - locatedVisits.length

  const hasAnyBothRevisit = useMemo(() => locatedVisits.some(bothWantRevisit), [locatedVisits])
  const presentCategories = useMemo(() => {
    const set = new Set<PlaceCategory>(locatedVisits.map((v) => v.category))
    return CATEGORIES.filter((c) => set.has(c.id))
  }, [locatedVisits])

  const effectiveFilter: MapFilter = useMemo(() => {
    if (filter === 'all') return 'all'
    if (filter === 'revisit') return hasAnyBothRevisit ? 'revisit' : 'all'
    return presentCategories.some((c) => c.id === filter) ? filter : 'all'
  }, [filter, hasAnyBothRevisit, presentCategories])

  const filteredVisits = useMemo(() => {
    if (effectiveFilter === 'all') return locatedVisits
    if (effectiveFilter === 'revisit') return locatedVisits.filter(bothWantRevisit)
    return locatedVisits.filter((v) => v.category === effectiveFilter)
  }, [locatedVisits, effectiveFilter])

  const selectedVisit = useMemo(
    () => (selectedId ? (filteredVisits.find((v) => v.id === selectedId) ?? null) : null),
    [filteredVisits, selectedId],
  )

  // 카카오맵 SDK 로드
  useEffect(() => {
    if (!hasKakaoKey()) return
    let cancelled = false
    loadKakaoMaps()
      .then(() => {
        if (!cancelled) {
          setSdkError('')
          setSdkState('ready')
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setSdkError(err instanceof Error ? err.message : '카카오맵을 불러오지 못했어.')
          setSdkState('error')
        }
      })
    return () => {
      cancelled = true
    }
  }, [retryTick])

  // 지도 + 클러스터러 생성
  useEffect(() => {
    if (sdkState !== 'ready' || !mapBoxRef.current) return

    const map = new kakao.maps.Map(mapBoxRef.current, {
      center: new kakao.maps.LatLng(DEFAULT_CENTER.lat, DEFAULT_CENTER.lng),
      level: 7,
    })

    const clusterer =
      typeof kakao.maps.MarkerClusterer === 'function'
        ? new kakao.maps.MarkerClusterer({
            map,
            averageCenter: true,
            minLevel: 5,
            minClusterSize: 2,
            gridSize: 54,
            styles: CLUSTER_STYLES,
          })
        : null

    const dismiss = () => setSelectedId(null)
    kakao.maps.event.addListener(map, 'click', dismiss)
    if (clusterer) {
      kakao.maps.event.addListener(clusterer, 'clusterclick', dismiss)
    }

    setMapInstance(map)
    setClustererInstance(clusterer)

    return () => {
      kakao.maps.event.removeListener(map, 'click', dismiss)
      if (clusterer) {
        kakao.maps.event.removeListener(clusterer, 'clusterclick', dismiss)
        clusterer.clear()
        clusterer.setMap(null)
      }
      setClustererInstance(null)
      setMapInstance(null)
      fittedKeyRef.current = null
    }
  }, [sdkState])

  const fitBoundsToVisits = useCallback(
    (list: (PlaceVisit & { lat: number; lng: number })[]) => {
      if (!mapInstance || list.length === 0) return
      if (list.length === 1) {
        mapInstance.setCenter(new kakao.maps.LatLng(list[0].lat, list[0].lng))
        mapInstance.setLevel(4)
        return
      }
      const bounds = new kakao.maps.LatLngBounds()
      for (const v of list) {
        bounds.extend(new kakao.maps.LatLng(v.lat, v.lng))
      }
      mapInstance.setBounds(bounds, 88, 36, 48, 36)
    },
    [mapInstance],
  )

  // 첫 로드 및 필터 변경 시 핀 전체가 보이게 영역 맞춤
  useEffect(() => {
    if (!mapInstance || visits === undefined || filteredVisits.length === 0) return
    const fitKey = `${effectiveFilter}:${filteredVisits.length}`
    if (fittedKeyRef.current === fitKey) return
    fittedKeyRef.current = fitKey
    fitBoundsToVisits(filteredVisits)
  }, [mapInstance, visits, effectiveFilter, filteredVisits, fitBoundsToVisits])

  const handleSelectPin = useCallback(
    (visit: PlaceVisit & { lat: number; lng: number }) => {
      setSelectedId(visit.id)
      mapInstance?.panTo(new kakao.maps.LatLng(visit.lat, visit.lng))
    },
    [mapInstance],
  )

  const handleMyLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setGeoNotice('이 브라우저에서는 내 위치를 쓸 수 없어')
      return
    }
    setLocating(true)
    setGeoNotice('')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false)
        if (mapInstance) {
          mapInstance.panTo(new kakao.maps.LatLng(pos.coords.latitude, pos.coords.longitude))
          if (mapInstance.getLevel() > 4) mapInstance.setLevel(4)
        }
      },
      (err) => {
        setLocating(false)
        if (err.code === err.PERMISSION_DENIED) {
          setGeoNotice('위치 권한이 꺼져 있어. 브라우저 설정에서 허용해줘')
        } else {
          setGeoNotice('지금 위치를 찾지 못했어. 잠시 후 다시 눌러봐')
        }
      },
      { enableHighAccuracy: true, timeout: 8000 },
    )
  }, [mapInstance])

  const handleRetry = () => {
    setSdkState('loading')
    setSdkError('')
    setRetryTick((n) => n + 1)
  }

  const handleChangeFilter = (next: MapFilter) => {
    setFilter(next)
    setSelectedId(null)
  }

  return (
    <div className="fixed inset-x-0 top-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] mx-auto flex max-w-[430px] flex-col bg-paper">
      <TopBar
        title="우리 지도"
        right={
          locatedVisits.length > 0 ? (
            <span className="rounded-full bg-primary-tint px-3 py-1 font-serif text-xs text-primary-dark tabular">
              <span aria-hidden>💗</span> {locatedVisits.length}곳
            </span>
          ) : undefined
        }
      />

      <div className="relative min-h-0 flex-1 overflow-hidden">
        {sdkState === 'missing-key' && (
          <div className="flex h-full items-center justify-center overflow-y-auto px-4">
            <EmptyState
              emoji="🗺️"
              title="카카오맵 설정이 필요해"
              description="우리 지도를 보려면 카카오 개발자 콘솔에서 JavaScript 키를 발급받아 VITE_KAKAO_JS_KEY에 넣고, 플랫폼에 사이트 도메인 등록 + 카카오맵 사용 설정을 ON으로 켜줘"
            />
          </div>
        )}

        {sdkState === 'error' && (
          <div className="flex h-full items-center justify-center overflow-y-auto px-4">
            <EmptyState
              emoji="😢"
              title="지도를 불러오지 못했어"
              description={
                sdkError ||
                'JavaScript 키가 맞는지, 사이트 도메인 등록과 카카오맵 사용 설정(ON)이 켜져 있는지 확인해줘'
              }
              action={
                <PrimaryButton
                  type="button"
                  onClick={handleRetry}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm"
                >
                  <RefreshCw size={15} />
                  다시 불러오기
                </PrimaryButton>
              }
            />
          </div>
        )}

        {(sdkState === 'loading' || sdkState === 'ready') && (
          <>
            <div ref={mapBoxRef} data-allow-map-zoom="true" className="size-full bg-primary-tint/40" />

            {(sdkState === 'loading' || !couple || visits === undefined) && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-paper/90 text-ink-sub">
                <Loader2 size={24} className="animate-spin text-primary" />
                <p className="text-sm font-medium">우리 지도를 펼치는 중… 💗</p>
              </div>
            )}

            {/* 상단 필터 칩 바 */}
            {sdkState === 'ready' && locatedVisits.length > 0 && (
              <div className="pointer-events-none absolute inset-x-0 top-2.5 z-10 space-y-1.5 px-3">
                <div
                  className="pointer-events-auto no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5"
                  role="group"
                  aria-label="지도 필터"
                >
                  <Chip active={effectiveFilter === 'all'} onClick={() => handleChangeFilter('all')}>
                    전체 {locatedVisits.length}
                  </Chip>
                  {hasAnyBothRevisit && (
                    <Chip active={effectiveFilter === 'revisit'} onClick={() => handleChangeFilter('revisit')}>
                      💞 둘 다 또갈래
                    </Chip>
                  )}
                  {presentCategories.map((c) => (
                    <Chip key={c.id} active={effectiveFilter === c.id} onClick={() => handleChangeFilter(c.id)}>
                      {c.emoji} {c.label}
                    </Chip>
                  ))}
                </div>

                {unlocatedCount > 0 && !hideHint && (
                  <div className="pointer-events-auto inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-surface/92 py-1 pr-1.5 pl-3 text-[11px] font-medium text-ink-sub shadow-card backdrop-blur">
                    <span className="truncate">
                      위치 없는 기록 <strong className="text-primary-dark tabular">{unlocatedCount}곳</strong> — 기록
                      수정에서 위치를 넣어봐
                    </span>
                    <button
                      type="button"
                      aria-label="안내 닫기"
                      onClick={() => setHideHint(true)}
                      className="grid size-5 shrink-0 place-items-center rounded-full text-ink-muted hover:text-ink"
                    >
                      <X size={12} />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* 위치 없는 기록만 있을 때 안내 배너 */}
            {sdkState === 'ready' && visits !== undefined && locatedVisits.length === 0 && (
              <div className="absolute inset-x-3 bottom-3 z-20 rounded-3xl border border-line bg-surface/95 p-4 text-center shadow-card backdrop-blur">
                <p className="font-serif text-[17px] text-ink">아직 지도에 찍힌 장소가 없어 🍓</p>
                <p className="mt-1 text-xs text-ink-sub">
                  {unlocatedCount > 0
                    ? `위치 없는 기록 ${unlocatedCount}곳이 있어 — 기록 수정에서 위치를 넣어봐!`
                    : '장소를 기록할 때 검색하거나 핀을 찍으면 하트 핀이 모여!'}
                </p>
                <Link to="/new" className={`${primaryLinkClass} mt-3 min-h-[40px] px-4 py-2 text-xs`}>
                  💗 새 장소 기록하기
                </Link>
              </div>
            )}

            {/* 포털 기반 하트 사진 핀 오버레이 */}
            {mapInstance &&
              filteredVisits.map((visit) => (
                <VisitPinOverlay
                  key={visit.id}
                  map={mapInstance}
                  clusterer={clustererInstance}
                  visit={visit}
                  selected={visit.id === selectedId}
                  onSelect={handleSelectPin}
                />
              ))}

            {/* 위치 권한 토스트 */}
            {geoNotice && (
              <div className="absolute inset-x-4 bottom-20 z-20 flex justify-center">
                <div className="flex items-center gap-2 rounded-full bg-ink/85 px-4 py-2 text-xs font-medium text-white shadow-card">
                  <span>{geoNotice}</span>
                  <button
                    type="button"
                    aria-label="안내 닫기"
                    onClick={() => setGeoNotice('')}
                    className="opacity-75 hover:opacity-100"
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>
            )}

            {/* 우측 하단 지도 컨트롤 (전체 보기 + 내 위치) */}
            {sdkState === 'ready' && (
              <div
                className={`absolute right-3 z-10 flex flex-col gap-2 transition-all ${
                  selectedVisit ? 'bottom-[11.5rem]' : locatedVisits.length === 0 ? 'bottom-40' : 'bottom-4'
                }`}
              >
                {filteredVisits.length > 0 && (
                  <button
                    type="button"
                    onClick={() => fitBoundsToVisits(filteredVisits)}
                    aria-label="전체 핀 보기"
                    title="전체 핀 보기"
                    className="squish grid size-11 place-items-center rounded-full border border-line bg-surface text-ink shadow-card"
                  >
                    <Maximize2 size={17} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleMyLocation}
                  disabled={locating}
                  aria-label="내 위치로 이동"
                  title="내 위치"
                  className="squish grid size-11 place-items-center rounded-full border border-line bg-surface text-primary shadow-card disabled:opacity-60"
                >
                  {locating ? <Loader2 size={18} className="animate-spin" /> : <LocateFixed size={18} />}
                </button>
              </div>
            )}

            {/* 핀 탭 시 하단 컴팩트 카드 */}
            {selectedVisit && couple && (
              <div className="animate-pop-in absolute inset-x-3 bottom-3 z-20">
                {/* 카드 내용을 가리지 않게 버튼은 카드 위 별도 줄에 둔다 */}
                <div className="mb-1.5 flex items-center justify-between px-0.5">
                  <a
                    href={placeUrl(mapApp, selectedVisit)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`squish inline-flex min-h-9 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold shadow-card ${MAP_APPS[mapApp].className}`}
                  >
                    {MAP_APPS[mapApp].emoji} {MAP_APPS[mapApp].withRo} 열기
                    <ExternalLink size={12} />
                  </a>
                  <button
                    type="button"
                    aria-label="카드 닫기"
                    onClick={() => setSelectedId(null)}
                    className="squish grid size-9 place-items-center rounded-full border border-line bg-surface text-ink-sub shadow-card hover:text-ink"
                  >
                    <X size={16} />
                  </button>
                </div>
                <VisitCard visit={selectedVisit} couple={couple} compact />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
