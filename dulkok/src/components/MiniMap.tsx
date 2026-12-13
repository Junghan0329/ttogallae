import { ExternalLink, Loader2, LocateFixed, RefreshCw, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { EmptyState, PrimaryButton } from './ui'
import { usePreferredMapApp } from '../hooks/mapApp'
import { DEFAULT_CENTER, hasKakaoKey, loadKakaoMaps } from '../lib/kakao'
import { MAP_APPS, placeUrl, type PlaceRef } from '../lib/mapApps'

type SdkState = 'missing-key' | 'loading' | 'ready' | 'error'

const PICKER_HEART_PATH =
  'M24 42C24 42 4 29.4 4 15.2C4 8.6 9.1 3.5 15.4 3.5C19.3 3.5 22.5 5.6 24 8.6C25.5 5.6 28.7 3.5 32.6 3.5C38.9 3.5 44 8.6 44 15.2C44 29.4 24 42 24 42Z'

/** 상세 화면용 작은 정적 지도. 탭하면 우리 탭에서 고른 지도 앱(카카오맵/네이버 지도)으로 열린다. 키가 없거나 로드 실패면 아무것도 그리지 않는다. */
export function MiniMap({
  lat,
  lng,
  label,
  region,
  kakaoPlaceId,
  links,
  className = '',
}: {
  lat: number
  lng: number
  label: string
  region?: string
  kakaoPlaceId?: string
  links?: PlaceRef['links']
  className?: string
}) {
  const mapApp = usePreferredMapApp()
  const openHref = placeUrl(mapApp, { placeName: label, region: region ?? '', lat, lng, kakaoPlaceId, links })
  const [sdkState, setSdkState] = useState<SdkState>(() => (hasKakaoKey() ? 'loading' : 'missing-key'))
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<kakao.maps.Map | null>(null)
  const markerRef = useRef<kakao.maps.Marker | null>(null)

  useEffect(() => {
    if (!hasKakaoKey()) return
    let cancelled = false
    loadKakaoMaps()
      .then(() => {
        if (!cancelled) setSdkState('ready')
      })
      .catch(() => {
        if (!cancelled) setSdkState('error')
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (sdkState !== 'ready' || !containerRef.current) return
    const pos = new kakao.maps.LatLng(lat, lng)

    if (!mapRef.current) {
      const map = new kakao.maps.Map(containerRef.current, {
        center: pos,
        level: 3,
        draggable: false,
        scrollwheel: false,
        disableDoubleClick: true,
        disableDoubleClickZoom: true,
      })
      map.setDraggable(false)
      map.setZoomable(false)
      const marker = new kakao.maps.Marker({ map, position: pos, clickable: false })
      mapRef.current = map
      markerRef.current = marker
    } else {
      mapRef.current.setCenter(pos)
      markerRef.current?.setPosition(pos)
      mapRef.current.relayout()
    }
  }, [sdkState, lat, lng])

  useEffect(() => {
    return () => {
      markerRef.current?.setMap(null)
      markerRef.current = null
      mapRef.current = null
    }
  }, [])

  if (sdkState === 'missing-key' || sdkState === 'error') {
    return null
  }

  return (
    <a
      href={openHref}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${label} ${MAP_APPS[mapApp].withRo} 열기`}
      className={`squish group relative block h-40 w-full overflow-hidden rounded-3xl border border-line bg-primary-tint/40 shadow-card ${className}`}
    >
      <div ref={containerRef} className="pointer-events-none size-full" />

      {sdkState === 'loading' && (
        <div className="absolute inset-0 grid place-items-center bg-paper/80">
          <Loader2 size={20} className="animate-spin text-primary" />
        </div>
      )}

      <span className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-full border border-line bg-surface/92 px-3 py-1 text-[11px] font-bold text-primary-dark shadow-card backdrop-blur">
        <span aria-hidden>💗</span> {MAP_APPS[mapApp].withRo} 열기
        <ExternalLink size={11} />
      </span>
    </a>
  )
}

/** 지도 위 중앙 하트 핀을 움직여 좌표를 고르는 전체화면 오버레이 */
export function LocationPicker({
  initial,
  onPick,
  onClose,
}: {
  initial?: { lat: number; lng: number }
  onPick: (pos: { lat: number; lng: number }) => void
  onClose: () => void
}) {
  const hasInitial = Boolean(initial)
  const initialLat = initial?.lat ?? DEFAULT_CENTER.lat
  const initialLng = initial?.lng ?? DEFAULT_CENTER.lng

  const [sdkState, setSdkState] = useState<SdkState>(() => (hasKakaoKey() ? 'loading' : 'missing-key'))
  const [sdkError, setSdkError] = useState('')
  const [retryTick, setRetryTick] = useState(0)

  const [center, setCenter] = useState<{ lat: number; lng: number }>({ lat: initialLat, lng: initialLng })
  const [dragging, setDragging] = useState(false)
  const [locating, setLocating] = useState(false)
  const [geoNotice, setGeoNotice] = useState('')

  const mapBoxRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<kakao.maps.Map | null>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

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
          setSdkError(err instanceof Error ? err.message : '카카오맵을 불러오지 못했어')
          setSdkState('error')
        }
      })
    return () => {
      cancelled = true
    }
  }, [retryTick])

  useEffect(() => {
    if (sdkState !== 'ready' || !mapBoxRef.current) return

    const map = new kakao.maps.Map(mapBoxRef.current, {
      center: new kakao.maps.LatLng(initialLat, initialLng),
      level: hasInitial ? 3 : 5,
    })
    mapRef.current = map

    const onDragStart = () => setDragging(true)
    const syncCenter = () => {
      setDragging(false)
      const c = map.getCenter()
      setCenter({ lat: Number(c.getLat().toFixed(6)), lng: Number(c.getLng().toFixed(6)) })
    }

    kakao.maps.event.addListener(map, 'dragstart', onDragStart)
    kakao.maps.event.addListener(map, 'idle', syncCenter)

    return () => {
      kakao.maps.event.removeListener(map, 'dragstart', onDragStart)
      kakao.maps.event.removeListener(map, 'idle', syncCenter)
      mapRef.current = null
    }
  }, [sdkState, initialLat, initialLng, hasInitial])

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
        const lat = Number(pos.coords.latitude.toFixed(6))
        const lng = Number(pos.coords.longitude.toFixed(6))
        setCenter({ lat, lng })
        const map = mapRef.current
        if (map) {
          map.panTo(new kakao.maps.LatLng(lat, lng))
          if (map.getLevel() > 4) map.setLevel(4)
        }
      },
      (err) => {
        setLocating(false)
        if (err.code === err.PERMISSION_DENIED) {
          setGeoNotice('위치 권한이 꺼져 있어. 브라우저 설정에서 허용해줘')
        } else {
          setGeoNotice('지금 위치를 찾지 못했어. 지도를 직접 움직여봐')
        }
      },
      { enableHighAccuracy: true, timeout: 8000 },
    )
  }, [])

  const handleRetry = () => {
    setSdkState('loading')
    setSdkError('')
    setRetryTick((n) => n + 1)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center bg-ink/35 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="지도에서 위치 고르기"
    >
      <div className="flex h-dvh w-full max-w-[430px] flex-col bg-paper shadow-frame">
        {/* 상단 헤더 */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface/95 px-3 backdrop-blur">
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="squish grid size-10 place-items-center rounded-full text-ink hover:bg-primary-tint"
          >
            <X size={20} />
          </button>
          <h2 className="font-serif text-[20px] text-ink">지도에서 위치 고르기 💗</h2>
          <span className="w-10" />
        </header>

        {/* 지도 영역 */}
        <div className="relative min-h-0 flex-1">
          {sdkState === 'missing-key' && (
            <EmptyState
              emoji="🗺️"
              title="카카오맵 키가 아직 없어"
              description="지도에서 위치를 고르려면 VITE_KAKAO_JS_KEY와 사이트 도메인 등록, 카카오맵 사용 설정(ON)이 필요해"
              action={
                <PrimaryButton type="button" onClick={onClose} className="px-5 py-2.5 text-sm">
                  닫기
                </PrimaryButton>
              }
            />
          )}

          {sdkState === 'error' && (
            <EmptyState
              emoji="😢"
              title="지도를 불러오지 못했어"
              description={sdkError || 'JavaScript 키와 도메인 등록, 카카오맵 사용 설정을 확인해줘'}
              action={
                <PrimaryButton
                  type="button"
                  onClick={handleRetry}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm"
                >
                  <RefreshCw size={15} />
                  다시 시도해볼래
                </PrimaryButton>
              }
            />
          )}

          {(sdkState === 'loading' || sdkState === 'ready') && (
            <>
              <div ref={mapBoxRef} data-allow-map-zoom="true" className="size-full bg-primary-tint/40" />

              {sdkState === 'loading' && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-paper/90 text-ink-sub">
                  <Loader2 size={24} className="animate-spin text-primary" />
                  <p className="text-sm font-medium">지도를 불러오는 중… 💗</p>
                </div>
              )}

              {/* 상단 안내 */}
              {sdkState === 'ready' && (
                <div className="pointer-events-none absolute inset-x-4 top-3 z-10 flex justify-center">
                  <span className="rounded-full bg-ink/80 px-3.5 py-1.5 text-xs font-bold text-white shadow-card backdrop-blur">
                    지도를 움직여서 하트 핀을 맞춰봐 💗
                  </span>
                </div>
              )}

              {/* 중앙 고정 하트 핀 (바닥 그림자와 핀 끝이 정확히 50%, 50%에 위치) */}
              {sdkState === 'ready' && (
                <>
                  <span
                    aria-hidden
                    className={`pointer-events-none absolute top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/35 transition-all ${
                      dragging ? 'h-1.5 w-4 opacity-50' : 'h-1.5 w-3 opacity-85'
                    }`}
                  />
                  <div
                    aria-hidden
                    className={`pointer-events-none absolute top-1/2 left-1/2 z-10 -translate-x-1/2 transition-transform duration-150 ${
                      dragging ? '-translate-y-[calc(100%+8px)] scale-105' : '-translate-y-full'
                    }`}
                    style={{ filter: 'drop-shadow(0 8px 14px rgba(236, 78, 125, 0.4))' }}
                  >
                    <svg width="48" height="44" viewBox="0 0 48 44" className="block overflow-visible">
                      <path
                        d={PICKER_HEART_PATH}
                        fill="#EC4E7D"
                        stroke="#FFFFFF"
                        strokeWidth="3.5"
                        strokeLinejoin="round"
                      />
                      <text x="24" y="22" textAnchor="middle" dominantBaseline="central" fontSize="14">
                        ✨
                      </text>
                    </svg>
                  </div>
                </>
              )}

              {/* 위치 권한 안내 토스트 */}
              {geoNotice && (
                <div className="absolute inset-x-4 bottom-16 z-20 flex justify-center">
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

              {/* 내 위치 버튼 */}
              {sdkState === 'ready' && (
                <button
                  type="button"
                  onClick={handleMyLocation}
                  disabled={locating}
                  aria-label="내 위치로 이동"
                  className="squish absolute right-3.5 bottom-4 z-10 inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-ink shadow-card disabled:opacity-60"
                >
                  {locating ? (
                    <Loader2 size={16} className="animate-spin text-primary" />
                  ) : (
                    <LocateFixed size={16} className="text-primary" />
                  )}
                  내 위치
                </button>
              )}
            </>
          )}
        </div>

        {/* 하단 확인 바 */}
        {sdkState === 'ready' && (
          <div className="shrink-0 rounded-t-3xl border-t border-line bg-surface px-4 py-3 pb-safe">
            <p className="mb-2 text-center text-[11px] font-medium text-ink-muted tabular">
              선택 좌표 {center.lat.toFixed(5)}, {center.lng.toFixed(5)}
            </p>
            <PrimaryButton type="button" onClick={() => onPick(center)} className="w-full">
              💗 이 위치로 할래
            </PrimaryButton>
          </div>
        )}
      </div>
    </div>
  )
}
