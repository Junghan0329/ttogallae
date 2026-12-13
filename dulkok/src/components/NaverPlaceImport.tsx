import { ClipboardPaste, ExternalLink, Loader2, MapPin, Search, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Card, PrimaryButton } from './ui'
import { geocodeAddress } from '../lib/kakao'
import { describeLink } from '../lib/links'
import { naverMapUrl } from '../lib/mapApps'
import { parseSharedText, type ParsedSharedPlace } from '../lib/sharedText'

export interface PickedNaverPlace {
  placeName: string
  region: string
  address?: string
  mapUrl?: string
  reservationUrl?: string
  note?: string
  lat?: number
  lng?: number
}

/**
 * 네이버 지도로 장소를 찾아 기록 폼에 채워 넣는 전체화면 오버레이.
 * 1) 검색어로 네이버 지도 열기 → 2) 공유/링크 복사한 텍스트 원탭 붙여넣기 → 3) 주소·동네·링크·좌표(가능 시) 자동 입력.
 */
export function NaverPlaceImport({
  initialQuery = '',
  onPick,
  onClose,
}: {
  initialQuery?: string
  onPick: (p: PickedNaverPlace) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState(initialQuery)
  const [rawText, setRawText] = useState('')
  const [parsed, setParsed] = useState<ParsedSharedPlace | null>(null)
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [geocoding, setGeocoding] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const onCloseRef = useRef(onClose)
  const geocodeSeqRef = useRef(0)
  const geocodeTimerRef = useRef<number | undefined>(undefined)
  useEffect(
    () => () => {
      // 닫힌 뒤 늦게 도착한 변환 결과는 버린다
      geocodeSeqRef.current += 1
      window.clearTimeout(geocodeTimerRef.current)
    },
    [],
  )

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

  function processText(text: string) {
    setRawText(text)
    // 새 입력이 오면 이전 주소 변환은 무조건 취소·무시한다 (칸을 비운 경우, 주소 없는 글로 바뀐 경우 포함)
    const seq = ++geocodeSeqRef.current
    window.clearTimeout(geocodeTimerRef.current)
    if (!text.trim()) {
      setParsed(null)
      setCoords(null)
      setFeedback(null)
      setGeocoding(false)
      return
    }
    const next = parseSharedText({ text })
    setParsed(next)
    setCoords(null)
    if (next.placeName || next.address || next.mapUrl || next.reservationUrl) {
      setFeedback('장소 정보를 자동으로 읽어왔어! 확인하고 적용해줘 💗')
    } else {
      setFeedback('장소명이나 링크를 찾지 못했어. 네이버 지도에서 [공유 → 링크 복사]한 내용을 붙여넣어줘')
    }

    if (next.address) {
      const address = next.address
      setGeocoding(true)
      // 글자를 칠 때마다 카카오 쿼터를 쓰지 않게 잠깐 멈췄을 때만 변환
      geocodeTimerRef.current = window.setTimeout(() => {
        void geocodeAddress(address).then((found) => {
          if (seq !== geocodeSeqRef.current) return
          setGeocoding(false)
          setCoords(found)
        })
      }, 300)
    } else {
      setGeocoding(false)
    }
  }

  async function handleClipboardPaste() {
    try {
      if (!navigator.clipboard?.readText) {
        setFeedback('아래 입력창을 길게 눌러 붙여넣기 해줘!')
        return
      }
      const clip = await navigator.clipboard.readText()
      if (!clip.trim()) {
        setFeedback('클립보드가 비어 있어. 네이버 지도에서 먼저 링크를 복사해줘')
        return
      }
      processText(clip)
    } catch {
      setFeedback('클립보드 권한이 막혀 있어. 아래 입력창에 직접 붙여넣기 해줘!')
    }
  }

  const openNaverHref = query.trim() ? naverMapUrl(query.trim()) : 'https://map.naver.com/'
  // 미리보기 카드는 읽어온 게 있으면 바로 보여주고(안에 '좌표 찾는 중' 표시),
  // 채우기 버튼만 좌표를 다 찾을 때까지 잠깐 기다리게 한다 (안 그러면 좌표 없이 채워짐)
  const hasParsed = Boolean(parsed && (parsed.placeName || parsed.mapUrl || parsed.reservationUrl))
  const canApply = !geocoding && hasParsed

  function handleApply() {
    if (!parsed) return
    onPick({
      placeName: parsed.placeName || query.trim(),
      region: parsed.region,
      address: parsed.address || undefined,
      mapUrl: parsed.mapUrl || undefined,
      reservationUrl: parsed.reservationUrl || undefined,
      note: parsed.note || undefined,
      lat: coords?.lat,
      lng: coords?.lng,
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center bg-ink/35 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="네이버 지도로 장소 찾기"
    >
      <div className="flex h-dvh w-full max-w-[430px] flex-col bg-paper shadow-frame">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface/95 px-3 backdrop-blur">
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="squish grid size-10 place-items-center rounded-full text-ink hover:bg-primary-tint"
          >
            <X size={20} />
          </button>
          <h2 className="font-serif text-[20px] text-ink">네이버 지도로 찾기 🗺️</h2>
          <span className="w-10" />
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {/* 1단계: 네이버 지도 열기 */}
          <Card className="space-y-3 p-4">
            <p className="font-serif text-[17px] text-ink">1. 네이버 지도에서 장소 찾기</p>
            <div className="relative">
              <Search size={16} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="가게 이름이나 동네 입력 (예: 성수동 카페)"
                className="w-full rounded-full border border-line bg-paper py-2.5 pr-4 pl-10 text-sm outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
              />
            </div>
            <a
              href={openNaverHref}
              target="_blank"
              rel="noopener noreferrer"
              className="squish flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-[#03C75A] px-4 text-sm font-bold text-white shadow-card"
            >
              🗺️ 네이버 지도 열기
              <ExternalLink size={15} />
            </a>
            <p className="text-xs text-ink-sub">
              가게를 찾은 뒤 네이버 지도에서 <b>[공유 → 링크 복사]</b>를 누르고 돌아와줘
            </p>
          </Card>

          {/* 2단계: 붙여넣기 자동 파싱 */}
          <Card className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="font-serif text-[17px] text-ink">2. 복사한 내용 붙여넣기</p>
              <button
                type="button"
                onClick={handleClipboardPaste}
                className="squish inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-white shadow-card"
              >
                <ClipboardPaste size={13} /> 원탭 붙여넣기
              </button>
            </div>
            <textarea
              value={rawText}
              onChange={(e) => processText(e.target.value)}
              onPaste={(e) => {
                const pasted = e.clipboardData.getData('text')
                if (pasted) {
                  e.preventDefault()
                  processText(pasted)
                }
              }}
              rows={3}
              placeholder={'[네이버 지도]\n가게 이름\n서울 성동구 ...\nhttps://naver.me/...'}
              className="w-full resize-none rounded-2xl border border-line bg-paper px-3.5 py-2.5 text-sm text-ink outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint"
            />
            {feedback && <p className="text-xs font-bold text-primary-dark">{feedback}</p>}
          </Card>

          {/* 파싱 결과 미리보기 */}
          {hasParsed && parsed && (
            <Card className="space-y-2 border-primary-soft bg-primary-tint/35 p-4">
              <p className="text-xs font-bold text-primary-dark">✨ 자동으로 채워질 정보</p>
              <p className="font-serif text-[19px] text-ink">
                {parsed.placeName || query.trim() || '(이름 직접 입력)'}
              </p>
              {(parsed.region || parsed.address) && (
                <p className="flex items-center gap-1 text-xs text-ink-sub">
                  <MapPin size={12} className="shrink-0 text-primary" />
                  {[parsed.region, parsed.address].filter(Boolean).join(' · ')}
                </p>
              )}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {parsed.mapUrl && (
                  <span className="rounded-full bg-surface px-2.5 py-1 text-[11px] font-bold text-ink">
                    {describeLink(parsed.mapUrl).emoji} {describeLink(parsed.mapUrl).label}
                  </span>
                )}
                {parsed.reservationUrl && (
                  <span className="rounded-full bg-surface px-2.5 py-1 text-[11px] font-bold text-primary-dark">
                    {describeLink(parsed.reservationUrl).emoji} {describeLink(parsed.reservationUrl).label}
                  </span>
                )}
                {geocoding && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-1 text-[11px] font-bold text-ink-sub">
                    <Loader2 size={11} className="animate-spin" /> 지도 핀 좌표 찾는 중…
                  </span>
                )}
                {!geocoding && coords && (
                  <span className="rounded-full bg-sage-tint px-2.5 py-1 text-[11px] font-bold text-sage">
                    📍 지도 핀 좌표 자동 지정됨
                  </span>
                )}
              </div>
            </Card>
          )}
        </div>

        <div className="shrink-0 border-t border-line bg-surface px-4 py-3 pb-safe">
          <PrimaryButton type="button" disabled={!canApply} onClick={handleApply} className="w-full">
            {geocoding ? '지도 위치 찾는 중… 💭' : '💗 이 장소로 채우기'}
          </PrimaryButton>
        </div>
      </div>
    </div>
  )
}
